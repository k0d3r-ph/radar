/**
 * Rascunhos do campo de mensagem da tela Conversas, guardados no navegador por usuário: quem
 * sai da tela (ou recarrega a página) encontra o texto ao voltar. Só texto; anexos e áudios
 * gravados não ficam guardados.
 */

/** Rascunho parado há mais tempo que isso é descartado. */
export const VALIDADE_RASCUNHO_MS = 14 * 24 * 60 * 60 * 1000;
/** Mais rascunhos que isso: ficam os mais recentes. */
export const MAXIMO_RASCUNHOS = 200;
const TAMANHO_MAXIMO_TEXTO = 4096;

export interface RascunhoGuardado {
  texto: string;
  /** Última alteração (ms). */
  em: number;
}

export type RascunhosGuardados = Record<string, RascunhoGuardado>;

export function chaveRascunhos(uid: string): string {
  return `radar:conversas:rascunhos:${uid}`;
}

/** Lê o que está guardado, descartando formato inválido, texto vazio e rascunho vencido. */
export function lerRascunhos(valor: unknown, agora: number): RascunhosGuardados {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
  const lidos: RascunhosGuardados = {};
  for (const [conversaId, item] of Object.entries(valor as Record<string, unknown>)) {
    if (!item || typeof item !== "object") continue;
    const { texto, em } = item as Record<string, unknown>;
    if (typeof texto !== "string" || !texto.trim() || typeof em !== "number" || !Number.isFinite(em)) continue;
    if (agora - em > VALIDADE_RASCUNHO_MS) continue;
    lidos[conversaId] = { texto: texto.slice(0, TAMANHO_MAXIMO_TEXTO), em };
  }
  return lidos;
}

/**
 * Junta os textos atuais da tela com o que estava guardado: texto novo ou alterado ganha a data
 * de agora, texto vazio sai, e só ficam os `MAXIMO_RASCUNHOS` mais recentes.
 */
export function atualizarRascunhos(
  guardados: RascunhosGuardados,
  textos: Record<string, string>,
  agora: number,
): RascunhosGuardados {
  const proximos: RascunhosGuardados = {};
  for (const [conversaId, texto] of Object.entries(textos)) {
    if (!texto.trim()) continue;
    const anterior = guardados[conversaId];
    proximos[conversaId] = anterior && anterior.texto === texto ? anterior : { texto, em: agora };
  }
  const ordenados = Object.entries(proximos).sort(([, a], [, b]) => b.em - a.em).slice(0, MAXIMO_RASCUNHOS);
  return Object.fromEntries(ordenados);
}

export function textosDosRascunhos(guardados: RascunhosGuardados): Record<string, string> {
  return Object.fromEntries(Object.entries(guardados).map(([id, r]) => [id, r.texto]));
}
