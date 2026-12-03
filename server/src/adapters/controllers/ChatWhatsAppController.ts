import type { Request, Response } from 'express';
import type { ChatWhatsApp } from '../../application/use-cases/ChatWhatsApp.js';
import type { CursorMensagemChat } from '../../domain/interfaces/RepositorioChatWhatsApp.js';
import { ErroChatWhatsApp } from '../../domain/whatsappChat.js';
import type { UsuarioRadar } from '../middlewares/autenticacaoRadar.js';

/** Nome de quem enviou pelo Radar, a partir do cadastro em `usuarios`. */
export type BuscarNomeUsuario = (uid: string) => Promise<string | null>;
/** Perfil do usuário no cadastro (`master`, `treinador`...), ou `null` se ele não existe. */
export type BuscarPerfilUsuario = (uid: string) => Promise<string | null>;

/** Só quem tem acesso ao chat pode estar de plantão. */
const PERFIS_PLANTAO = new Set(['master', 'treinador']);

function responderErro(res: Response, erro: unknown, padrao: string): void {
  if (erro instanceof ErroChatWhatsApp) {
    res.status(erro.status).json({ success: false, error: erro.message });
    return;
  }
  console.error(`[Chat WhatsApp] ${padrao}`, erro);
  res.status(500).json({ success: false, error: erro instanceof Error && erro.message ? erro.message : padrao });
}

function lerCursor(req: Request): CursorMensagemChat | undefined {
  const enviadaEm = Number(req.query.antesEm);
  const id = typeof req.query.antesId === 'string' ? req.query.antesId : '';
  return Number.isFinite(enviadaEm) && enviadaEm > 0 && id ? { enviadaEm, id } : undefined;
}

/** Rotas do chat (ver server/WHATSAPP_CHAT.md). Exigem master ou treinador. */
export class ChatWhatsAppController {
  constructor(
    private readonly chat: ChatWhatsApp,
    private readonly buscarNome: BuscarNomeUsuario,
    private readonly buscarPerfil: BuscarPerfilUsuario = async () => null,
  ) {}

  async plantao(_req: Request, res: Response): Promise<void> {
    try {
      res.json({ success: true, plantonistas: await this.chat.listarPlantonistas() });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível carregar o plantão.');
    }
  }

  /** Põe (`ativo: true`) ou tira alguém do plantão. */
  async definirPlantao(req: Request, res: Response): Promise<void> {
    try {
      const ativo = req.body?.ativo;
      if (typeof ativo !== 'boolean') throw new ErroChatWhatsApp(400, 'Informe se a pessoa entra ou sai do plantão.');
      const uid = req.params.uid;
      if (ativo && !PERFIS_PLANTAO.has((await this.buscarPerfil(uid)) ?? '')) {
        throw new ErroChatWhatsApp(400, 'Só master e treinador podem ficar de plantão nas conversas.');
      }
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const nome = await this.buscarNome(usuario.uid).catch(() => null);
      const plantonistas = await this.chat.definirPlantonista(uid, ativo, { uid: usuario.uid, nome });
      res.json({ success: true, plantonistas });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível atualizar o plantão.');
    }
  }

  async conversas(req: Request, res: Response): Promise<void> {
    try {
      const conversas = await this.chat.listarConversas({ recarregarVinculos: req.query.recarregar === '1' });
      res.json({ success: true, conversas });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível carregar as conversas.');
    }
  }

  async mensagens(req: Request, res: Response): Promise<void> {
    try {
      const mensagens = await this.chat.listarMensagens(req.params.id, lerCursor(req));
      res.json({ success: true, mensagens });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível carregar as mensagens.');
    }
  }

