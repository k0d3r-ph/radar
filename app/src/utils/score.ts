import type { ContadorPerdasScore, Empresa } from "../types";

type RespostaSimNao = "Sim" | "Não" | "";

/** Score a partir do qual o cliente é Fast. */
const LIMIAR_SCORE_FAST = 6;

export type CriterioAprendizado =
  | "participacao"
  | "atencao"
  | "compreensao"
  | "aplicacao"
  | "evolucao";

/** 0 = sem evidência, 1 = evidência parcial, 2 = evidência consistente. */
export type NotaAprendizado = 0 | 1 | 2;

/** Notas da percepção do aprendizado; critério ausente = não avaliado (conta como 0). */
export type NotasAprendizado = Partial<Record<CriterioAprendizado, NotaAprendizado>>;

/** Primeira etapa do cálculo: critérios avaliados pelo treinador, todos opcionais. */
export const CRITERIOS_APRENDIZADO: readonly {
  chave: CriterioAprendizado;
  rotulo: string;
  definicao: string;
  /** Leitura de cada nota, na ordem 0, 1 e 2. */
  niveis: readonly [string, string, string];
}[] = [
  {
    chave: "participacao",
    rotulo: "Participação",
    definicao: "Interação ativa, perguntas, respostas e contribuições observadas nas dinâmicas.",
    niveis: [
      "Sem participação observada durante o encontro.",
      "Participação pontual ou reativa mediante estímulo.",
      "Participação ativa, com perguntas e contribuições espontâneas.",
    ],
  },
  {
    chave: "atencao",
    rotulo: "Atenção",
    definicao: "Foco e acompanhamento das explicações, demonstrações e orientações do treinador.",
    niveis: [
      "Sem foco ou acompanhamento observado.",
      "Atenção parcial, com momentos de dispersão.",
      "Foco contínuo e acompanhamento atento durante o encontro.",
    ],
  },
  {
    chave: "compreensao",
    rotulo: "Compreensão",
    definicao: "Entendimento real dos conceitos, regras e fluxos trabalhados durante o encontro.",
    niveis: [
      "Sem evidência de entendimento dos conceitos.",
      "Compreensão parcial; necessita de esclarecimentos adicionais.",
      "Compreensão clara dos conceitos, regras e fluxos.",
    ],
  },
  {
    chave: "aplicacao",
    rotulo: "Aplicação",
    definicao: "Capacidade de colocar o conhecimento em prática em exercícios, cenários ou rotinas.",
    niveis: [
      "Não aplicou o conhecimento na prática.",
      "Aplica com apoio ou em cenários simples com ajustes.",
      "Aplica com autonomia em exercícios, cenários ou rotinas.",
    ],
  },
  {
    chave: "evolucao",
    rotulo: "Evolução",
    definicao: "Progresso demonstrado ao longo do treinamento, superando dúvidas e ajustes iniciais.",
    niveis: [
      "Sem progresso observado ao longo do treinamento.",
      "Evolução moderada com avanços pontuais ao longo do tempo.",
      "Evolução consistente, superando dúvidas e ajustes iniciais.",
    ],
  },
];

/** Soma máxima das notas da percepção do aprendizado (5 critérios × 2). */
export const MAX_NOTA_APRENDIZADO = CRITERIOS_APRENDIZADO.length * 2;

/** Quanto a percepção do aprendizado completa vale no score (1,2 por critério). */
export const PESO_APRENDIZADO_NO_SCORE = 6;

/** Evita resíduos de ponto flutuante (as notas valem múltiplos de 0,6). */
const arredondar = (valor: number) => Math.round(valor * 10) / 10;

