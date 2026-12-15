import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ChaveAutenticada, FiltroAvisos, RepositorioIntegracoes } from '../../domain/interfaces/RepositorioIntegracoes.js';
import type { IUsuariosRepository } from '../../domain/interfaces/IUsuariosRepository.js';
import {
  chaveResponsavel, ErroIntegracao, hashChaveIntegracao, lerPedidoAtualizacaoExterna, pareceChaveIntegracao,
  type EscopoIntegracao,
} from '../../domain/integracoes.js';
import { ApiIntegracoes, lerFiltroOcorrencias } from '../../application/use-cases/ApiIntegracoes.js';
import { corpoEvento } from '../../application/use-cases/EntregarWebhooksIntegracao.js';
import { GerenciarChavesIntegracao, lerPedidoEdicaoChave, lerPedidoNovaChave } from '../../application/use-cases/GerenciarChavesIntegracao.js';
import type { UsuarioRadar } from '../middlewares/autenticacaoRadar.js';
import { documentacaoIntegracoes, LIMITE_REQUISICOES_POR_MINUTO } from './documentacaoIntegracoes.js';

const CACHE_CHAVE_MS = 30_000;
const INTERVALO_REGISTRO_USO_MS = 60_000;

/** Erro no formato documentado: `{ erro: { codigo, mensagem } }`. */
function responderErro(res: Response, status: number, codigo: string, mensagem: string) {
  res.status(status).json({ erro: { codigo, mensagem } });
}

function tratarErro(res: Response, erro: unknown, contexto: string) {
  if (erro instanceof ErroIntegracao) { responderErro(res, erro.status, erro.codigo, erro.message); return; }
  console.error(`[Integrações] Falha ao ${contexto}:`, erro instanceof Error ? erro.message : 'erro desconhecido');
  responderErro(res, 503, 'indisponivel', 'Não foi possível concluir a operação. Tente novamente.');
}

const LIMITE_AVISOS_RECENTES = 30;

/** Master: todos os avisos. Demais perfis: só os das ocorrências de que são responsáveis. */
function filtroAvisos(res: Response): FiltroAvisos {
  const usuario = res.locals.usuarioRadar as UsuarioRadar;
  if (usuario.role === 'master') return null;
  // Sem nome no cadastro, nada casa: as chaves gravadas nunca começam com espaço.
  return { responsavelChave: chaveResponsavel(usuario.nome) || ' ' };
}

function chaveDaRequisicao(req: Request): string | undefined {
  const bearer = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1]?.trim();
  if (bearer) return bearer;
  const cabecalho = req.headers['x-api-key'];
  return typeof cabecalho === 'string' ? cabecalho.trim() : undefined;
}

function baseUrl(req: Request): string {
  const proto = String(req.headers['x-forwarded-proto'] ?? req.protocol).split(',')[0].trim();
  return `${proto}://${req.get('host') ?? 'localhost'}`;
}

/**
 * Rotas de integrações. Duas portas de entrada:
 * - `/api/integracoes/v1/*`: API pública para sistemas externos, autenticada por chave de API;
 * - `/api/integracoes/chaves*` e `/avisos`: telas do Radar, autenticadas pelo Firebase (rotas em apiExpress.ts).
 */
export class IntegracoesController {
  private readonly cache = new Map<string, { chave: ChaveAutenticada | null; expiraEm: number }>();
  private readonly janelas = new Map<string, { inicio: number; total: number }>();
  private readonly usoRegistrado = new Map<string, number>();

  constructor(
    private readonly repo: RepositorioIntegracoes | null,
    private readonly api: ApiIntegracoes | null,
    private readonly chaves: GerenciarChavesIntegracao | null,
    private readonly usuarios: IUsuariosRepository | null,
    private readonly agora: () => number = Date.now,
  ) {}

  /** Esquece as chaves em cache (após revogar, para valer na hora neste processo). */
  private limparCache() { this.cache.clear(); }

  documentacao = (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json(documentacaoIntegracoes(baseUrl(req)));
  };

