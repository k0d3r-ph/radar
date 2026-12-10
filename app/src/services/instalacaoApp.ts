import { useSyncExternalStore } from "react";
import { appInstalado } from "./push";

/**
 * Instalação do Radar como app (PWA). Chrome, Edge e Android avisam uma vez, ao carregar,
 * que o app pode ser instalado (`beforeinstallprompt`): o aviso fica guardado aqui para o
 * botão "Instalar o Radar" usar depois. Safari (iPhone e Mac) não tem esse aviso: a tela
 * mostra o passo a passo do menu Compartilhar.
 */

interface EventoInstalacao extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let pedido: EventoInstalacao | null = null;
let instalado = typeof window !== "undefined" && appInstalado();
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((ouvinte) => ouvinte());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (evento) => {
    // Sem o mini-banner do navegador: a instalação parte do botão do Radar.
    evento.preventDefault();
    pedido = evento as EventoInstalacao;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    pedido = null;
    instalado = true;
    avisar();
  });
}

export interface EstadoInstalacao {
  instalado: boolean;
  /** O navegador oferece instalação com um clique. */
  podeInstalar: boolean;
}

let estado: EstadoInstalacao = { instalado, podeInstalar: !!pedido };
function lerEstado(): EstadoInstalacao {
  if (estado.instalado !== instalado || estado.podeInstalar !== !!pedido) {
    estado = { instalado, podeInstalar: !!pedido };
  }
  return estado;
}

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

export function useInstalacaoApp(): EstadoInstalacao {
  return useSyncExternalStore(assinar, lerEstado, lerEstado);
}

/** Abre a janela de instalação do navegador. Retorna se a pessoa aceitou. */
export async function instalarApp(): Promise<boolean> {
  if (!pedido) return false;
  const atual = pedido;
  await atual.prompt();
  const { outcome } = await atual.userChoice;
  // O mesmo aviso não pode ser usado duas vezes.
  pedido = null;
  avisar();
  return outcome === "accepted";
}