/** Soma das notas marcadas (0 a 10) e quantos critérios ficaram sem avaliação. */
export function resumirAprendizado(notas?: NotasAprendizado | null): {
  nota: number;
  semAvaliacao: number;
  pontosScore: number;
} {
  let nota = 0;
  let semAvaliacao = 0;
  CRITERIOS_APRENDIZADO.forEach(({ chave }) => {
    const valor = notas?.[chave];
    if (valor === undefined) semAvaliacao += 1;
    else nota += valor;
  });
  return {
    nota,
    semAvaliacao,
    pontosScore: arredondar((nota / MAX_NOTA_APRENDIZADO) * PESO_APRENDIZADO_NO_SCORE),
  };
}

/** Segunda etapa do cálculo: perguntas de Sim/Não, todas obrigatórias. */
export type ChavePerguntaScore =
  | "entraComputador"
  | "compartilhaTela"
  | "faltouDoisDias"
  | "clienteReclamante";

export const PERGUNTAS_QUESTIONARIO_SCORE: readonly {
  chave: ChavePerguntaScore;
  pergunta: string;
  regra: string;
  descSim: string;
  descNao: string;
}[] = [
  {
    chave: "entraComputador",
    pergunta: "Cliente entra pelo computador?",
    regra: "Sim = +1,0 e zera perda / Não: 1ª vez cancela o bônus, a partir da 2ª = −1,0",
    descSim: "Entra pelo computador",
    descNao: "Não entra pelo computador",
  },
  {
    chave: "compartilhaTela",
    pergunta: "Cliente compartilha a tela?",
    regra: "Sim = +1,0 e zera perda / Não: 1ª vez cancela o bônus, a partir da 2ª = −1,0",
    descSim: "Compartilha a tela",
    descNao: "Não compartilha a tela",
  },
  {
    chave: "faltouDoisDias",
    pergunta: "Cliente faltou 2 dias seguidos?",
    regra: "Sim = −1,0 / Não = +1,0",
    descSim: "Faltou 2 dias seguidos",
    descNao: "Não faltou 2 dias seguidos",
  },
  {
    chave: "clienteReclamante",
    pergunta: "Cliente reclama do sistema?",
    regra: "Sim = −3,0 / Não = +1,0",
    descSim: "Cliente reclama do sistema",
    descNao: "Cliente não reclama do sistema",
  },
];

/** Respostas do cálculo de score (percepção do aprendizado + perguntas), usadas em Home e Histórico. */
export interface ScoreFormAnswers extends Record<ChavePerguntaScore, RespostaSimNao> {
  aprendizado: NotasAprendizado;
}

/**
 * Respostas como estão gravadas. Cálculos antigos não têm `aprendizado` e trazem quatro
 * perguntas que saíram do questionário, ainda exibidas na jornada e no relatório.
 */
export type RespostasScoreSalvas = Partial<ScoreFormAnswers> & {
  fazPerguntas?: RespostaSimNao;
  recordaTemas?: RespostaSimNao;
  estruturaNecessaria?: RespostaSimNao;
  clienteSumido?: RespostaSimNao;
};

export const RESPOSTAS_SCORE_VAZIAS: ScoreFormAnswers = {
  aprendizado: {},
  entraComputador: "",
  compartilhaTela: "",
  faltouDoisDias: "",
  clienteReclamante: "",
};

/** Respostas iniciais ao reabrir o cálculo, descartando as perguntas que saíram do questionário. */
export function respostasScoreParaFormulario(
  salvas?: RespostasScoreSalvas | null,
): ScoreFormAnswers {
  return {
    aprendizado: { ...salvas?.aprendizado },
    entraComputador: salvas?.entraComputador || "",
    compartilhaTela: salvas?.compartilhaTela || "",
    faltouDoisDias: salvas?.faltouDoisDias || "",
    clienteReclamante: salvas?.clienteReclamante || "",
  };
}

