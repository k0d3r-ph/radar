import type { BancoDocumentos } from '../../domain/interfaces/BancoDocumentos.js';
import type { ChaveAutenticada, RepositorioIntegracoes } from '../../domain/interfaces/RepositorioIntegracoes.js';
import {
  clienteDaOcorrencia, clientePublico, ErroIntegracao, normalizarIdCentral, ocorrenciaPublica, ocorrenciasDaCentral,
  type OcorrenciaPublica, type PedidoAtualizacaoExterna,
} from '../../domain/integracoes.js';

/** Clientes e ocorrências do índice incremental em memória (IndiceSincronizacao): sem leitura completa a cada chamada. */
export interface FonteDadosIntegracao {
  dados(colecao: 'empresas' | 'ocorrencias'): Promise<Record<string, unknown>[]>;
}

export interface FiltroOcorrencias {
  /** Só ocorrências criadas ou alteradas a partir deste instante (ms). */
  desde: number | null;
  pagina: number;
  limite: number;
}

const ID_VALIDO = /^[a-zA-Z0-9_-]{1,128}$/;
const instante = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function lerFiltroOcorrencias(query: Record<string, unknown>): FiltroOcorrencias {
  const um = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  const desdeBruto = um(query.desde);
  let desde: number | null = null;
  if (typeof desdeBruto === 'string' && desdeBruto.trim()) {
    desde = Date.parse(desdeBruto);
    if (!Number.isFinite(desde)) throw new ErroIntegracao(400, 'desde_invalido', 'Informe "desde" no formato ISO 8601, ex.: 2026-12-01T00:00:00-03:00.');
  }
  const numero = (v: unknown, padrao: number, min: number, max: number, nome: string) => {
    if (v === undefined || v === '') return padrao;
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw new ErroIntegracao(400, `${nome}_invalido`, `"${nome}" deve ser um número inteiro entre ${min} e ${max}.`);
    return n;
  };
  return { desde, pagina: numero(um(query.pagina), 1, 1, 100_000, 'pagina'), limite: numero(um(query.limite), 100, 1, 500, 'limite') };
}

/** Consultas e gravações da API pública de integrações (/api/integracoes/v1). */
export class ApiIntegracoes {
  constructor(
    private readonly db: BancoDocumentos,
    private readonly fonte: FonteDadosIntegracao,
    private readonly repo: RepositorioIntegracoes,
    private readonly agora: () => number = Date.now,
  ) {}

  async clientesDaCentral(idCentralBruto: string) {
    const idCentral = this.exigirIdCentral(idCentralBruto);
    const empresas = await this.fonte.dados('empresas');
    const clientes = empresas.filter(e => normalizarIdCentral(e.idCentral) === idCentral);
    if (!clientes.length) throw this.centralNaoEncontrada(idCentral);
    return { idCentral, clientes: clientes.map(clientePublico) };
  }

  async ocorrenciasDaCentral(idCentralBruto: string, filtro: FiltroOcorrencias) {
    const idCentral = this.exigirIdCentral(idCentralBruto);
    const [empresas, ocorrencias] = await Promise.all([this.fonte.dados('empresas'), this.fonte.dados('ocorrencias')]);
    const resultado = ocorrenciasDaCentral(idCentral, empresas, ocorrencias);
    if (!resultado.clientes.length) throw this.centralNaoEncontrada(idCentral);
    const filtradas = resultado.ocorrencias
      .filter(({ ocorrencia }) => filtro.desde === null
        || Math.max(instante(ocorrencia.updatedAt), instante(ocorrencia.createdAt)) >= filtro.desde)
      .sort((a, b) => instante(b.ocorrencia.dataOcorrencia) - instante(a.ocorrencia.dataOcorrencia)
        || String(a.ocorrencia.id).localeCompare(String(b.ocorrencia.id)));
    const inicio = (filtro.pagina - 1) * filtro.limite;
    return {
      idCentral,
      clientes: resultado.clientes.map(c => ({ id: String(c.id), nome: String(c.nomeEmpresa ?? '').trim() })),
      total: filtradas.length,
      pagina: filtro.pagina,
      limite: filtro.limite,
      ocorrencias: filtradas.slice(inicio, inicio + filtro.limite).map(({ ocorrencia, cliente }) => ocorrenciaPublica(ocorrencia, cliente)),
    };
  }

