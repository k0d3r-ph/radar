/**
 * Pesos da fila de "Próximo cliente" (Gamificação), calibráveis pelo Master.
 *
 * A carga de cada treinador é a soma de:
 * - treinamentos recentes, cada um valendo o peso da faixa de idade em que está
 *   (depois da última faixa, o treinamento deixa de contar);
 * - clientes ativos na esteira, cada um valendo o peso da faixa de progresso em que
 *   está, com o total multiplicado pelo fator de capacidade do cadastro do treinador.
 *
 * A configuração fica em `configuracoes/pesosDistribuicao`. Sem documento (ou com um
 * documento inválido), valem os pesos de fábrica abaixo.
 */

export const DOC_PESOS_DISTRIBUICAO = "pesosDistribuicao";

export interface FaixaPesoTreinamento {
  /** Último dia (inclusive) de idade do treinamento nesta faixa. */
  ateDias: number;
  peso: number;
}

export interface FaixaPesoProgresso {
  /** Último percentual (inclusive) de progresso na esteira nesta faixa. */
  ateProgresso: number;
  peso: number;
}

export interface PesosDistribuicao {
  treinamentos: FaixaPesoTreinamento[];
  progresso: FaixaPesoProgresso[];
}

export const PESOS_DISTRIBUICAO_PADRAO: PesosDistribuicao = {
  treinamentos: [
    { ateDias: 10, peso: 1.5 },
    { ateDias: 15, peso: 1 },
    { ateDias: 30, peso: 0.5 },
  ],
  progresso: [
    { ateProgresso: 40, peso: 4 },
    { ateProgresso: 80, peso: 0.5 },
    { ateProgresso: 99, peso: 0.2 },
  ],
};

export const LIMITE_FAIXAS = 8;
export const LIMITE_DIAS_JANELA = 365;
export const LIMITE_PESO = 100;
/** Clientes com 100% saem da esteira, então a última faixa vai no máximo até 99%. */
export const LIMITE_PROGRESSO = 99;

type Faixa = { limite: number; peso: number };

/** Mensagem do primeiro problema das faixas, ou `null` quando estão válidas. */
function problemaFaixas(faixas: Faixa[], maximo: number, unidade: string): string | null {
  if (faixas.length === 0) return "Inclua pelo menos uma faixa.";
  if (faixas.length > LIMITE_FAIXAS) return `Use no máximo ${LIMITE_FAIXAS} faixas.`;
  let anterior = 0;
  for (const [indice, faixa] of faixas.entries()) {
    const posicao = `Faixa ${indice + 1}`;
    if (!Number.isInteger(faixa.limite) || faixa.limite < 1 || faixa.limite > maximo) {
      return `${posicao}: o limite deve ser um número inteiro de 1 a ${maximo}${unidade}.`;
    }
    if (faixa.limite <= anterior) {
      return `${posicao}: o limite deve ser maior que o da faixa anterior (${anterior}${unidade}).`;
    }
    if (!Number.isFinite(faixa.peso) || faixa.peso < 0 || faixa.peso > LIMITE_PESO) {
      return `${posicao}: o peso deve ficar entre 0 e ${LIMITE_PESO}.`;
    }
    anterior = faixa.limite;
  }
  return null;
}

/** Problema dos pesos de treinamentos, ou `null` quando estão válidos. */
export function problemaFaixasTreinamento(faixas: FaixaPesoTreinamento[]): string | null {
  return problemaFaixas(
    faixas.map((f) => ({ limite: f.ateDias, peso: f.peso })),
    LIMITE_DIAS_JANELA,
    " dias",
  );
}

/** Problema dos pesos de progresso, ou `null` quando estão válidos. */
export function problemaFaixasProgresso(faixas: FaixaPesoProgresso[]): string | null {
  return problemaFaixas(
    faixas.map((f) => ({ limite: f.ateProgresso, peso: f.peso })),
    LIMITE_PROGRESSO,
    "%",
  );
}

const ehObjeto = (valor: unknown): valor is Record<string, unknown> =>
  !!valor && typeof valor === "object" && !Array.isArray(valor);

/**
 * Lê a configuração gravada. Cada grupo inválido (ou ausente) volta ao padrão de
 * fábrica, para um documento editado à mão não quebrar a fila.
 */
export function lerPesosDistribuicao(dados: unknown): PesosDistribuicao {
  const origem = ehObjeto(dados) ? dados : {};
  const lista = (valor: unknown) => (Array.isArray(valor) ? valor.filter(ehObjeto) : []);

  const treinamentos = lista(origem.treinamentos).map((f) => ({
    ateDias: Number(f.ateDias),
    peso: Number(f.peso),
  }));
  const progresso = lista(origem.progresso).map((f) => ({
    ateProgresso: Number(f.ateProgresso),
    peso: Number(f.peso),
  }));

  return {
    treinamentos:
      problemaFaixasTreinamento(treinamentos) === null
        ? treinamentos
        : PESOS_DISTRIBUICAO_PADRAO.treinamentos.map((f) => ({ ...f })),
    progresso:
      problemaFaixasProgresso(progresso) === null
        ? progresso
        : PESOS_DISTRIBUICAO_PADRAO.progresso.map((f) => ({ ...f })),
  };
}

/** Quantos dias para trás os treinamentos ainda contam (limite da última faixa). */
export function diasJanelaTreinamentos(pesos: PesosDistribuicao): number {
  return pesos.treinamentos[pesos.treinamentos.length - 1]?.ateDias ?? 0;
}

/** Faixa de um treinamento pela idade em dias; -1 depois da janela. */
export function indiceFaixaTreinamento(pesos: PesosDistribuicao, idadeEmDias: number): number {
  return pesos.treinamentos.findIndex((faixa) => idadeEmDias <= faixa.ateDias);
}

/** Faixa de um cliente pelo progresso na esteira; -1 acima da última faixa. */
export function indiceFaixaProgresso(pesos: PesosDistribuicao, progresso: number): number {
  return pesos.progresso.findIndex((faixa) => progresso <= faixa.ateProgresso);
}

export function pesoDoTreinamento(pesos: PesosDistribuicao, idadeEmDias: number): number {
  return pesos.treinamentos[indiceFaixaTreinamento(pesos, idadeEmDias)]?.peso ?? 0;
}

export function pesoDoProgresso(pesos: PesosDistribuicao, progresso: number): number {
  return pesos.progresso[indiceFaixaProgresso(pesos, progresso)]?.peso ?? 0;
}

/** "até 10 dias", "11 a 15 dias"... */
export function rotuloFaixaTreinamento(pesos: PesosDistribuicao, indice: number): string {
  const faixa = pesos.treinamentos[indice];
  if (!faixa) return "";
  if (indice === 0) return `até ${faixa.ateDias} ${faixa.ateDias === 1 ? "dia" : "dias"}`;
  const inicio = pesos.treinamentos[indice - 1].ateDias + 1;
  return inicio === faixa.ateDias ? `${inicio} dias` : `${inicio} a ${faixa.ateDias} dias`;
}

/** "0% a 40%", "41% a 80%"... */
export function rotuloFaixaProgresso(pesos: PesosDistribuicao, indice: number): string {
  const faixa = pesos.progresso[indice];
  if (!faixa) return "";
  const inicio = indice === 0 ? 0 : pesos.progresso[indice - 1].ateProgresso + 1;
  return inicio === faixa.ateProgresso ? `${inicio}%` : `${inicio}% a ${faixa.ateProgresso}%`;
}
