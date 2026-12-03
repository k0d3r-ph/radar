import { useSyncExternalStore } from "react";

/** Velocidades do botão do áudio, na mesma ordem do WhatsApp. */
export const VELOCIDADES_AUDIO = [1, 1.5, 2] as const;

export interface EstadoTocador {
  /** Mensagem do áudio carregado no tocador; `null` sem nenhum. */
  mensagemId: string | null;
  conversaId: string | null;
  /** Nome do contato da conversa (para a barra "tocando"). */
  titulo: string;
  url: string | null;
  tocando: boolean;
  atual: number;
  duracao: number;
  velocidade: (typeof VELOCIDADES_AUDIO)[number];
}

const INICIAL: EstadoTocador = {
  mensagemId: null,
  conversaId: null,
  titulo: "",
  url: null,
  tocando: false,
  atual: 0,
  duracao: 0,
  velocidade: 1,
};

/**
 * Um só tocador para a tela Conversas (como no WhatsApp): o áudio continua tocando ao
 * trocar de conversa, porque o elemento <audio> não pertence à bolha da mensagem.
 */
let estado: EstadoTocador = INICIAL;
let elemento: HTMLAudioElement | null = null;
const ouvintes = new Set<() => void>();

function atualizar(parcial: Partial<EstadoTocador>) {
  estado = { ...estado, ...parcial };
  for (const ouvinte of ouvintes) ouvinte();
}

function obterElemento(): HTMLAudioElement {
  if (elemento) return elemento;
  const audio = new Audio();
  audio.preload = "auto";
  audio.addEventListener("play", () => atualizar({ tocando: true }));
  audio.addEventListener("pause", () => atualizar({ tocando: false }));
  audio.addEventListener("timeupdate", () => atualizar({ atual: audio.currentTime }));
  audio.addEventListener("loadedmetadata", () => {
    audio.playbackRate = estado.velocidade;
    atualizar({ duracao: audio.duration });
  });
  audio.addEventListener("durationchange", () => atualizar({ duracao: audio.duration }));
  audio.addEventListener("ended", () => {
    audio.currentTime = 0;
    atualizar({ tocando: false, atual: 0 });
  });
  elemento = audio;
  return audio;
}

export const tocadorAudio = {
  /** Toca o áudio (ou continua, se já é o carregado), a partir de `inicio` quando informado. */
  tocar(dados: { mensagemId: string; conversaId: string; titulo: string; url: string }, inicio?: number) {
    const audio = obterElemento();
    if (estado.mensagemId !== dados.mensagemId || estado.url !== dados.url) {
      audio.pause();
      audio.src = dados.url;
      atualizar({ ...dados, tocando: false, atual: inicio ?? 0, duracao: 0 });
    }
    if (inicio !== undefined) audio.currentTime = inicio;
    audio.playbackRate = estado.velocidade;
    void audio.play().catch(() => atualizar({ tocando: false }));
  },
  pausar() {
    elemento?.pause();
  },
  posicionar(segundos: number) {
    if (!elemento) return;
    elemento.currentTime = segundos;
    atualizar({ atual: segundos });
  },
  trocarVelocidade() {
    const indice = VELOCIDADES_AUDIO.indexOf(estado.velocidade);
    const velocidade = VELOCIDADES_AUDIO[(indice + 1) % VELOCIDADES_AUDIO.length];
    if (elemento) elemento.playbackRate = velocidade;
    atualizar({ velocidade });
  },
  /** Para e esquece o áudio (botão fechar da barra, ou ao sair da tela Conversas). */
  parar() {
    if (elemento) {
      elemento.pause();
      elemento.removeAttribute("src");
      elemento.load();
    }
    atualizar({ ...INICIAL, velocidade: estado.velocidade });
  },
  /** Endereço em uso: o cache de arquivos não deve liberá-lo enquanto toca. */
  urlEmUso(): string | null {
    return estado.url;
  },
};

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

export function useTocadorAudio(): EstadoTocador {
  return useSyncExternalStore(assinar, () => estado, () => INICIAL);
}

export function formatarTempo(segundos: number): string {
  const total = Number.isFinite(segundos) && segundos > 0 ? Math.floor(segundos) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