  /** Autentica a chave, confere o escopo e aplica o limite por minuto. */
  exigirChave(escopo: EscopoIntegracao): RequestHandler {
    return async (req: Request, res: Response, next: NextFunction) => {
      res.set('Cache-Control', 'no-store');
      if (!this.repo || !this.api) { responderErro(res, 503, 'indisponivel', 'API de integrações indisponível no servidor.'); return; }
      const bruta = chaveDaRequisicao(req);
      if (!pareceChaveIntegracao(bruta)) {
        responderErro(res, 401, 'nao_autenticado', 'Envie a chave de API no cabeçalho Authorization: Bearer <chave>.');
        return;
      }
      let chave: ChaveAutenticada | null;
      try { chave = await this.buscarChave(hashChaveIntegracao(bruta)); }
      catch (erro) { tratarErro(res, erro, 'validar a chave de API'); return; }
      if (!chave) { responderErro(res, 401, 'chave_invalida', 'Chave de API inválida ou revogada.'); return; }
      if (!chave.escopos.includes(escopo)) {
        responderErro(res, 403, 'sem_permissao', `Esta chave não tem a permissão "${escopo}". Peça ao Master do Radar para criar uma chave com essa permissão.`);
        return;
      }
      const agora = this.agora();
      const janela = this.janelas.get(chave.id);
      if (!janela || agora - janela.inicio >= 60_000) this.janelas.set(chave.id, { inicio: agora, total: 1 });
      else if (++janela.total > LIMITE_REQUISICOES_POR_MINUTO) {
        res.set('Retry-After', String(Math.ceil((janela.inicio + 60_000 - agora) / 1000)));
        responderErro(res, 429, 'limite_excedido', `Limite de ${LIMITE_REQUISICOES_POR_MINUTO} requisições por minuto excedido.`);
        return;
      }
      if ((this.usoRegistrado.get(chave.id) ?? 0) + INTERVALO_REGISTRO_USO_MS <= agora) {
        this.usoRegistrado.set(chave.id, agora);
        void this.repo.registrarUso(chave.id).catch(() => undefined);
      }
      res.locals.chaveIntegracao = chave;
      next();
    };
  }

  private async buscarChave(hash: string): Promise<ChaveAutenticada | null> {
    const agora = this.agora();
    const emCache = this.cache.get(hash);
    if (emCache && emCache.expiraEm > agora) return emCache.chave;
    const chave = await this.repo!.autenticar(hash);
    if (this.cache.size > 1000) this.cache.clear();
    this.cache.set(hash, { chave, expiraEm: agora + CACHE_CHAVE_MS });
    return chave;
  }

  // ---- API pública -------------------------------------------------------------------------

  clientesDaCentral = async (req: Request, res: Response) => {
    try { res.json(await this.api!.clientesDaCentral(String(req.params.idCentral))); }
    catch (erro) { tratarErro(res, erro, 'consultar a central'); }
  };

  ocorrenciasDaCentral = async (req: Request, res: Response) => {
    try { res.json(await this.api!.ocorrenciasDaCentral(String(req.params.idCentral), lerFiltroOcorrencias(req.query))); }
    catch (erro) { tratarErro(res, erro, 'listar as ocorrências da central'); }
  };

  ocorrencia = async (req: Request, res: Response) => {
    try { res.json(await this.api!.ocorrencia(String(req.params.id))); }
    catch (erro) { tratarErro(res, erro, 'consultar a ocorrência'); }
  };

  adicionarAtualizacao = async (req: Request, res: Response) => {
    try {
      const pedido = lerPedidoAtualizacaoExterna(req.body);
      const resultado = await this.api!.adicionarAtualizacao(String(req.params.id), pedido, res.locals.chaveIntegracao as ChaveAutenticada);
      res.status(resultado.criada ? 201 : 200).json(resultado);
    } catch (erro) { tratarErro(res, erro, 'registrar a atualização'); }
  };

  eventos = async (req: Request, res: Response) => {
    try {
      const depois = req.query.depois === undefined || req.query.depois === '' ? 0 : Number(req.query.depois);
      const limite = req.query.limite === undefined || req.query.limite === '' ? 100 : Number(req.query.limite);
      if (!Number.isSafeInteger(depois) || depois < 0) throw new ErroIntegracao(400, 'depois_invalido', '"depois" deve ser o número de um evento (inteiro ≥ 0).');
      if (!Number.isInteger(limite) || limite < 1 || limite > 500) throw new ErroIntegracao(400, 'limite_invalido', '"limite" deve ser um número inteiro entre 1 e 500.');
      const eventos = await this.repo!.listarEventos(depois, limite);
      res.json({ eventos: eventos.map(corpoEvento), proximo: eventos.at(-1)?.id ?? depois });
    } catch (erro) { tratarErro(res, erro, 'listar os eventos'); }
  };

  /** JSON malformado ou rota inexistente dentro de /v1 também respondem no formato da API. */
  naoEncontrada = (_req: Request, res: Response) => responderErro(res, 404, 'rota_nao_encontrada', 'Rota não encontrada. Consulte GET /api/integracoes/v1.');

