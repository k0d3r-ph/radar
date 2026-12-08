import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import {
  ancorarPosicao,
  lerPosicaoSalva,
  limitarPosicao,
  type Ancoragem,
  type Janela,
  type PosicaoFlutuante,
} from "../utils/posicaoFlutuante";

/** Movimento mínimo (px) para o gesto contar como arraste, e não como clique. */
const LIMIAR_ARRASTE = 5;
/** Passo do Alt + setas. */
const PASSO_TECLADO = 24;

function janelaAtual(): Janela {
  return { largura: window.innerWidth, altura: window.innerHeight };
}

function carregar(chave: string | null): PosicaoFlutuante | null {
  if (!chave) return null;
  try {
    const salvo = localStorage.getItem(chave);
    return salvo ? lerPosicaoSalva(JSON.parse(salvo)) : null;
  } catch {
    return null;
  }
}

function salvar(chave: string | null, posicao: PosicaoFlutuante | null) {
  if (!chave) return;
  try {
    if (posicao) localStorage.setItem(chave, JSON.stringify(posicao));
    else localStorage.removeItem(chave);
  } catch {
    // localStorage indisponível: a posição vale só nesta sessão.
  }
}

/**
 * Botão flutuante que o usuário arrasta para onde quiser (mouse, toque ou Alt + setas).
 * A posição fica no navegador, por `chave` (use uma por usuário); `null` = posição padrão do CSS.
 * Um gesto que virou arraste não conta como clique: chame `ignorarClique()` no onClick.
 */
export function usePosicaoArrastavel(chave: string | null, tamanho: number) {
  const [janela, setJanela] = useState(janelaAtual);
  const [salva, setSalva] = useState<{ chave: string | null; posicao: PosicaoFlutuante | null }>(() => ({
    chave,
    posicao: carregar(chave),
  }));
  const [arrastando, setArrastando] = useState(false);
  const inicioRef = useRef<{ id: number; px: number; py: number; x: number; y: number; moveu: boolean } | null>(null);
  const cliqueIgnoradoRef = useRef(false);

  // Troca de usuário: carrega a posição dele.
  if (salva.chave !== chave) setSalva({ chave, posicao: carregar(chave) });
  const posicao = salva.chave === chave && salva.posicao ? limitarPosicao(salva.posicao, tamanho, janela) : null;

  useEffect(() => {
    const aoRedimensionar = () => setJanela(janelaAtual());
    window.addEventListener("resize", aoRedimensionar);
    return () => window.removeEventListener("resize", aoRedimensionar);
  }, []);

  const definir = useCallback((nova: PosicaoFlutuante | null, persistir: boolean) => {
    const limitada = nova ? limitarPosicao(nova, tamanho, janelaAtual()) : null;
    setSalva({ chave, posicao: limitada });
    if (persistir) salvar(chave, limitada);
  }, [chave, tamanho]);

  function onPointerDown(e: PointerEvent<HTMLElement>) {
    if (e.button !== 0) return;
    const caixa = e.currentTarget.getBoundingClientRect();
    inicioRef.current = { id: e.pointerId, px: e.clientX, py: e.clientY, x: caixa.left, y: caixa.top, moveu: false };
  }

  function onPointerMove(e: PointerEvent<HTMLElement>) {
    const inicio = inicioRef.current;
    if (!inicio || inicio.id !== e.pointerId) return;
    const dx = e.clientX - inicio.px;
    const dy = e.clientY - inicio.py;
    if (!inicio.moveu) {
      if (Math.hypot(dx, dy) < LIMIAR_ARRASTE) return;
      inicio.moveu = true;
      setArrastando(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    definir({ x: inicio.x + dx, y: inicio.y + dy }, false);
  }

  function terminar(e: PointerEvent<HTMLElement>) {
    const inicio = inicioRef.current;
    if (!inicio || inicio.id !== e.pointerId) return;
    inicioRef.current = null;
    if (!inicio.moveu) return;
    cliqueIgnoradoRef.current = true;
    setArrastando(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    definir({ x: inicio.x + (e.clientX - inicio.px), y: inicio.y + (e.clientY - inicio.py) }, true);
  }

  /** Alt + setas move o botão; Alt + Home volta à posição padrão. */
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (!e.altKey) return;
    if (e.key === "Home") {
      e.preventDefault();
      definir(null, true);
      return;
    }
    const passo = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!passo) return;
    e.preventDefault();
    const caixa = e.currentTarget.getBoundingClientRect();
    definir({ x: caixa.left + passo[0] * PASSO_TECLADO, y: caixa.top + passo[1] * PASSO_TECLADO }, true);
  }

  /** `true` no clique que encerra um arraste (e o consome). */
  function ignorarClique(): boolean {
    const ignorar = cliqueIgnoradoRef.current;
    cliqueIgnoradoRef.current = false;
    return ignorar;
  }

  const ancoragem: Ancoragem | null = posicao ? ancorarPosicao(posicao, tamanho, janela) : null;

  return {
    /** `null` quando está na posição padrão. */
    ancoragem,
    arrastando,
    personalizada: !!posicao,
    restaurar: () => definir(null, true),
    ignorarClique,
    propsArraste: { onPointerDown, onPointerMove, onPointerUp: terminar, onPointerCancel: terminar, onKeyDown },
  };
}
