import type { ContadorPerdasScore, Empresa } from "../types";

type RespostaSimNao = "Sim" | "Não" | "";

/** Formato do questionário de score usado em Home e Histórico (estruturalmente idêntico nos dois). */
export interface ScoreFormAnswers {
  entraComputador: RespostaSimNao;
  compartilhaTela: RespostaSimNao;
  fazPerguntas: RespostaSimNao;
  recordaTemas: RespostaSimNao;
  faltouDoisDias: RespostaSimNao;
  estruturaNecessaria: RespostaSimNao;
  clienteReclamante: RespostaSimNao;
  clienteSumido: RespostaSimNao;
}

/**
 * Perguntas cuja perda é escalonada: a 1ª marcação seguida de "Não" (desde o
 * último "Sim") só cancela o bônus do "Sim" (contribui 0); a partir da 2ª
 * marcação seguida já pune `valorPorMarcacao` por marcação, até o teto de
 * `(maxMarcacoes - 1) * valorPorMarcacao`. Marcar "Sim" dá o ganho cheio
 * (`ganhoSim`) e zera o contador de perdas.
 */
const PERGUNTAS_PERDA_ESCALONADA = {
  entraComputador: { ganhoSim: 1.0, valorPorMarcacao: 1.0, maxMarcacoes: 2 },
  compartilhaTela: { ganhoSim: 1.0, valorPorMarcacao: 1.0, maxMarcacoes: 2 },
} as const;

/** Perda da 1ª marcação de "Não" seguida em "Cliente se recorda de temas anteriores?". */
const RECORDA_TEMAS_PERDA_NIVEL_1 = 2.0;
/** Perda adicional da 2ª marcação de "Não" seguida (acima da do nível 1). */
const RECORDA_TEMAS_PERDA_NIVEL_2 = 3.0;
/** Bônus de "Sim" quando não há perda pendente para recuperar. */
const RECORDA_TEMAS_GANHO_SIM = 2.0;

const RECORDA_TEMAS_PERDA_MAX =
  RECORDA_TEMAS_PERDA_NIVEL_1 + RECORDA_TEMAS_PERDA_NIVEL_2;

/**
 * Calcula a contribuição ao score da pergunta "Cliente se recorda de temas anteriores?"
 * e a nova perda acumulada a persistir em {@link ContadorPerdasScore.recordaTemas}.
 *
 * "Não" na 1ª marcação seguida só cancela o bônus do "Sim" (contribui 0); a partir da
 * 2ª marcação seguida já pune de verdade com {@link RECORDA_TEMAS_PERDA_NIVEL_2}. "Sim"
 * dá o ganho cheio {@link RECORDA_TEMAS_GANHO_SIM} e zera o contador de perdas.
 */
function calcularRecordaTemas(
  resposta: RespostaSimNao,
  perdaAnterior: number,
): { contribuicao: number; perda: number } {
  if (resposta === "Sim") {
    return { contribuicao: RECORDA_TEMAS_GANHO_SIM, perda: 0 };
  }

  if (resposta === "Não") {
    if (perdaAnterior <= 0) {
      // 1ª marcação seguida só cancela o bônus do Sim (contribui 0).
      return { contribuicao: 0, perda: RECORDA_TEMAS_PERDA_NIVEL_1 };
    }
    // A partir da 2ª marcação seguida já pune de verdade.
    return { contribuicao: -RECORDA_TEMAS_PERDA_NIVEL_2, perda: RECORDA_TEMAS_PERDA_MAX };
  }

  return { contribuicao: 0, perda: perdaAnterior };
}

/**
 * Calcula score e tipo (Fast/Safety) a partir das respostas do questionário, aplicando
 * perda crescente nas perguntas de {@link PERGUNTAS_PERDA_ESCALONADA} conforme o histórico
 * de marcações em `contadoresAnteriores` (persistido em {@link Empresa.scoreContadoresPerda}).
 * Retorna os contadores já atualizados, para serem salvos junto com o score.
 */
