/**
 * Pontuação da Gamificação configurável pelo Master (documento `configuracoes/pontuacaoGamificacao`).
 * Compartilhado entre o navegador (tela de Gamificação e Histórico) e a API (lançamentos
 * automáticos de Gol e Validação do conhecimento). Ver server/GAMIFICACAO.md.
 */

export const DOC_CONFIG_PONTUACAO = 'pontuacaoGamificacao';

/** Ações lançadas automaticamente pela API (nunca aparecem no seletor manual). */
export const TIPOS_ACAO_AUTOMATICA = ['gol_no_prazo', 'gol_fora_prazo', 'validacao_aprovada'] as const;
export type TipoAcaoAutomatica = typeof TIPOS_ACAO_AUTOMATICA[number];

export interface AcaoPontuacao {
  tipo: string;
  label: string;
  descricao: string;
  /** `null`: ainda sem valor definido — a ação automática não lança nada. */
  pontos: number | null;
  /** Lançada pelo sistema (Gol, Validação, desconto do Suporte). */
  automatica: boolean;
  /** Criada pelo Master na tela de configuração. */
  personalizada: boolean;
  /** Pode ser escolhida no lançamento manual. */
  ativa: boolean;
  /** Ações automáticas: só eventos a partir deste instante geram pontos. */
  vigenteDesde?: number;
}

/** Valores de fábrica. O Master altera pontos (e cria ações) sem mudar lançamentos passados. */
export const ACOES_PADRAO: readonly Omit<AcaoPontuacao, 'personalizada' | 'ativa' | 'vigenteDesde'>[] = [
  { tipo: 'treinamento', label: 'Treinamento realizado', pontos: 1, automatica: false, descricao: 'Realização de treinamento para a equipe ou clientes.' },
  { tipo: 'nova_doc', label: 'Nova documentação aprovada', pontos: 3, automatica: false, descricao: 'Criação de novos artigos, playbooks ou bases de conhecimento.' },
  { tipo: 'att_doc', label: 'Atualização relevante de documentação', pontos: 1, automatica: false, descricao: 'Melhorias ou correções significativas em documentos existentes.' },
  { tipo: 'ferramenta_aut', label: 'Ferramenta ou automação aprovada', pontos: 5, automatica: false, descricao: 'Desenvolvimento e aprovação de scripts, automações ou ferramentas internas.' },
  { tipo: 'chamado_falha', label: 'Chamado decorrente de falha de treinamento comprovada', pontos: -1, automatica: false, descricao: 'Incidente ou problema gerado por gap direto de treinamento comprovado.' },
  { tipo: 'gol_no_prazo', label: 'Gol no prazo', pontos: null, automatica: true, descricao: 'Lançado sozinho para o treinador responsável quando o cliente bate o Gol em até 30 dias da entrada.' },
  { tipo: 'gol_fora_prazo', label: 'Gol fora do prazo', pontos: null, automatica: true, descricao: 'Lançado sozinho para o treinador responsável quando o cliente bate o Gol depois dos 30 dias da entrada.' },
  { tipo: 'validacao_aprovada', label: 'Validação do conhecimento aprovada (≥ 80%)', pontos: null, automatica: true, descricao: 'Lançado sozinho para quem aplicou a validação, na primeira tentativa aprovada do cliente (qualquer tentativa).' },
];

/** Rótulos de ações do sistema que não são configuráveis aqui. */
export const ROTULOS_ACOES_SISTEMA: Record<string, string> = {
  desconto_suporte: 'Desconto por contato do cliente com o Suporte',
};

export const LIMITE_PONTOS_ACAO = 100;
const TIPO_PERSONALIZADO = /^custom_[a-z0-9_]{1,40}$/;

export interface AcaoPersonalizada { tipo: string; label: string; descricao: string; pontos: number; ativa: boolean }

/** Conteúdo do documento de configuração, já validado. */
export interface ConfigPontuacaoGamificacao {
  /** Pontos que substituem o padrão de cada ação de fábrica; `null` = sem valor (automáticas). */
  pontos: Record<string, number | null>;
  /** Início da vigência (ms) das ações automáticas. */
  vigenteDesde: Partial<Record<TipoAcaoAutomatica, number>>;
  personalizadas: AcaoPersonalizada[];
}

const pontosValidos = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= LIMITE_PONTOS_ACAO;
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Lê o documento descartando valores malformados (documento editado à mão não quebra a tela). */
export function lerConfigPontuacao(bruto: unknown): ConfigPontuacaoGamificacao {
  const dados = bruto && typeof bruto === 'object' ? bruto as Record<string, unknown> : {};
  const pontos: Record<string, number | null> = {};
  const brutoPontos = dados.pontos && typeof dados.pontos === 'object' ? dados.pontos as Record<string, unknown> : {};
  for (const acao of ACOES_PADRAO) {
    const v = brutoPontos[acao.tipo];
    if (pontosValidos(v)) pontos[acao.tipo] = v;
    else if (v === null && acao.automatica) pontos[acao.tipo] = null;
  }
  const vigenteDesde: ConfigPontuacaoGamificacao['vigenteDesde'] = {};
  const brutoVigencia = dados.vigenteDesde && typeof dados.vigenteDesde === 'object' ? dados.vigenteDesde as Record<string, unknown> : {};
  for (const tipo of TIPOS_ACAO_AUTOMATICA) {
    const v = brutoVigencia[tipo];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) vigenteDesde[tipo] = v;
  }
  const vistos = new Set<string>();
  const personalizadas = (Array.isArray(dados.personalizadas) ? dados.personalizadas : []).flatMap((item): AcaoPersonalizada[] => {
    if (!item || typeof item !== 'object') return [];
    const a = item as Record<string, unknown>;
    const tipo = typeof a.tipo === 'string' ? a.tipo : '';
    const label = texto(a.label, 120);
    if (!TIPO_PERSONALIZADO.test(tipo) || vistos.has(tipo) || !label || !pontosValidos(a.pontos)) return [];
    vistos.add(tipo);
    return [{ tipo, label, descricao: texto(a.descricao, 300), pontos: a.pontos, ativa: a.ativa !== false }];
  });
  return { pontos, vigenteDesde, personalizadas };
}