  async enviar(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const nome = await this.buscarNome(usuario.uid).catch(() => null);
      const mensagem = await this.chat.enviar(req.params.id, req.body?.texto, { uid: usuario.uid, nome }, req.body?.citadaId);
      res.json({ success: true, mensagem });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível enviar a mensagem pelo WhatsApp.');
    }
  }

  async enviarMidia(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const nome = await this.buscarNome(usuario.uid).catch(() => null);
      const mensagem = await this.chat.enviarMidia(
        req.params.id, req.body?.arquivo, req.body?.legenda, { uid: usuario.uid, nome }, req.body?.citadaId,
      );
      res.json({ success: true, mensagem });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível enviar o arquivo pelo WhatsApp.');
    }
  }

  /** Conteúdo do arquivo de uma mensagem (a tela baixa com o token e mostra como blob). */
  async midia(req: Request, res: Response): Promise<void> {
    try {
      const arquivo = await this.chat.obterArquivo(req.params.mensagemId);
      const nome = arquivo.nome ? `; filename*=UTF-8''${encodeURIComponent(arquivo.nome)}` : '';
      res.set({
        'Content-Type': arquivo.mime,
        'Content-Length': String(arquivo.dados.length),
        'Content-Disposition': `inline${nome}`,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      });
      res.send(arquivo.dados);
    } catch (erro) {
      res.set('Cache-Control', 'no-store');
      responderErro(res, erro, 'Não foi possível abrir o arquivo.');
    }
  }

  /** Foto de perfil do contato; 404 quando ele não tem foto (a tela mostra as iniciais). */
  async foto(req: Request, res: Response): Promise<void> {
    try {
      const { foto, conferida } = await this.chat.obterFotoPerfil(req.params.id);
      // O navegador guarda por 6 h; o bot consulta o WhatsApp de novo a cada 24 h.
      res.set('Cache-Control', conferida ? 'private, max-age=21600' : 'no-store');
      if (!foto) {
        res.status(404).json({ success: false, semFoto: true });
        return;
      }
      res.set({
        'Content-Type': foto.mime,
        'Content-Length': String(foto.dados.length),
        'X-Content-Type-Options': 'nosniff',
      });
      res.send(foto.dados);
    } catch (erro) {
      res.set('Cache-Control', 'no-store');
      responderErro(res, erro, 'Não foi possível carregar a foto do contato.');
    }
  }

  /** Edita texto ou legenda (só quem enviou, até 15 minutos). */
  async editar(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const nome = await this.buscarNome(usuario.uid).catch(() => null);
      const mensagem = await this.chat.editar(req.params.mensagemId, req.body?.texto, { uid: usuario.uid, nome });
      res.json({ success: true, mensagem });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível editar a mensagem.');
    }
  }

  /** Apaga para todos (só quem enviou, dentro do prazo do WhatsApp). */
  async apagar(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const mensagem = await this.chat.apagar(req.params.mensagemId, { uid: usuario.uid, nome: null });
      res.json({ success: true, mensagem });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível apagar a mensagem.');
    }
  }

  /** Encaminha para até 5 conversas do Radar; responde quais foram e quais falharam. */
  async encaminhar(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const nome = await this.buscarNome(usuario.uid).catch(() => null);
      const resultado = await this.chat.encaminhar(req.params.mensagemId, req.body?.conversas, { uid: usuario.uid, nome });
      res.json({ success: true, ...resultado });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível encaminhar a mensagem.');
    }
  }

  /** Abre conversa com um número novo (ou devolve a existente). */
  async iniciarConversa(req: Request, res: Response): Promise<void> {
    try {
      const conversa = await this.chat.iniciarConversa(req.body?.telefone, req.body?.nome);
      res.json({ success: true, conversa });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível iniciar a conversa.');
    }
  }

  /** Exclui a conversa só do Radar (no celular ela continua). */
  async excluirConversa(req: Request, res: Response): Promise<void> {
    try {
      await this.chat.excluirConversa(req.params.id);
      res.json({ success: true });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível excluir a conversa.');
    }
  }

  /** Reage pelo número (emoji vazio tira a reação). */
  async reagir(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const nome = await this.buscarNome(usuario.uid).catch(() => null);
      const mensagem = await this.chat.reagir(req.params.mensagemId, req.body?.emoji, { uid: usuario.uid, nome });
      res.json({ success: true, mensagem });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível reagir à mensagem.');
    }
  }

  /** Transcreve um áudio pela IA (ou devolve a transcrição já guardada). */
  async transcrever(req: Request, res: Response): Promise<void> {
    try {
      const mensagem = await this.chat.transcreverAudio(req.params.mensagemId);
      res.json({ success: true, mensagem });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível transcrever o áudio.');
    }
  }

  /** Resumo das mensagens selecionadas, com tipo e assuntos sugeridos das listas enviadas. */
  async resumir(req: Request, res: Response): Promise<void> {
    try {
      const resumo = await this.chat.resumirAtendimento(req.params.id, req.body?.mensagemIds, req.body?.opcoes);
      res.json({ success: true, resumo });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível resumir o atendimento.');
    }
  }

  /** Nome dado pela equipe (`""` ou `null` volta ao nome do WhatsApp). */
  async renomearConversa(req: Request, res: Response): Promise<void> {
    try {
      const conversa = await this.chat.renomearConversa(req.params.id, req.body?.nome ?? null);
      res.json({ success: true, conversa });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível renomear o contato.');
    }
  }

  async marcarLida(req: Request, res: Response): Promise<void> {
    try {
      const conversa = await this.chat.marcarComoLida(req.params.id);
      res.json({ success: true, conversa });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível marcar a conversa como lida.');
    }
  }
}
