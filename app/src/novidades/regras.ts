import type { Novidade, PerfilNovidade, TipoNovidade } from "./catalogo";

/** Quem nunca marcou nada vê, no primeiro acesso, só o que saiu nestes últimos dias. */
export const DIAS_PRIMEIRO_ACESSO = 7;

export const ROTULO_TIPO_NOVIDADE: Record<TipoNovidade, string> = {
  novidade: "Novidade",
  melhoria: "Melhoria",
  correcao: "Correção",
};

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "2026-12-03" → "03 de dezembro de 2026". */
export function rotuloDataNovidade(data: string): string {
  const [ano, mes, dia] = data.split("-");
  const nomeMes = MESES[Number(mes) - 1];
  return nomeMes ? `${dia} de ${nomeMes} de ${ano}` : data;
}

/** Novidades que o perfil enxerga, da mais nova para a mais antiga. */
export function novidadesDoPerfil(lista: Novidade[], perfil: string): Novidade[] {
  return lista
    .filter((n) => !n.perfis || n.perfis.includes(perfil as PerfilNovidade))
    .sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

/** Dia `AAAA-MM-DD` em Brasília, `dias` antes de `agora`. */
export function diaBrasilia(agora: Date, dias = 0): string {
  const alvo = new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(alvo);
}

/**
 * O que mostrar no pop-up ao entrar: as novidades com id maior que a última vista. Sem marca
 * (primeiro acesso depois desta função existir), só as dos últimos dias, para não despejar
 * o histórico inteiro.
 */
export function novidadesNaoVistas(lista: Novidade[], vistasAte: string | null | undefined, agora: Date): Novidade[] {
  return vistasAte
    ? lista.filter((n) => n.id > vistasAte)
    : lista.filter((n) => n.data >= diaBrasilia(agora, DIAS_PRIMEIRO_ACESSO));
}

/** Maior id entre as novidades (o que se grava como "vistas até"). */
export function idMaisRecente(lista: Novidade[]): string | null {
  return lista.reduce<string | null>((maior, n) => (maior === null || n.id > maior ? n.id : maior), null);
}

/** A maior das duas marcas (cadastro e cópia local), para não reaparecer se uma delas falhou. */
export function maiorMarca(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a) return b || null;
  if (!b) return a;
  return a > b ? a : b;
}

/** Agrupa por dia, mantendo a ordem recebida. */
export function agruparPorDia(lista: Novidade[]): Array<{ data: string; itens: Novidade[] }> {
  const grupos: Array<{ data: string; itens: Novidade[] }> = [];
  for (const novidade of lista) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo?.data === novidade.data) ultimo.itens.push(novidade);
    else grupos.push({ data: novidade.data, itens: [novidade] });
  }
  return grupos;
}
