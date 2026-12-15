/**
 * Regras da API de integrações (sistemas externos, ex.: o sistema do CS). Ver server/INTEGRACOES.md.
 *
 * Aqui ficam só regras puras: formato público (JSON) de clientes, ocorrências e eventos,
 * detecção das mudanças da esteira que viram webhook e geração/assinatura de chaves.
 * Nada daqui lê o banco ou faz chamadas de rede.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { normalizarCliente } from './acompanhamentoEsteira.js';

// ---------------------------------------------------------------------------------------------
// Escopos e eventos
// ---------------------------------------------------------------------------------------------

export const ESCOPOS_INTEGRACAO = ['ocorrencias:ler', 'ocorrencias:atualizar'] as const;
export type EscopoIntegracao = typeof ESCOPOS_INTEGRACAO[number];

export const DESCRICAO_ESCOPOS: Record<EscopoIntegracao, string> = {
  'ocorrencias:ler': 'Consultar clientes, ocorrências e eventos pelo IdCentral.',
  'ocorrencias:atualizar': 'Registrar atualizações nas ocorrências do Radar.',
};

export const EVENTOS_INTEGRACAO = [
  'cliente.suspenso',
  'cliente.suspensao_encerrada',
  'cliente.cancelado',
  'cliente.risco_churn',
  'cliente.risco_churn_encerrado',
  'cliente.ongoing',
  'cliente.ongoing_encerrado',
  'cliente.esteira_concluida',
] as const;
export type TipoEventoIntegracao = typeof EVENTOS_INTEGRACAO[number];
/** Evento só enviado pelo botão "Testar webhook"; não fica na fila nem na lista de eventos. */
export const EVENTO_TESTE = 'integracao.teste';

export const DESCRICAO_EVENTOS: Record<TipoEventoIntegracao, string> = {
  'cliente.suspenso': 'O cliente foi suspenso temporariamente da esteira.',
  'cliente.suspensao_encerrada': 'O cliente saiu da suspensão (voltou à esteira ou foi para um estado final).',
  'cliente.cancelado': 'O cliente foi cancelado (definitivo).',
  'cliente.risco_churn': 'O cliente entrou em alerta de risco de churn.',
  'cliente.risco_churn_encerrado': 'O alerta de risco de churn do cliente foi retirado.',
  'cliente.ongoing': 'O cliente passou para Ongoing.',
  'cliente.ongoing_encerrado': 'O cliente deixou de ser Ongoing.',
  'cliente.esteira_concluida': 'A esteira do cliente foi concluída (finalização e follow up final registrados) ou a capacitação foi concluída unilateralmente.',
};

export const ehEscopoIntegracao = (v: unknown): v is EscopoIntegracao =>
  typeof v === 'string' && (ESCOPOS_INTEGRACAO as readonly string[]).includes(v);
export const ehEventoIntegracao = (v: unknown): v is TipoEventoIntegracao =>
  typeof v === 'string' && (EVENTOS_INTEGRACAO as readonly string[]).includes(v);

// ---------------------------------------------------------------------------------------------
// Situação do cliente e detecção de eventos
// ---------------------------------------------------------------------------------------------

/** Situação de um cliente que interessa às integrações. Gravada a cada mudança para comparar. */
export interface SituacaoCliente {
  suspenso: boolean;
  cancelado: boolean;
  riscoChurn: boolean;
  ongoing: boolean;
  concluido: boolean;
}

type DadosCliente = Record<string, unknown>;

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Mesma regra de `clienteConcluidoEsteira` (app/src/utils/suspensaoCliente.ts), mais a conclusão unilateral. */
export function situacaoCliente(empresa: DadosCliente): SituacaoCliente {
  return {
    suspenso: empresa.isSuspended === true,
    cancelado: empresa.isCancelled === true,
    riscoChurn: empresa.alerta === true,
    ongoing: empresa.isOngoing === true,
    concluido: (!!texto(empresa.dataFinalizacao) && !!texto(empresa.dataFollowUpFinal))
      || empresa.conclusaoUnilateralCapacitacao === true,
  };
}

export function lerSituacaoGravada(valor: unknown): SituacaoCliente | null {
  if (!valor || typeof valor !== 'object') return null;
  const v = valor as Record<string, unknown>;
  const chaves: (keyof SituacaoCliente)[] = ['suspenso', 'cancelado', 'riscoChurn', 'ongoing', 'concluido'];
  if (!chaves.every(c => typeof v[c] === 'boolean')) return null;
  return { suspenso: !!v.suspenso, cancelado: !!v.cancelado, riscoChurn: !!v.riscoChurn, ongoing: !!v.ongoing, concluido: !!v.concluido };
}

