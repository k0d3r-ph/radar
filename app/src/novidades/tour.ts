import type { PassoTour } from "./catalogo";

/**
 * Regras do tour guiado das novidades (sem DOM, para poder testar): qual tela cada passo usa,
 * quando o alvo conta como visível e onde desenhar o destaque e o balão.
 */

export interface Retangulo {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface Janela {
  largura: number;
  altura: number;
}

export type LadoBalao = "abaixo" | "acima" | "direita" | "esquerda" | "centro" | "sobreposto";

/** Distância mínima entre o balão e a borda da janela. */
export const MARGEM_JANELA = 12;
/** Respiro entre o elemento e a borda do destaque. */
export const FOLGA_DESTAQUE = 8;
/** Distância entre o destaque e o balão. */
export const DISTANCIA_BALAO = 14;

/** Seletor do elemento marcado com `data-tour="<alvo>"`. */
export function seletorAlvo(alvo: string): string {
  return `[data-tour="${alvo}"]`;
}

/**
 * Tela de um passo: a própria `rota` ou, sem ela, a do passo anterior mais próximo que tenha;
 * se nenhum anterior tiver, a tela onde o tour começou. Assim "Voltar" leva à tela certa.
 */
export function rotaDoPasso(passos: PassoTour[], indice: number, origem: string): string {
  for (let i = Math.min(indice, passos.length - 1); i >= 0; i -= 1) {
    const rota = passos[i]?.rota;
    if (rota) return rota;
  }
  return origem;
}

/** Se a tela atual não é a do passo. Rota sem `?` aceita qualquer busca na mesma tela. */
export function precisaNavegar(atual: { pathname: string; search: string }, rota: string): boolean {
  const [caminho, busca = ""] = rota.split("?");
  if (atual.pathname !== caminho) return true;
  return busca !== "" && atual.search !== `?${busca}`;
}

/**
 * Alvo visível: tem tamanho e está ao menos em parte dentro da largura da janela. Um menu
 * recolhido para fora da tela (celular) não conta; fora na vertical se resolve rolando.
 */
export function alvoVisivel(r: Retangulo, janela: Janela): boolean {
  return r.width > 0 && r.height > 0 && r.left + r.width > 0 && r.left < janela.largura;
}

/** Área iluminada: o elemento com folga, recortada para não sair da janela. */
export function areaDestaque(r: Retangulo, janela: Janela, folga = FOLGA_DESTAQUE): Retangulo {
  const borda = 4;
  const top = Math.max(r.top - folga, borda);
  const left = Math.max(r.left - folga, borda);
  const bottom = Math.min(r.top + r.height + folga, janela.altura - borda);
  const right = Math.min(r.left + r.width + folga, janela.largura - borda);
  return {
    top: Math.round(top),
    left: Math.round(left),
    width: Math.max(0, Math.round(right - left)),
    height: Math.max(0, Math.round(bottom - top)),
  };
}

function limitar(valor: number, minimo: number, maximo: number): number {
  return Math.round(Math.min(Math.max(valor, minimo), Math.max(minimo, maximo)));
}

/**
 * Onde abrir o balão: abaixo do destaque, senão acima, à direita ou à esquerda, no primeiro
 * lado em que ele cabe inteiro. Sem destaque, no centro; se não couber em lado nenhum (alvo
 * grande), por cima do destaque, rente à base da janela.
 */
export function posicionarBalao(
  destaque: Retangulo | null,
  balao: { largura: number; altura: number },
  janela: Janela,
): { top: number; left: number; lado: LadoBalao } {
  const m = MARGEM_JANELA;
  const maxLeft = janela.largura - balao.largura - m;
  const maxTop = janela.altura - balao.altura - m;
  if (!destaque || destaque.width === 0 || destaque.height === 0) {
    return { top: limitar((janela.altura - balao.altura) / 2, m, maxTop), left: limitar((janela.largura - balao.largura) / 2, m, maxLeft), lado: "centro" };
  }
  const d = DISTANCIA_BALAO;
  const base = destaque.top + destaque.height;
  const direita = destaque.left + destaque.width;
  const centroX = destaque.left + destaque.width / 2 - balao.largura / 2;
  const centroY = destaque.top + destaque.height / 2 - balao.altura / 2;

  if (janela.altura - base - d - m >= balao.altura) return { top: Math.round(base + d), left: limitar(centroX, m, maxLeft), lado: "abaixo" };
  if (destaque.top - d - m >= balao.altura) return { top: Math.round(destaque.top - d - balao.altura), left: limitar(centroX, m, maxLeft), lado: "acima" };
  if (janela.largura - direita - d - m >= balao.largura) return { top: limitar(centroY, m, maxTop), left: Math.round(direita + d), lado: "direita" };
  if (destaque.left - d - m >= balao.largura) return { top: limitar(centroY, m, maxTop), left: Math.round(destaque.left - d - balao.largura), lado: "esquerda" };
  return { top: limitar(maxTop, m, maxTop), left: limitar((janela.largura - balao.largura) / 2, m, maxLeft), lado: "sobreposto" };
}
