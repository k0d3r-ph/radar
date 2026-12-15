import type { EscopoIntegracao, SituacaoCliente, TipoEventoIntegracao } from '../integracoes.js';

/** Chave como a lista do Master mostra: nunca inclui a chave nem o segredo do webhook. */
export interface ChaveIntegracao {
  id: string;
  nome: string;
  prefixo: string;
  escopos: EscopoIntegracao[];
  webhookUrl: string | null;
  webhookEventos: TipoEventoIntegracao[];
  criadaEm: number;
  criadaPorNome: string | null;
  revogadaEm: number | null;
  revogadaPorNome: string | null;
  ultimoUsoEm: number | null;
  entregas: { pendentes: number; falhas: number; ultimaEntregaEm: number | null; ultimoErro: string | null };
}

/** Chave autenticada numa requisição da API pública. */
export interface ChaveAutenticada {
  id: string;
  nome: string;
  escopos: EscopoIntegracao[];
}

export interface NovaChaveIntegracao {
  id: string;
  nome: string;
  prefixo: string;
  hash: string;
  escopos: EscopoIntegracao[];
  webhookUrl: string | null;
  webhookSegredo: string | null;
  webhookEventos: TipoEventoIntegracao[];
  criadaPorUid: string;
  criadaPorNome: string;
}

export interface EventoIntegracao {
  id: number;
  tipo: TipoEventoIntegracao;
  empresaId: string | null;
  idCentral: string | null;
  dados: Record<string, unknown>;
  criadoEm: number;
}

export interface NovoEventoIntegracao {
  tipo: TipoEventoIntegracao;
  empresaId: string;
  idCentral: string | null;
  dados: Record<string, unknown>;
}

/** Entrega reservada para envio (o worker a marca como entregue ou reagenda). */
export interface EntregaPendente {
  eventoId: number;
  chaveId: string;
  tentativas: number;
  url: string;
  segredo: string;
  evento: EventoIntegracao;
  /** A chave foi revogada ou ficou sem webhook depois que o evento entrou na fila. */
  chaveInativa: boolean;
}

export interface EntregaResumo {
  eventoId: number;
  tipo: string;
  idCentral: string | null;
  status: 'pendente' | 'entregue' | 'falhou';
  tentativas: number;
  ultimoStatusHttp: number | null;
  ultimoErro: string | null;
  entregueEm: number | null;
  criadoEm: number;
}

export interface AtualizacaoRecebida {
  id: number;
  ocorrenciaId: string;
  numero: string | null;
  empresa: string | null;
  idCentral: string | null;
  descricao: string;
  autor: string | null;
  sistema: string | null;
  /** Responsável pela ocorrência quando a atualização chegou. */
  responsavel: string | null;
  recebidaEm: number;
}

export type NovaAtualizacaoRecebida = Omit<AtualizacaoRecebida, 'id' | 'recebidaEm'> & { chaveId: string };

/** `null`: todas (Master). Com chave: só as de ocorrências desse responsável (ver chaveResponsavel). */
export type FiltroAvisos = { responsavelChave: string } | null;

export interface RepositorioIntegracoes {
  listarChaves(): Promise<ChaveIntegracao[]>;
  criarChave(chave: NovaChaveIntegracao): Promise<void>;
  /**
   * Atualiza permissões e webhook de uma chave ativa (null se não existe ou está revogada). Usa
   * `novoSegredo` só se a chave passa a ter webhook sem ter segredo; aí o devolve em `segredoGerado`.
   * Entregas pendentes de eventos que deixaram de ser assinados (ou sem webhook) são encerradas.
   */
  atualizarChave(id: string, dados: {
    escopos: EscopoIntegracao[]; webhookUrl: string | null; webhookEventos: TipoEventoIntegracao[]; novoSegredo: string;
  }): Promise<{ segredoGerado: string | null } | null>;
  /** Marca como revogada; devolve false se não existe ou já estava revogada. */
  revogarChave(id: string, porNome: string): Promise<boolean>;
  /** Chave ativa com esse hash, ou null. */
  autenticar(hash: string): Promise<ChaveAutenticada | null>;
  registrarUso(id: string): Promise<void>;
  /** Dados para o teste do webhook (só de chave ativa com webhook). */
  webhookDaChave(id: string): Promise<{ url: string; segredo: string; nome: string } | null>;
  listarEntregas(chaveId: string, limite: number): Promise<EntregaResumo[]>;

  /** Última situação conhecida de cada cliente. */
  lerSituacoes(): Promise<Map<string, SituacaoCliente>>;
  /** Grava a situação e, na mesma transação, os eventos e as entregas para os webhooks inscritos. */
  registrarSituacao(empresaId: string, situacao: SituacaoCliente, eventos: NovoEventoIntegracao[]): Promise<void>;
  /** Primeira leitura de clientes ainda sem situação gravada: só grava, sem eventos. */
  semearSituacoes(situacoes: [string, SituacaoCliente][]): Promise<void>;
  removerSituacoes(empresaIds: string[]): Promise<void>;
  listarEventos(depoisDe: number, limite: number): Promise<EventoIntegracao[]>;

  /** Reserva até `limite` entregas vencidas por `reservaMs` (outra execução não as pega). */
  reservarEntregas(limite: number, reservaMs: number): Promise<EntregaPendente[]>;
  concluirEntrega(eventoId: number, chaveId: string, statusHttp: number | null): Promise<void>;
  /** `proximaEm` null marca como falha definitiva. */
  reagendarEntrega(eventoId: number, chaveId: string, statusHttp: number | null, erro: string, proximaEm: number | null): Promise<void>;
  /** Apaga eventos (e entregas) e atualizações recebidas mais antigos que o limite. */
  limparAntigos(antesDe: number): Promise<number>;

  registrarAtualizacaoRecebida(atualizacao: NovaAtualizacaoRecebida): Promise<number>;
  /**
   * Atualizações depois de `depoisDe`, da mais antiga para a mais nova. Sem `depoisDe`, devolve só o
   * id mais recente (para quem acabou de entrar não ver avisos antigos). `ultimoId` é o maior id da
   * tabela inteira: serve de cursor mesmo para quem só vê as próprias.
   */
  listarAtualizacoesRecebidas(depoisDe: number | null, limite: number, filtro: FiltroAvisos): Promise<{ ultimoId: number; atualizacoes: AtualizacaoRecebida[] }>;
  /** As `limite` mais recentes, da mais nova para a mais antiga (lista do sino). */
  listarAtualizacoesRecentes(limite: number, filtro: FiltroAvisos): Promise<{ ultimoId: number; atualizacoes: AtualizacaoRecebida[] }>;
}