export const situacoesIguais = (a: SituacaoCliente, b: SituacaoCliente) =>
  a.suspenso === b.suspenso && a.cancelado === b.cancelado && a.riscoChurn === b.riscoChurn
  && a.ongoing === b.ongoing && a.concluido === b.concluido;

/**
 * Eventos gerados pela passagem de `anterior` para `atual`. Cancelamento é definitivo: um
 * cliente que já estava cancelado não gera eventos de saída (ex.: suspensão encerrada).
 */
export function detectarEventos(anterior: SituacaoCliente, atual: SituacaoCliente): TipoEventoIntegracao[] {
  const eventos: TipoEventoIntegracao[] = [];
  if (!anterior.cancelado && atual.cancelado) eventos.push('cliente.cancelado');
  if (!anterior.suspenso && atual.suspenso) eventos.push('cliente.suspenso');
  if (anterior.suspenso && !atual.suspenso && !anterior.cancelado) eventos.push('cliente.suspensao_encerrada');
  if (!anterior.riscoChurn && atual.riscoChurn) eventos.push('cliente.risco_churn');
  if (anterior.riscoChurn && !atual.riscoChurn && !anterior.cancelado) eventos.push('cliente.risco_churn_encerrado');
  if (!anterior.ongoing && atual.ongoing) eventos.push('cliente.ongoing');
  if (anterior.ongoing && !atual.ongoing && !anterior.cancelado) eventos.push('cliente.ongoing_encerrado');
  if (!anterior.concluido && atual.concluido) eventos.push('cliente.esteira_concluida');
  return eventos;
}

// ---------------------------------------------------------------------------------------------
// Formato público (JSON)
// ---------------------------------------------------------------------------------------------

export const normalizarIdCentral = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

/**
 * Chave para comparar o responsável da ocorrência (nome gravado no Histórico) com o nome do
 * usuário logado: sem espaços extras e sem diferença de maiúsculas, como no Histórico. A
 * migração 16 aplica a mesma regra em SQL às linhas antigas.
 */
export const chaveResponsavel = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().toLowerCase() : '');

const isoOuNull = (v: unknown): string | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? new Date(v).toISOString() : null;

const textoOuNull = (v: unknown): string | null => texto(v) || null;

export interface ClientePublico {
  id: string;
  nome: string;
  idCentral: string | null;
  responsavel: string | null;
  csResponsavel: string | null;
  tipoEsteira: string | null;
  produto: string | null;
  dataEntrada: string | null;
  situacao: SituacaoCliente & {
    /** YYYY-MM-DD (horário de Brasília), quando suspenso. */
    dataSuspensao: string | null;
    pendencia: { tipo: string; venceEm: string | null } | null;
  };
  atualizadoEm: string | null;
}

export function clientePublico(empresa: DadosCliente): ClientePublico {
  const pendencia = empresa.pendencia && typeof empresa.pendencia === 'object' ? empresa.pendencia as Record<string, unknown> : null;
  return {
    id: String(empresa.id ?? ''),
    nome: texto(empresa.nomeEmpresa),
    idCentral: normalizarIdCentral(empresa.idCentral) || null,
    responsavel: textoOuNull(empresa.responsavel),
    csResponsavel: textoOuNull(empresa.csResponsavel),
    tipoEsteira: textoOuNull(empresa.tipo),
    produto: textoOuNull(empresa.produto),
    dataEntrada: textoOuNull(empresa.dataEntrada),
    situacao: {
      ...situacaoCliente(empresa),
      dataSuspensao: empresa.isSuspended === true ? textoOuNull(empresa.dataSuspensao) : null,
      pendencia: pendencia?.ativa === true ? { tipo: texto(pendencia.tipoNome), venceEm: textoOuNull(pendencia.venceEm) } : null,
    },
    atualizadoEm: isoOuNull(empresa.updatedAt),
  };
}

export interface AtualizacaoPublica {
  descricao: string;
  em: string | null;
  autor: string | null;
  /** "radar" para quem escreveu no Radar; "integracao" para o que veio de um sistema externo. */
  origem: 'radar' | 'integracao';
  sistema: string | null;
  idExterno: string | null;
}

export interface OcorrenciaPublica {
  id: string;
  numero: string | null;
  cliente: { id: string | null; nome: string; idCentral: string | null };
  tipo: string | null;
  departamento: string | null;
  descricao: string;
  responsavel: string | null;
  temas: string[];
  dataOcorrencia: string | null;
  criadaEm: string | null;
  atualizadaEm: string | null;
  origem: string;
  alertaChurn: boolean;
  retirouAlertaChurn: boolean;
  suspendeuCliente: boolean;
  cancelouCliente: boolean;
  retornouEsteira: boolean;
  chamado: { aberto: true; descricao: string | null; link: string | null } | null;
  atualizacoes: AtualizacaoPublica[];
}