export function calcularPontuacaoScore(
  respostas: ScoreFormAnswers,
  contadoresAnteriores?: ContadorPerdasScore,
): { score: number; tipo: "Fast" | "Safety"; contadores: ContadorPerdasScore } {
  let score = 0;
  const contadores: ContadorPerdasScore = {};

  (Object.keys(PERGUNTAS_PERDA_ESCALONADA) as (keyof typeof PERGUNTAS_PERDA_ESCALONADA)[]).forEach(
    (chave) => {
      const config = PERGUNTAS_PERDA_ESCALONADA[chave];
      const resposta = respostas[chave];
      if (resposta === "Sim") {
        score += config.ganhoSim;
        contadores[chave] = 0;
      } else if (resposta === "Não") {
        const marcacoes = Math.min((contadoresAnteriores?.[chave] || 0) + 1, config.maxMarcacoes);
        contadores[chave] = marcacoes;
        // 1ª marcação só cancela o bônus do Sim (contribui 0); a partir da 2ª já pune de verdade.
        score -= config.valorPorMarcacao * (marcacoes - 1);
      } else {
        contadores[chave] = contadoresAnteriores?.[chave] || 0;
      }
    },
  );

  {
    const { contribuicao, perda } = calcularRecordaTemas(
      respostas.recordaTemas,
      contadoresAnteriores?.recordaTemas || 0,
    );
    score += contribuicao;
    contadores.recordaTemas = perda;
  }

  if (respostas.fazPerguntas === "Sim") score += 2.0;

  if (respostas.faltouDoisDias === "Sim") {
    score -= 1.0;
  } else if (respostas.faltouDoisDias === "Não") {
    score += 1.0;
  }

  if (respostas.estruturaNecessaria === "Sim") score += 1.0;

  if (respostas.clienteReclamante === "Sim") {
    score -= 3.0;
  } else if (respostas.clienteReclamante === "Não") {
    score += 2.0;
  }

  if (respostas.clienteSumido === "Sim") score -= 5.0;

  const tipo = score >= 6 ? "Fast" : "Safety";
  return { score, tipo, contadores };
}

/** Limite (para mais ou para menos) do ajuste manual por percepção do treinador. */
export const LIMITE_AJUSTE_PERCEPCAO_SCORE = 2;

/** Incremento do ajuste manual por percepção do treinador. */
export const PASSO_AJUSTE_PERCEPCAO_SCORE = 0.5;

/** Ajuste manual informado pelo treinador ao finalizar o cálculo do score. */
export type AjustePercepcaoScore = NonNullable<Empresa["scoreAjustePercepcao"]>;

/** Ajuste ainda em edição no questionário (antes de virar registro com responsável e data). */
export interface AjustePercepcaoRascunho {
  valor: number;
  justificativa: string;
}

export const AJUSTE_PERCEPCAO_VAZIO: AjustePercepcaoRascunho = {
  valor: 0,
  justificativa: "",
};

/** O ajuste só pode ser confirmado com justificativa quando altera o score. */
export function ajustePercepcaoValido(ajuste: AjustePercepcaoRascunho): boolean {
  return ajuste.valor === 0 || ajuste.justificativa.trim().length > 0;
}

/** Rascunho inicial ao abrir o questionário: o ajuste salvo no último cálculo, se houver. */
export function rascunhoDoAjustePercepcao(
  salvo?: AjustePercepcaoScore | null,
): AjustePercepcaoRascunho {
  if (!salvo || !salvo.valor) return AJUSTE_PERCEPCAO_VAZIO;
  return { valor: salvo.valor, justificativa: salvo.justificativa || "" };
}

/**
 * Converte o rascunho no registro a gravar. Se o treinador manteve o mesmo ajuste
 * (valor e justificativa), preserva quem o fez e quando; caso contrário, registra o
 * usuário atual. Sem ajuste, devolve `null` para limpar o campo.
 */
export function registrarAjustePercepcao(
  rascunho: AjustePercepcaoRascunho,
  anterior: AjustePercepcaoScore | null | undefined,
  responsavel: string | undefined,
  agora = Date.now(),
): AjustePercepcaoScore | null {
  const valor = normalizarValorAjustePercepcao(rascunho.valor);
  if (valor === 0) return null;
  const justificativa = rascunho.justificativa.trim();
  if (anterior && anterior.valor === valor && anterior.justificativa === justificativa) {
    return anterior;
  }
  return { valor, justificativa, responsavel: responsavel || undefined, criadoEm: agora };
}

