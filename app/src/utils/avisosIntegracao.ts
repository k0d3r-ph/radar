import type { AvisoIntegracao } from "../services/integracoes";

const TAMANHO_PREVIA = 220;

/** Texto da atualização em uma linha, cortado para caber no pop-up ou na lista do sino. */
export const previaAviso = (texto: string, tamanho = TAMANHO_PREVIA) => {
  const limpo = texto.replace(/\s+/g, " ").trim();
  return limpo.length > tamanho ? `${limpo.slice(0, tamanho - 1)}…` : limpo;
};

export const tituloAviso = (aviso: AvisoIntegracao) =>
  `${aviso.sistema ?? "Sistema integrado"} atualizou ${aviso.numero ? `a ocorrência ${aviso.numero}` : "uma ocorrência"}`;