export function atualizacaoPublica(a: Record<string, unknown>): AtualizacaoPublica {
  return {
    descricao: texto(a.descricao),
    em: isoOuNull(a.updatedAt),
    autor: textoOuNull(a.responsavel),
    origem: a.origem === 'integracao' ? 'integracao' : 'radar',
    sistema: textoOuNull(a.sistema),
    idExterno: textoOuNull(a.idExterno),
  };
}

export function ocorrenciaPublica(oc: DadosCliente, cliente: { id?: unknown; idCentral?: unknown } | null): OcorrenciaPublica {
  const atualizacoes = Array.isArray(oc.atualizacoes) ? oc.atualizacoes : [];
  return {
    id: String(oc.id ?? ''),
    numero: textoOuNull(oc.idSeqFormatted),
    cliente: {
      id: cliente?.id ? String(cliente.id) : null,
      nome: texto(oc.empresa),
      idCentral: normalizarIdCentral(cliente?.idCentral) || null,
    },
    tipo: textoOuNull(oc.tipo),
    departamento: textoOuNull(oc.departamento),
    descricao: texto(oc.descricao),
    responsavel: textoOuNull(oc.responsavel),
    temas: Array.isArray(oc.temaOcorrencia) ? oc.temaOcorrencia.filter((t): t is string => typeof t === 'string') : [],
    dataOcorrencia: isoOuNull(oc.dataOcorrencia),
    criadaEm: isoOuNull(oc.createdAt),
    atualizadaEm: isoOuNull(oc.updatedAt),
    origem: oc.origem === 'ssx-desk' ? 'ssx-desk' : oc.validacaoTentativaId ? 'validacao-conhecimento' : 'radar',
    alertaChurn: oc.alerta === true,
    retirouAlertaChurn: oc.retirarAlerta === true,
    suspendeuCliente: oc.suspenderCliente === true,
    cancelouCliente: oc.cancelarCliente === true,
    retornouEsteira: oc.retornarEsteira === true,
    chamado: oc.chamadoAberto === true ? { aberto: true, descricao: textoOuNull(oc.chamadoDescricao), link: textoOuNull(oc.chamadoLink) } : null,
    atualizacoes: atualizacoes
      .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object')
      .map(atualizacaoPublica),
  };
}

/**
 * Clientes com o IdCentral informado e as ocorrências deles. A ocorrência se liga ao cliente
 * pelo nome (mesma regra das telas, sem diferenciar maiúsculas) ou, nas importadas do SSX Desk,
 * pelo id do cliente.
 */
export function ocorrenciasDaCentral(
  idCentral: string,
  empresas: DadosCliente[],
  ocorrencias: DadosCliente[],
): { clientes: DadosCliente[]; ocorrencias: { ocorrencia: DadosCliente; cliente: DadosCliente }[] } {
  const alvo = normalizarIdCentral(idCentral);
  const clientes = alvo ? empresas.filter(e => normalizarIdCentral(e.idCentral) === alvo) : [];
  const porNome = new Map(clientes.map(c => [normalizarCliente(texto(c.nomeEmpresa)), c]));
  const porId = new Map(clientes.map(c => [String(c.id), c]));
  const resultado: { ocorrencia: DadosCliente; cliente: DadosCliente }[] = [];
  for (const oc of ocorrencias) {
    const ssx = oc.ssxDesk && typeof oc.ssxDesk === 'object' ? (oc.ssxDesk as Record<string, unknown>).empresaId : undefined;
    const cliente = porNome.get(normalizarCliente(texto(oc.empresa))) ?? (typeof ssx === 'string' ? porId.get(ssx) : undefined);
    if (cliente) resultado.push({ ocorrencia: oc, cliente });
  }
  return { clientes, ocorrencias: resultado };
}

/** Cliente de uma ocorrência (pelo nome; nas do SSX Desk, também pelo id). */
export function clienteDaOcorrencia(oc: DadosCliente, empresas: DadosCliente[]): DadosCliente | null {
  const nome = normalizarCliente(texto(oc.empresa));
  const ssx = oc.ssxDesk && typeof oc.ssxDesk === 'object' ? (oc.ssxDesk as Record<string, unknown>).empresaId : undefined;
  return empresas.find(e => normalizarCliente(texto(e.nomeEmpresa)) === nome)
    ?? (typeof ssx === 'string' ? empresas.find(e => String(e.id) === ssx) : undefined)
    ?? null;
}

// ---------------------------------------------------------------------------------------------
// Atualização vinda do sistema externo
// ---------------------------------------------------------------------------------------------

export class ErroIntegracao extends Error {
  constructor(public readonly status: number, public readonly codigo: string, message: string) { super(message); }
}

export interface PedidoAtualizacaoExterna {
  descricao: string;
  autor: string;
  /** Id da atualização no sistema de origem: reenviar o mesmo id não duplica a atualização. */
  idExterno: string | null;
}