/** Mantém o valor do ajuste dentro do limite e múltiplo do passo (evita 0,30000000000000004). */
export function normalizarValorAjustePercepcao(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  const limitado = Math.max(
    -LIMITE_AJUSTE_PERCEPCAO_SCORE,
    Math.min(LIMITE_AJUSTE_PERCEPCAO_SCORE, valor),
  );
  return Math.round(limitado / PASSO_AJUSTE_PERCEPCAO_SCORE) * PASSO_AJUSTE_PERCEPCAO_SCORE;
}

/**
 * Aplica o ajuste por percepção do treinador sobre o score calculado pelo questionário
 * e recalcula o tipo (Fast/Safety). Sem ajuste (ou ajuste 0), devolve o resultado intacto.
 */
export function aplicarAjustePercepcao<T extends { score: number; tipo: "Fast" | "Safety" }>(
  resultado: T,
  ajuste?: Pick<AjustePercepcaoScore, "valor"> | null,
): T {
  const valor = normalizarValorAjustePercepcao(ajuste?.valor ?? 0);
  if (valor === 0) return resultado;
  const score = resultado.score + valor;
  return { ...resultado, score, tipo: score >= 6 ? "Fast" : "Safety" };
}

/** Linha descritiva do ajuste para o texto das ocorrências de "Mudança de score". */
export function descreverAjustePercepcao(ajuste?: AjustePercepcaoScore | null): string {
  if (!ajuste || ajuste.valor === 0) return "";
  const sinal = ajuste.valor > 0 ? "+" : "−";
  return `Ajuste por percepção do treinador: ${sinal}${formatarPontos(Math.abs(ajuste.valor))} (${ajuste.justificativa})`;
}

/** Quantos dias uma redução de score por contato com o Suporte permanece ativa. */
export const DIAS_REDUCAO_SCORE_SUPORTE = 15;

/** Quanto o score cai por contato do cliente com o Suporte para tirar dúvidas. */
export const VALOR_REDUCAO_SCORE_SUPORTE = 1;

export const MOTIVO_REDUCAO_SCORE_SUPORTE = "Contato com o Suporte (dúvida)";

/** Quantos dias uma redução de score por contato com o Treinamento permanece ativa. */
export const DIAS_REDUCAO_SCORE_TREINAMENTO = 15;

/** Quanto o score cai por contato do cliente com o Treinamento para tirar dúvidas. */
export const VALOR_REDUCAO_SCORE_TREINAMENTO = 1;

export const MOTIVO_REDUCAO_SCORE_TREINAMENTO =
  "Contato com o Treinamento (dúvida)";

/** Motivos das reduções criadas por uma ocorrência de Dúvida (Suporte ou Treinamento). */
export const MOTIVOS_REDUCAO_SCORE_DUVIDA: readonly string[] = [
  MOTIVO_REDUCAO_SCORE_SUPORTE,
  MOTIVO_REDUCAO_SCORE_TREINAMENTO,
];

/** Se uma ocorrência com este tipo e departamento gera a redução por dúvida. */
export function ocorrenciaGeraReducaoDuvida(tipo: string, departamento: string): boolean {
  return tipo === "Dúvida" && (departamento === "Suporte" || departamento === "Treinamento");
}

/**
 * Ajustes que sobram ao retirar as reduções por dúvida vinculadas a uma ocorrência
 * (ex.: ela foi reclassificada de Dúvida para Solicitação). Outras reduções da mesma
 * ocorrência, como o intervalo entre agendas, são mantidas.
 */
export function ajustesSemReducaoDuvidaDaOcorrencia(
  ajustes: NonNullable<Empresa["scoreAjustesTemporarios"]>,
  ocorrenciaId: string,
): NonNullable<Empresa["scoreAjustesTemporarios"]> {
  return ajustes.filter(
    (a) => !(a.ocorrenciaId === ocorrenciaId && MOTIVOS_REDUCAO_SCORE_DUVIDA.includes(a.motivo)),
  );
}

