import type { Ocorrencia } from "../types";

export type ResultadoCsat = "Bom" | "Ruim";

/** Mesma regra do link público (server/src/infrastructure/web/csat.ts): "Bom" a partir de 4 estrelas. */
export function resultadoDaNota(nota: number): ResultadoCsat {
  return nota >= 4 ? "Bom" : "Ruim";
}

export function notaCsatValida(nota: unknown): nota is number {
  return typeof nota === "number" && Number.isInteger(nota) && nota >= 1 && nota <= 5;
}

/**
 * Nota em estrelas de cada item de `treinamentoResultados`, na mesma posição. Usa o registro
 * manual (`treinamentoResultadosNotas`) ou as respostas do link CSAT; resultados antigos,
 * gravados só como Bom/Ruim, ficam com `null`.
 */
export function notasDosResultados(
  o: Pick<Ocorrencia, "treinamentoResultados" | "treinamentoResultadosNotas" | "csatRespostas">,
): (number | null)[] {
  const resultados = o.treinamentoResultados ?? [];
  const alinhar = (notas: (number | null | undefined)[]) =>
    resultados.map((resultado, i) => {
      const nota = notas[i];
      return notaCsatValida(nota) && resultadoDaNota(nota) === resultado ? nota : null;
    });
  if (o.treinamentoResultadosNotas?.length === resultados.length) {
    return alinhar(o.treinamentoResultadosNotas);
  }
  if (o.csatRespostas?.length === resultados.length) {
    return alinhar(o.csatRespostas.map((r) => r.nota));
  }
  return resultados.map(() => null);
}
