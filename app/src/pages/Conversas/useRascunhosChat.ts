import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  atualizarRascunhos,
  chaveRascunhos,
  lerRascunhos,
  textosDosRascunhos,
  type RascunhosGuardados,
} from "./rascunhosChat";

/** Espera depois da última tecla antes de gravar no navegador. */
const ATRASO_GRAVACAO_MS = 400;

function carregar(uid: string | null): RascunhosGuardados {
  if (!uid) return {};
  try {
    const salvo = localStorage.getItem(chaveRascunhos(uid));
    return salvo ? lerRascunhos(JSON.parse(salvo), Date.now()) : {};
  } catch {
    return {};
  }
}

function gravar(uid: string, guardados: RascunhosGuardados) {
  try {
    if (Object.keys(guardados).length) localStorage.setItem(chaveRascunhos(uid), JSON.stringify(guardados));
    else localStorage.removeItem(chaveRascunhos(uid));
  } catch {
    // localStorage cheio ou indisponível: o rascunho vale só enquanto a tela estiver aberta.
  }
}

interface Estado {
  uid: string | null;
  /** Como está no campo (inclusive só espaços). */
  textos: Record<string, string>;
  /** O que vai para o navegador, com a data da última alteração. */
  guardados: RascunhosGuardados;
}

function inicial(uid: string | null): Estado {
  const guardados = carregar(uid);
  return { uid, textos: textosDosRascunhos(guardados), guardados };
}

/**
 * Rascunhos por conversa (mesma forma do `useState<Record<string, string>>` que substitui),
 * guardados no navegador do usuário. A gravação espera a digitação parar e é concluída ao sair
 * da tela ou fechar a aba, para não perder as últimas letras.
 */
export function useRascunhosChat(uid: string | null): [Record<string, string>, Dispatch<SetStateAction<Record<string, string>>>] {
  const [estado, setEstado] = useState(() => inicial(uid));
  // Troca de usuário (ou login concluído depois da primeira renderização): carrega os dele.
  if (estado.uid !== uid) setEstado(inicial(uid));

  /** Última versão a gravar; lida só em efeitos e eventos. */
  const aGravarRef = useRef<{ uid: string; guardados: RascunhosGuardados } | null>(null);
  const timerRef = useRef<number | null>(null);

  const gravarAgora = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pendente = aGravarRef.current;
    aGravarRef.current = null;
    if (pendente) gravar(pendente.uid, pendente.guardados);
  }, []);

  useEffect(() => {
    if (!estado.uid) return;
    // Mudou de usuário com gravação pendente: grava a do anterior antes.
    if (aGravarRef.current && aGravarRef.current.uid !== estado.uid) gravarAgora();
    aGravarRef.current = { uid: estado.uid, guardados: estado.guardados };
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(gravarAgora, ATRASO_GRAVACAO_MS);
  }, [estado.uid, estado.guardados, gravarAgora]);

  useEffect(() => {
    window.addEventListener("pagehide", gravarAgora);
    return () => {
      window.removeEventListener("pagehide", gravarAgora);
      gravarAgora();
    };
  }, [gravarAgora]);

  const setTextos = useCallback<Dispatch<SetStateAction<Record<string, string>>>>((acao) => {
    setEstado((atual) => {
      const textos = typeof acao === "function" ? acao(atual.textos) : acao;
      if (textos === atual.textos) return atual;
      return { ...atual, textos, guardados: atualizarRascunhos(atual.guardados, textos, Date.now()) };
    });
  }, []);

  return [estado.uid === uid ? estado.textos : {}, setTextos];
}