export const LIMITE_DESCRICAO_ATUALIZACAO = 2000;

export function lerPedidoAtualizacaoExterna(corpo: unknown): PedidoAtualizacaoExterna {
  const c = (corpo && typeof corpo === 'object' ? corpo : {}) as Record<string, unknown>;
  const descricao = texto(c.descricao);
  if (!descricao) throw new ErroIntegracao(400, 'descricao_obrigatoria', 'Informe a descrição da atualização em "descricao".');
  if (descricao.length > LIMITE_DESCRICAO_ATUALIZACAO) {
    throw new ErroIntegracao(400, 'descricao_longa', `A descrição deve ter até ${LIMITE_DESCRICAO_ATUALIZACAO} caracteres.`);
  }
  const autor = texto(c.autor);
  if (autor.length > 120) throw new ErroIntegracao(400, 'autor_longo', 'O nome do autor deve ter até 120 caracteres.');
  const idExterno = c.idExterno === undefined || c.idExterno === null ? '' : normalizarIdCentral(c.idExterno);
  if (idExterno.length > 120) throw new ErroIntegracao(400, 'id_externo_longo', 'O "idExterno" deve ter até 120 caracteres.');
  return { descricao, autor, idExterno: idExterno || null };
}

// ---------------------------------------------------------------------------------------------
// Chaves e assinatura dos webhooks
// ---------------------------------------------------------------------------------------------

const PREFIXO_CHAVE = 'rdr_';

/** Chave em texto puro (mostrada uma única vez), o hash guardado e o prefixo exibido na lista. */
export function gerarChaveIntegracao(): { chave: string; hash: string; prefixo: string } {
  const chave = `${PREFIXO_CHAVE}${randomBytes(32).toString('base64url')}`;
  return { chave, hash: hashChaveIntegracao(chave), prefixo: chave.slice(0, PREFIXO_CHAVE.length + 6) };
}

export const hashChaveIntegracao = (chave: string) => createHash('sha256').update(chave, 'utf8').digest('hex');

export const pareceChaveIntegracao = (v: unknown): v is string =>
  typeof v === 'string' && v.startsWith(PREFIXO_CHAVE) && v.length >= 20 && v.length <= 200;

export const gerarSegredoWebhook = () => `whsec_${randomBytes(24).toString('base64url')}`;

/**
 * Assinatura enviada em `X-Radar-Assinatura`: `t=<segundos>,v1=<hex>`, onde v1 é o
 * HMAC-SHA256 de `<segundos>.<corpo>` com o segredo do webhook (mesmo esquema do Stripe).
 */
export function assinarWebhook(segredo: string, corpo: string, segundos: number): string {
  const v1 = createHmac('sha256', segredo).update(`${segundos}.${corpo}`, 'utf8').digest('hex');
  return `t=${segundos},v1=${v1}`;
}

/** Conferência da assinatura do lado de quem recebe (usada nos testes e no exemplo da documentação). */
export function conferirAssinaturaWebhook(segredo: string, corpo: string, cabecalho: string, agoraSegundos: number, toleranciaSegundos = 300): boolean {
  const partes = Object.fromEntries(cabecalho.split(',').map(p => p.split('=') as [string, string]));
  const t = Number(partes.t);
  if (!Number.isFinite(t) || Math.abs(agoraSegundos - t) > toleranciaSegundos || typeof partes.v1 !== 'string') return false;
  const esperado = Buffer.from(assinarWebhook(segredo, corpo, t).split('v1=')[1], 'hex');
  const recebido = Buffer.from(partes.v1, 'hex');
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}

/** Só http(s); credenciais na URL não são aceitas (iriam parar em logs). */
export function validarUrlWebhook(valor: unknown): string | null {
  const bruto = texto(valor);
  if (!bruto) return null;
  let url: URL;
  try { url = new URL(bruto); } catch { throw new ErroIntegracao(400, 'webhook_invalido', 'Informe uma URL de webhook válida, começando com https://.'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new ErroIntegracao(400, 'webhook_invalido', 'A URL do webhook deve começar com https:// (ou http://).');
  }
  if (url.username || url.password) throw new ErroIntegracao(400, 'webhook_invalido', 'Não inclua usuário e senha na URL do webhook.');
  if (bruto.length > 500) throw new ErroIntegracao(400, 'webhook_invalido', 'A URL do webhook deve ter até 500 caracteres.');
  return url.toString();
}

/** Espera antes de cada nova tentativa de entrega; depois da última, a entrega fica como falha. */
export const ESPERAS_REENVIO_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000, 3 * 60 * 60_000, 6 * 60 * 60_000, 12 * 60 * 60_000, 24 * 60 * 60_000];