  erroCorpo = (erro: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) { next(erro); return; }
    const tipo = erro && typeof erro === 'object' && 'type' in erro ? (erro as { type: unknown }).type : undefined;
    if (tipo === 'entity.parse.failed') { responderErro(res, 400, 'json_invalido', 'O corpo da requisição não é um JSON válido.'); return; }
    if (tipo === 'entity.too.large') { responderErro(res, 413, 'corpo_grande', 'O corpo da requisição é grande demais.'); return; }
    tratarErro(res, erro, 'processar a requisição');
  };

  // ---- Telas do Radar ----------------------------------------------------------------------

  listarChaves = async (_req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    if (!this.chaves) { responderErro(res, 503, 'indisponivel', 'Integrações indisponíveis no servidor.'); return; }
    try { res.json({ chaves: await this.chaves.listar() }); }
    catch (erro) { tratarErro(res, erro, 'listar as chaves'); }
  };

  criarChave = async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    if (!this.chaves) { responderErro(res, 503, 'indisponivel', 'Integrações indisponíveis no servidor.'); return; }
    try {
      const pedido = lerPedidoNovaChave(req.body);
      const criada = await this.chaves.criar(pedido, await this.quem(res));
      res.status(201).json(criada);
    } catch (erro) { tratarErro(res, erro, 'criar a chave'); }
  };

  editarChave = async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    if (!this.chaves) { responderErro(res, 503, 'indisponivel', 'Integrações indisponíveis no servidor.'); return; }
    try {
      const resultado = await this.chaves.editar(String(req.params.id), lerPedidoEdicaoChave(req.body));
      // Permissões novas valem na hora neste processo (sem esperar o cache de 30 s).
      this.limparCache();
      res.json(resultado);
    } catch (erro) { tratarErro(res, erro, 'editar a chave'); }
  };

  revogarChave = async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    if (!this.chaves) { responderErro(res, 503, 'indisponivel', 'Integrações indisponíveis no servidor.'); return; }
    try {
      await this.chaves.revogar(String(req.params.id), (await this.quem(res)).nome);
      this.limparCache();
      res.json({ ok: true });
    } catch (erro) { tratarErro(res, erro, 'revogar a chave'); }
  };

  testarWebhook = async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    if (!this.chaves) { responderErro(res, 503, 'indisponivel', 'Integrações indisponíveis no servidor.'); return; }
    try { res.json(await this.chaves.testarWebhook(String(req.params.id))); }
    catch (erro) { tratarErro(res, erro, 'testar o webhook'); }
  };

  entregas = async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    if (!this.chaves) { responderErro(res, 503, 'indisponivel', 'Integrações indisponíveis no servidor.'); return; }
    try { res.json({ entregas: await this.chaves.entregas(String(req.params.id)) }); }
    catch (erro) { tratarErro(res, erro, 'listar as entregas'); }
  };

  /**
   * Atualizações recebidas de sistemas externos, para o pop-up do Radar. O Master vê todas; os
   * demais perfis, só as das ocorrências pelas quais respondem.
   */
  avisos = async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    if (!this.repo) { responderErro(res, 503, 'indisponivel', 'Integrações indisponíveis no servidor.'); return; }
    try {
      const bruto = req.query.depois;
      const depois = bruto === undefined || bruto === '' ? null : Number(bruto);
      if (depois !== null && (!Number.isSafeInteger(depois) || depois < 0)) throw new ErroIntegracao(400, 'depois_invalido', 'Parâmetro "depois" inválido.');
      res.json(await this.repo.listarAtualizacoesRecebidas(depois, 20, filtroAvisos(res)));
    } catch (erro) { tratarErro(res, erro, 'listar os avisos'); }
  };

  /** As mais recentes (lista do sino), com o mesmo recorte por perfil do pop-up. */
  avisosRecentes = async (_req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    if (!this.repo) { responderErro(res, 503, 'indisponivel', 'Integrações indisponíveis no servidor.'); return; }
    try { res.json(await this.repo.listarAtualizacoesRecentes(LIMITE_AVISOS_RECENTES, filtroAvisos(res))); }
    catch (erro) { tratarErro(res, erro, 'listar os avisos'); }
  };

  private async quem(res: Response): Promise<{ uid: string; nome: string }> {
    const { uid } = res.locals.usuarioRadar as UsuarioRadar;
    const cadastro = await this.usuarios?.buscarPorUid(uid).catch(() => undefined);
    const nome = typeof cadastro?.nome === 'string' && cadastro.nome.trim() ? cadastro.nome.trim() : String(cadastro?.email ?? uid);
    return { uid, nome };
  }
}
