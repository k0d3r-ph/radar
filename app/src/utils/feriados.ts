/**
 * Feriados nacionais brasileiros (fixos e móveis, calculados pela data da Páscoa em
 * server/src/domain/feriados.ts).
 * Não inclui feriados estaduais/municipais: o sistema não tem cidade/estado cadastrado
 * por cliente. Usado apenas pela estimativa de prazo da esteira (ver utils/prazoTreinamento.ts);
 * não altera o critério de "dia útil" (segunda a sexta) já usado nos indicadores existentes.
 */
import { feriadosNacionais } from "../../../server/src/domain/feriados.ts";

function formatarISO(data: Date): string {
  const y = data.getFullYear();
  const m = String(data.getMonth() + 1).padStart(2, "0");
  const d = String(data.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const cacheFeriadosPorAno = new Map<number, Set<string>>();

function obterFeriadosNacionais(ano: number): Set<string> {
  const cache = cacheFeriadosPorAno.get(ano);
  if (cache) return cache;
  // Mesma lista do calendário das mensagens automáticas (sem os ajustes da equipe).
  const feriados = new Set(feriadosNacionais(ano).map((feriado) => feriado.data));
  cacheFeriadosPorAno.set(ano, feriados);
  return feriados;
}

export function isFeriadoNacional(data: Date): boolean {
  return obterFeriadosNacionais(data.getFullYear()).has(formatarISO(data));
}

/** Dia útil considerando segunda a sexta e os feriados nacionais do ano. */
export function isDiaUtilComFeriados(data: Date): boolean {
  const diaDaSemana = data.getDay();
  if (diaDaSemana === 0 || diaDaSemana === 6) return false;
  return !isFeriadoNacional(data);
}