/** A partir de quantos dias de intervalo entre a última e a penúltima agenda o score é reduzido. */
export const LIMITE_DIAS_GAP_AGENDA = 5;

/** Quantos dias uma redução de score por intervalo grande entre agendas permanece ativa. */
export const DIAS_REDUCAO_SCORE_GAP_AGENDA = 15;

/** Quanto o score cai quando o intervalo entre a última e a penúltima agenda ultrapassa {@link LIMITE_DIAS_GAP_AGENDA}. */
export const VALOR_REDUCAO_SCORE_GAP_AGENDA = 1;

export const MOTIVO_REDUCAO_SCORE_GAP_AGENDA =
  "Intervalo maior que 5 dias entre agendas";

/** Monta um ajuste temporário de score (ex.: redução por contato de dúvida, ou por gap de agenda). */
export function criarAjusteTemporarioScore(
  motivo: string,
  valor: number,
  dias: number,
  ocorrenciaId?: string,
  /** Início da validade (ms); padrão: agora. Na reclassificação, a data do contato. */
  criadoEm: number = Date.now(),
): NonNullable<Empresa["scoreAjustesTemporarios"]>[number] {
  return {
    motivo,
    valor,
    criadoEm,
    expiraEm: criadoEm + dias * 24 * 60 * 60 * 1000,
    ocorrenciaId,
  };
}

/**
 * Score efetivo do cliente: o valor base menos a soma dos ajustes temporários ainda
 * dentro do prazo (ex.: reduções por contato recente com o Suporte). Ajustes vencidos
 * são ignorados, sem precisar de uma limpeza ativa dos dados salvos.
 */
export function calcularScoreEfetivo(empresa: Pick<Empresa, "score" | "scoreAjustesTemporarios">, agora = Date.now()): number | undefined {
  if (typeof empresa.score !== "number") return undefined;
  const reducaoAtiva = (empresa.scoreAjustesTemporarios || [])
    .filter((a) => a.criadoEm <= agora && a.expiraEm > agora)
    .reduce((soma, a) => soma + a.valor, 0);
  return empresa.score - reducaoAtiva;
}

/**
 * Tipo (Fast/Safety) do cliente considerando o score efetivo (já com reduções
 * temporárias aplicadas), não apenas o `tipo` gravado no momento do questionário.
 * Sem isso, uma redução temporária (ex.: contato com o Suporte) pode derrubar o
 * score para menos de 6 sem que o `tipo` armazenado seja atualizado, deixando o
 * cliente marcado como Fast mesmo com score efetivo baixo.
 */
export function obterTipoEfetivo(
  empresa: Pick<Empresa, "score" | "scoreAjustesTemporarios" | "tipo">,
  agora = Date.now(),
): "Fast" | "Safety" | "" {
  const scoreEfetivo = calcularScoreEfetivo(empresa, agora);
  if (typeof scoreEfetivo !== "number") return empresa.tipo;
  return scoreEfetivo >= 6 ? "Fast" : "Safety";
}

const formatarPontos = (valor: number) => valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/**
 * Descrição da ocorrência "Mudança de score" a registrar quando uma nova redução temporária
 * derruba o tipo efetivo de Fast para Safety; `null` quando a redução não muda o tipo.
 * O texto não usa "Score atual:" de propósito: é o score efetivo, não um novo cálculo.
 */
export function descreverQuedaParaSafetyPorReducao(
  empresa: Pick<Empresa, "score" | "scoreAjustesTemporarios" | "tipo">,
  ajustesNovos: NonNullable<Empresa["scoreAjustesTemporarios"]>,
  motivo: string,
): string | null {
  const depois = { ...empresa, scoreAjustesTemporarios: ajustesNovos };
  if (obterTipoEfetivo(empresa) !== "Fast" || obterTipoEfetivo(depois) !== "Safety") return null;
  const efetivo = calcularScoreEfetivo(depois) as number;
  const base = empresa.score as number;
  return `Mudança automática de Fast para Safety

Motivo: ${motivo}
Score base: ${formatarPontos(base)}
Reduções temporárias ativas: −${formatarPontos(base - efetivo)}
Score efetivo: ${formatarPontos(efetivo)}`;
}

