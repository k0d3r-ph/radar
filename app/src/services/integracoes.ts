// API de integrações (sistema do CS). Ver server/INTEGRACOES.md.
import { RADAR_API_URL } from './apiConfig';
import { auth } from './firebase';

export const ESCOPOS_INTEGRACAO = ['ocorrencias:ler', 'ocorrencias:atualizar'] as const;
export type EscopoIntegracao = typeof ESCOPOS_INTEGRACAO[number];

export interface EndpointDocumentado {
  metodo: string;
  caminho: string;
  escopo: string;
  descricao: string;
  parametros?: Record<string, string>;
  corpo?: Record<string, string>;
  exemploCorpo?: unknown;
  exemploResposta?: unknown;
  status?: Record<string, string>;
}

export interface DocumentacaoIntegracoes {
  nome: string;
  versao: string;
  baseUrl: string;
  formato: string;
  autenticacao: { descricao: string; cabecalho: string; alternativa: string; escopos: { escopo: string; descricao: string }[] };
  limites: { requisicoesPorMinuto: number; observacao: string };
  erros: { formato: unknown; status: Record<string, string> };
  endpoints: EndpointDocumentado[];
  webhooks: {
    descricao: string;
    deteccao: string;
    cabecalhos: Record<string, string>;
    assinatura: { algoritmo: string; mensagemAssinada: string; exemploNode: string };
    reenvio: { descricao: string };
    eventos: { tipo: string; descricao: string }[];
    exemploCorpo: unknown;
  };
}

export interface ChaveIntegracao {
  id: string;
  nome: string;
  prefixo: string;
  escopos: EscopoIntegracao[];
  webhookUrl: string | null;
  webhookEventos: string[];
  criadaEm: number;
  criadaPorNome: string | null;
  revogadaEm: number | null;
  revogadaPorNome: string | null;
  ultimoUsoEm: number | null;
  entregas: { pendentes: number; falhas: number; ultimaEntregaEm: number | null; ultimoErro: string | null };
}

export interface EntregaWebhook {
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

export interface AvisoIntegracao {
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

export interface PedidoNovaChave {
  nome: string;
  escopos: EscopoIntegracao[];
  webhookUrl: string;
  webhookEventos: string[];
}

export class ErroIntegracoes extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requisicao<T>(caminho: string, init: RequestInit = {}, autenticar = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (autenticar) {
    const usuario = auth.currentUser;
    if (!usuario) throw new ErroIntegracoes(401, 'Entre novamente no Radar.');
    headers.set('Authorization', `Bearer ${await usuario.getIdToken()}`);
  }
  if (init.body) headers.set('Content-Type', 'application/json');
  let resposta: Response;
  try {
    resposta = await fetch(`${RADAR_API_URL}${caminho}`, { ...init, headers, cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new ErroIntegracoes(0, 'Não foi possível conectar ao servidor do Radar. Verifique a conexão e tente novamente.');
  }
  const corpo: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const c = corpo as { erro?: { mensagem?: unknown }; error?: unknown } | null;
    const mensagem = typeof c?.erro?.mensagem === 'string' ? c.erro.mensagem
      : typeof c?.error === 'string' ? c.error
      : 'Não foi possível concluir a operação. Tente novamente.';
    throw new ErroIntegracoes(resposta.status, mensagem);
  }
  return corpo as T;
}

export const obterDocumentacaoIntegracoes = () =>
  requisicao<DocumentacaoIntegracoes>('/api/integracoes/v1', {}, false);

export const listarChavesIntegracao = () =>
  requisicao<{ chaves: ChaveIntegracao[] }>('/api/integracoes/chaves').then(r => r.chaves);

export const criarChaveIntegracao = (pedido: PedidoNovaChave) =>
  requisicao<{ id: string; chave: string; webhookSegredo: string | null }>('/api/integracoes/chaves', {
    method: 'POST',
    body: JSON.stringify({ ...pedido, webhookUrl: pedido.webhookUrl.trim() || null }),
  });

/** Só devolve `webhookSegredo` quando a chave passou a ter webhook agora (mostrar uma única vez). */
export const editarChaveIntegracao = (id: string, pedido: Omit<PedidoNovaChave, 'nome'>) =>
  requisicao<{ webhookSegredo: string | null }>(`/api/integracoes/chaves/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ ...pedido, webhookUrl: pedido.webhookUrl.trim() || null }),
  });

export const revogarChaveIntegracao = (id: string) =>
  requisicao<{ ok: true }>(`/api/integracoes/chaves/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const testarWebhookIntegracao = (id: string) =>
  requisicao<{ ok: boolean; statusHttp: number | null; erro: string | null }>(
    `/api/integracoes/chaves/${encodeURIComponent(id)}/testar-webhook`, { method: 'POST' },
  );

export const listarEntregasIntegracao = (id: string) =>
  requisicao<{ entregas: EntregaWebhook[] }>(`/api/integracoes/chaves/${encodeURIComponent(id)}/entregas`).then(r => r.entregas);

/**
 * Sem `depois`, devolve só o id mais recente (ponto de partida de quem acabou de entrar). O Master
 * recebe as atualizações de todas as ocorrências; os demais perfis, só as das suas.
 */
export const buscarAvisosIntegracao = (depois: number | null) =>
  requisicao<{ ultimoId: number; atualizacoes: AvisoIntegracao[] }>(
    `/api/integracoes/avisos${depois === null ? '' : `?depois=${depois}`}`,
  );

/** As 30 mais recentes (lista do sino), da mais nova para a mais antiga, com o mesmo recorte por perfil. */
export const buscarAvisosRecentesIntegracao = () =>
  requisicao<{ ultimoId: number; atualizacoes: AvisoIntegracao[] }>('/api/integracoes/avisos/recentes');
