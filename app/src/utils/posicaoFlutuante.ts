/**
 * Posição de um botão flutuante que o usuário arrasta pela tela (ex.: botão das tarefas).
 * `x` e `y` são o canto superior esquerdo do botão, em pixels da janela.
 */
export interface PosicaoFlutuante {
  x: number;
  y: number;
}

export interface Janela {
  largura: number;
  altura: number;
}

/** Distância mínima das bordas da janela. */
export const MARGEM_FLUTUANTE = 8;
/** Espaço entre o botão e o painel que ele abre. */
const ESPACO_PAINEL = 12;

/** Mantém o botão inteiro dentro da janela (também ao diminuir a janela). */
export function limitarPosicao(posicao: PosicaoFlutuante, tamanho: number, janela: Janela): PosicaoFlutuante {
  const maxX = Math.max(MARGEM_FLUTUANTE, janela.largura - tamanho - MARGEM_FLUTUANTE);
  const maxY = Math.max(MARGEM_FLUTUANTE, janela.altura - tamanho - MARGEM_FLUTUANTE);
  return {
    x: Math.round(Math.min(Math.max(posicao.x, MARGEM_FLUTUANTE), maxX)),
    y: Math.round(Math.min(Math.max(posicao.y, MARGEM_FLUTUANTE), maxY)),
  };
}

/** Lê uma posição salva; qualquer coisa fora do formato vira `null` (posição padrão). */
export function lerPosicaoSalva(valor: unknown): PosicaoFlutuante | null {
  if (!valor || typeof valor !== "object") return null;
  const { x, y } = valor as Record<string, unknown>;
  return typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

export interface Ancoragem {
  /** O painel abre acima do botão (botão na metade de baixo) ou abaixo dele. */
  vertical: "acima" | "abaixo";
  /** O painel cresce para a esquerda (botão na metade direita) ou para a direita. */
  horizontal: "esquerda" | "direita";
  /** Propriedades CSS do contêiner fixo: o botão fica onde foi solto, abra ou não o painel. */
  estilo: { top?: number; bottom?: number; left?: number; right?: number };
  /** Espaço disponível para o painel, para ele não passar da borda da janela. */
  alturaPainel: number;
  larguraPainel: number;
}

/**
 * Ancora o contêiner pelo lado do botão oposto ao do painel. Assim, o botão continua no lugar
 * quando o painel abre, e o painel cresce para onde há mais espaço.
 */
export function ancorarPosicao(posicao: PosicaoFlutuante, tamanho: number, janela: Janela): Ancoragem {
  const vertical = posicao.y + tamanho / 2 >= janela.altura / 2 ? "acima" : "abaixo";
  const horizontal = posicao.x + tamanho / 2 >= janela.largura / 2 ? "esquerda" : "direita";
  const estilo: Ancoragem["estilo"] = {};
  if (vertical === "acima") estilo.bottom = janela.altura - (posicao.y + tamanho);
  else estilo.top = posicao.y;
  if (horizontal === "esquerda") estilo.right = janela.largura - (posicao.x + tamanho);
  else estilo.left = posicao.x;
  const alturaPainel = vertical === "acima"
    ? posicao.y - ESPACO_PAINEL - MARGEM_FLUTUANTE
    : janela.altura - (posicao.y + tamanho) - ESPACO_PAINEL - MARGEM_FLUTUANTE;
  const larguraPainel = horizontal === "esquerda"
    ? posicao.x + tamanho - MARGEM_FLUTUANTE
    : janela.largura - posicao.x - MARGEM_FLUTUANTE;
  return { vertical, horizontal, estilo, alturaPainel: Math.max(160, alturaPainel), larguraPainel: Math.max(240, larguraPainel) };
}