/** Rótulo curto exibido no resumo do score para cada motivo de redução temporária. */
const LABEL_REDUCAO_POR_MOTIVO: Record<string, string> = {
  [MOTIVO_REDUCAO_SCORE_SUPORTE]: "contato com Suporte",
  [MOTIVO_REDUCAO_SCORE_TREINAMENTO]: "contato com Treinamento",
  [MOTIVO_REDUCAO_SCORE_GAP_AGENDA]: "intervalo entre agendas",
};

/**
 * Descreve, em texto curto, os motivos das reduções ativas passadas (ex.: "contato com
 * Suporte", ou "contato com Suporte e contato com Treinamento" quando há mais de um).
 * Usado no resumo do score para não fixar sempre "contato com Suporte", já que a
 * mesma redução pode vir do Treinamento ou de um gap de agenda.
 */
export function descreverMotivosReducaoAtiva(
  ajustes: NonNullable<Empresa["scoreAjustesTemporarios"]>,
): string {
  const labels = Array.from(
    new Set(ajustes.map((a) => LABEL_REDUCAO_POR_MOTIVO[a.motivo] || a.motivo)),
  );
  if (labels.length === 0) return "";
  if (labels.length === 1) return labels[0];
  return `${labels.slice(0, -1).join(", ")} e ${labels[labels.length - 1]}`;
}

/** Ajustes temporários de score ainda dentro do prazo (não vencidos), para exibir a composição do resultado. */
export function obterAjustesAtivos(
  empresa: Pick<Empresa, "scoreAjustesTemporarios">,
): NonNullable<Empresa["scoreAjustesTemporarios"]> {
  const agora = Date.now();
  return (empresa.scoreAjustesTemporarios || []).filter((a) => a.expiraEm > agora);
}

/** Janela de tolerância para casar um ajuste sem `ocorrenciaId` com a ocorrência que o originou. */
const JANELA_CORRELACAO_AJUSTE_MS = 5 * 60 * 1000;

/**
 * Acha a ocorrência que originou um ajuste temporário de score. Ajustes criados
 * a partir da referência gravada em {@link Empresa.scoreAjustesTemporarios} usam
 * `ocorrenciaId` diretamente; ajustes antigos (gravados antes desse campo existir)
 * são casados pela ocorrência de Suporte/Dúvida da mesma empresa gravada no mesmo
 * instante da redução (os dois são gravados em sequência na mesma ação). A
 * comparação usa `updatedAt` — timestamp real de gravação, sempre `Date.now()` — e
 * não `createdAt`/`dataOcorrencia`, que o usuário pode editar livremente no
 * formulário para refletir quando o contato de fato aconteceu.
 */
export function encontrarOcorrenciaDoAjuste<
  T extends {
    id?: string;
    createdAt?: number;
    dataOcorrencia?: number;
    updatedAt?: number;
    departamento: string;
    tipo: string;
  },
>(
  ajuste: { ocorrenciaId?: string; criadoEm: number },
  ocorrenciasDaEmpresa: T[],
): T | undefined {
  if (ajuste.ocorrenciaId) {
    const direta = ocorrenciasDaEmpresa.find((o) => o.id === ajuste.ocorrenciaId);
    if (direta) return direta;
  }

  let melhor: T | undefined;
  let menorDiff = Infinity;
  ocorrenciasDaEmpresa.forEach((o) => {
    if (o.departamento !== "Suporte" || o.tipo !== "Dúvida") return;
    const referencia = o.updatedAt ?? o.createdAt ?? o.dataOcorrencia ?? 0;
    const diff = Math.abs(referencia - ajuste.criadoEm);
    if (diff < menorDiff) {
      menorDiff = diff;
      melhor = o;
    }
  });
  return menorDiff <= JANELA_CORRELACAO_AJUSTE_MS ? melhor : undefined;
}