export function perguntasScoreSemResposta(respostas: ScoreFormAnswers): ChavePerguntaScore[] {
  return PERGUNTAS_QUESTIONARIO_SCORE.map((p) => p.chave).filter((chave) => !respostas[chave]);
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

/**
 * Calcula score e tipo (Fast/Safety): a percepção do aprendizado vale até
 * {@link PESO_APRENDIZADO_NO_SCORE} e as perguntas somam até 4, totalizando 10. Aplica
 * perda crescente nas perguntas de {@link PERGUNTAS_PERDA_ESCALONADA} conforme o histórico
 * de marcações em `contadoresAnteriores` (persistido em {@link Empresa.scoreContadoresPerda}).
 * Retorna os contadores já atualizados, para serem salvos junto com o score.
 */
export function calcularPontuacaoScore(
  respostas: ScoreFormAnswers,
  contadoresAnteriores?: ContadorPerdasScore,
): { score: number; tipo: "Fast" | "Safety"; contadores: ContadorPerdasScore } {
  let score = resumirAprendizado(respostas.aprendizado).pontosScore;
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

  if (respostas.faltouDoisDias === "Sim") score -= 1.0;
  else if (respostas.faltouDoisDias === "Não") score += 1.0;

  if (respostas.clienteReclamante === "Sim") score -= 3.0;
  else if (respostas.clienteReclamante === "Não") score += 1.0;

  score = arredondar(score);
  return { score, tipo: score >= LIMIAR_SCORE_FAST ? "Fast" : "Safety", contadores };
}

/** "6/10" ou "não avaliada", quando nenhum critério foi marcado (inclui cálculos antigos). */
export function descreverNotaAprendizado(notas?: NotasAprendizado | null): string {
  const { nota, semAvaliacao } = resumirAprendizado(notas);
  return semAvaliacao === CRITERIOS_APRENDIZADO.length
    ? "não avaliada"
    : `${nota}/${MAX_NOTA_APRENDIZADO}`;
}

const descreverNota = (nota?: NotaAprendizado) => (nota === undefined ? "Não avaliado" : `${nota}/2`);

function descreverResposta(
  pergunta: (typeof PERGUNTAS_QUESTIONARIO_SCORE)[number],
  resposta?: RespostaSimNao,
): string {
  if (resposta === "Sim") return pergunta.descSim;
  if (resposta === "Não") return pergunta.descNao;
  return "Não respondido";
}

const rotuloPergunta = (pergunta: string) => pergunta.replace(/\?$/, "");

/** Linhas com todas as respostas, para a ocorrência do primeiro cálculo de score. */
export function descreverRespostasScore(respostas: ScoreFormAnswers): string[] {
  return [
    `- Percepção do aprendizado: ${descreverNotaAprendizado(respostas.aprendizado)}`,
    ...CRITERIOS_APRENDIZADO.map(
      ({ chave, rotulo }) => `- ${rotulo}: "${descreverNota(respostas.aprendizado[chave])}"`,
    ),
    ...PERGUNTAS_QUESTIONARIO_SCORE.map(
      (p) => `- ${rotuloPergunta(p.pergunta)}: "${descreverResposta(p, respostas[p.chave])}"`,
    ),
  ];
}

/** Linhas só com o que mudou em relação ao cálculo anterior (que pode ser do questionário antigo). */
export function descreverMudancasScore(
  antigo: RespostasScoreSalvas,
  novo: ScoreFormAnswers,
): string[] {
  return [
    ...CRITERIOS_APRENDIZADO.filter(
      ({ chave }) => antigo.aprendizado?.[chave] !== novo.aprendizado[chave],
    ).map(
      ({ chave, rotulo }) =>
        `- ${rotulo}: de "${descreverNota(antigo.aprendizado?.[chave])}" para "${descreverNota(novo.aprendizado[chave])}"`,
    ),
    ...PERGUNTAS_QUESTIONARIO_SCORE.filter(
      (p) => (antigo[p.chave] || "") !== novo[p.chave],
    ).map(
      (p) =>
        `- ${rotuloPergunta(p.pergunta)}: de "${descreverResposta(p, antigo[p.chave])}" para "${descreverResposta(p, novo[p.chave])}"`,
    ),
  ];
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
  return scoreEfetivo >= LIMIAR_SCORE_FAST ? "Fast" : "Safety";
}

export const formatarPontos = (valor: number) => valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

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