/** Lista final das ações: padrão com os valores do Master + ações personalizadas. */
export function montarAcoesPontuacao(config: ConfigPontuacaoGamificacao): AcaoPontuacao[] {
  const padrao = ACOES_PADRAO.map((acao): AcaoPontuacao => ({
    ...acao,
    pontos: Object.prototype.hasOwnProperty.call(config.pontos, acao.tipo) ? config.pontos[acao.tipo] : acao.pontos,
    personalizada: false,
    ativa: !acao.automatica,
    ...(acao.automatica ? { vigenteDesde: config.vigenteDesde[acao.tipo as TipoAcaoAutomatica] } : {}),
  }));
  return [...padrao, ...config.personalizadas.map(p => ({ ...p, automatica: false, personalizada: true }))];
}

export function pontosDaAcao(config: ConfigPontuacaoGamificacao, tipo: string): number | null {
  return montarAcoesPontuacao(config).find(a => a.tipo === tipo)?.pontos ?? null;
}

/**
 * Pontos de um treinamento ao criar ou editar o lançamento. Cancelado/ausente vale 0; numa
 * edição o valor já lançado é mantido, para a mudança de configuração não reescrever o passado.
 */
export function pontosTreinamento(config: ConfigPontuacaoGamificacao, zerado: boolean, pontosAnteriores?: number): number {
  if (zerado) return 0;
  if (typeof pontosAnteriores === 'number' && pontosAnteriores !== 0) return pontosAnteriores;
  return pontosDaAcao(config, 'treinamento') ?? 1;
}

/** Identificador estável de uma ação criada pelo Master. */
export function gerarTipoPersonalizado(label: string, existentes: string[]): string {
  const base = label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'acao';
  let tipo = `custom_${base}`, n = 2;
  while (existentes.includes(tipo)) tipo = `custom_${base}_${n++}`;
  return tipo;
}

// ---------------------------------------------------------------- Gol

/** Prazo do Gol: 30 dias corridos desde a entrada (mesmo do indicador Gol no Prazo). */
export const PRAZO_DIAS_GOL = 30;

export interface ClienteGol {
  nomeEmpresa: string; dataEntrada?: string; excluidoIndicadorGol?: boolean;
  conclusaoUnilateralCapacitacao?: boolean; isOngoing?: boolean; isCancelled?: boolean;
}
export interface OcorrenciaGol { id?: string; empresa: string; tipo?: string; dataOcorrencia?: number }

/** Esteiras que entram no indicador de Gol: sem cancelados, ongoing, conclusão unilateral ou retirada pelo Master. */
export function pertenceEsteirasElegiveisGol(empresa: ClienteGol): boolean {
  return empresa.excluidoIndicadorGol !== true && empresa.conclusaoUnilateralCapacitacao !== true
    && !empresa.isOngoing && !empresa.isCancelled;
}

/** Primeira ocorrência de Gol do cliente (a mais antiga). */
export function encontrarOcorrenciaGol<T extends OcorrenciaGol>(ocorrencias: T[], nomeEmpresa: string): T | undefined {
  const alvo = nomeEmpresa.trim().toLowerCase();
  return ocorrencias
    .filter(o => o.tipo === 'Gol' && (o.dataOcorrencia ?? 0) > 0 && (o.empresa || '').trim().toLowerCase() === alvo)
    .sort((a, b) => a.dataOcorrencia! - b.dataOcorrencia!)[0];
}

/** Meia-noite de Brasília da data `YYYY-MM-DD` (a mesma do navegador no fuso do Brasil). */
export function inicioDiaBrasilia(iso?: string): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const valor = Date.parse(`${iso}T00:00:00-03:00`);
  return Number.isFinite(valor) ? valor : null;
}

/** Gol batido pelo cliente e se foi dentro do prazo; `null` sem Gol ou fora das esteiras elegíveis. */
export function avaliarGolCliente<T extends OcorrenciaGol>(empresa: ClienteGol, ocorrencias: T[]):
  { ocorrencia: T; noPrazo: boolean; instante: number } | null {
  if (!pertenceEsteirasElegiveisGol(empresa)) return null;
  const entrada = inicioDiaBrasilia(empresa.dataEntrada);
  if (entrada === null) return null;
  const ocorrencia = encontrarOcorrenciaGol(ocorrencias, empresa.nomeEmpresa);
  if (!ocorrencia) return null;
  const instante = ocorrencia.dataOcorrencia!;
  return { ocorrencia, instante, noPrazo: instante <= entrada + PRAZO_DIAS_GOL * 86_400_000 };
}