  async ocorrencia(id: string): Promise<{ ocorrencia: OcorrenciaPublica }> {
    const dados = await this.lerOcorrencia(id);
    const empresas = await this.fonte.dados('empresas');
    return { ocorrencia: ocorrenciaPublica(dados, clienteDaOcorrencia(dados, empresas)) };
  }

  /**
   * Acrescenta uma atualização à ocorrência (nunca altera as existentes). Com `idExterno`, reenviar
   * a mesma atualização devolve a já registrada em vez de duplicar (`criada: false`).
   */
  async adicionarAtualizacao(id: string, pedido: PedidoAtualizacaoExterna, chave: ChaveAutenticada) {
    if (!ID_VALIDO.test(id)) throw this.ocorrenciaNaoEncontrada();
    const ref = this.db.collection('ocorrencias').doc(id);
    const agora = this.agora();
    const { criada, dados } = await this.db.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw this.ocorrenciaNaoEncontrada();
      const ocorrencia: Record<string, unknown> = { ...snapshot.data()!, id };
      const atualizacoes = (Array.isArray(ocorrencia.atualizacoes) ? ocorrencia.atualizacoes : []) as Record<string, unknown>[];
      if (pedido.idExterno && atualizacoes.some(a => a?.origem === 'integracao' && a.chaveId === chave.id && a.idExterno === pedido.idExterno)) {
        return { criada: false, dados: ocorrencia };
      }
      const nova: Record<string, unknown> = {
        descricao: pedido.descricao,
        updatedAt: agora,
        responsavel: pedido.autor || chave.nome,
        origem: 'integracao',
        sistema: chave.nome,
        chaveId: chave.id,
        ...(pedido.idExterno ? { idExterno: pedido.idExterno } : {}),
      };
      const novas = [...atualizacoes, nova];
      tx.update(ref, { atualizacoes: novas, updatedAt: agora });
      return { criada: true, dados: { ...ocorrencia, atualizacoes: novas, updatedAt: agora } };
    });

    const empresas = await this.fonte.dados('empresas');
    const cliente = clienteDaOcorrencia(dados, empresas);
    const publica = ocorrenciaPublica(dados, cliente);
    if (criada) {
      // Alimenta o pop-up do Radar. Uma falha aqui não desfaz a atualização já gravada.
      await this.repo.registrarAtualizacaoRecebida({
        ocorrenciaId: id,
        numero: publica.numero,
        empresa: publica.cliente.nome || null,
        idCentral: publica.cliente.idCentral,
        descricao: pedido.descricao,
        autor: pedido.autor || null,
        sistema: chave.nome,
        chaveId: chave.id,
        responsavel: publica.responsavel,
      }).catch(() => console.error('[Integrações] Atualização gravada, mas o aviso para o Radar falhou.'));
    }
    return { criada, ocorrencia: publica };
  }

  private async lerOcorrencia(id: string): Promise<Record<string, unknown>> {
    if (!ID_VALIDO.test(id)) throw this.ocorrenciaNaoEncontrada();
    const snapshot = await this.db.collection('ocorrencias').doc(id).get();
    if (!snapshot.exists) throw this.ocorrenciaNaoEncontrada();
    return { ...snapshot.data()!, id };
  }

  private exigirIdCentral(valor: string): string {
    const idCentral = normalizarIdCentral(valor);
    if (!idCentral || idCentral.length > 64) throw new ErroIntegracao(400, 'id_central_invalido', 'Informe o IdCentral na URL.');
    return idCentral;
  }

  private centralNaoEncontrada(idCentral: string) {
    return new ErroIntegracao(404, 'central_nao_encontrada', `Nenhum cliente do Radar tem o IdCentral ${idCentral}.`);
  }

  private ocorrenciaNaoEncontrada() {
    return new ErroIntegracao(404, 'ocorrencia_nao_encontrada', 'Ocorrência não encontrada no Radar.');
  }
}
