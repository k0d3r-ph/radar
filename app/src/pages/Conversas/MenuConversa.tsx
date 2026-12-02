import { useEffect, useRef } from "react";
import { Pencil, Trash2 } from "lucide-react";

interface Props {
  /** Posição na tela (do cursor, ou do item quando aberto pela tecla de menu). */
  posicao: { x: number; y: number };
  /** Nome da conversa, para o leitor de tela. */
  titulo: string;
  onExcluir: () => void;
  /** Só em conversas sem vínculo: dar nome ao contato. */
  onRenomear?: () => void;
  onFechar: () => void;
}

/**
 * Menu do botão direito sobre uma conversa da lista. Esc, clique fora ou rolagem fecham;
 * o foco volta para a conversa.
 */
export function MenuConversa({ posicao, titulo, onExcluir, onRenomear, onFechar }: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  const onFecharRef = useRef(onFechar);

  useEffect(() => {
    onFecharRef.current = onFechar;
  }, [onFechar]);

  useEffect(() => {
    const focoAnterior = document.activeElement as HTMLElement | null;
    menuRef.current?.querySelector<HTMLButtonElement>("[role='menuitem']")?.focus();
    function fecharSeFora(evento: Event) {
      if (!menuRef.current?.contains(evento.target as Node)) onFecharRef.current();
    }
    function fecharAoRedimensionar() {
      onFecharRef.current();
    }
    document.addEventListener("pointerdown", fecharSeFora);
    window.addEventListener("scroll", fecharSeFora, true);
    window.addEventListener("resize", fecharAoRedimensionar);
    return () => {
      document.removeEventListener("pointerdown", fecharSeFora);
      window.removeEventListener("scroll", fecharSeFora, true);
      window.removeEventListener("resize", fecharAoRedimensionar);
      if (focoAnterior?.isConnected) focoAnterior.focus();
    };
  }, []);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Ações da conversa com ${titulo}`}
      className="conversas-acoes-menu conversas-menu-conversa"
      style={{ left: posicao.x, top: posicao.y }}
      onKeyDown={(e) => {
        if (e.key === "Escape" || e.key === "Tab") {
          e.preventDefault();
          onFechar();
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {onRenomear && (
        <button type="button" role="menuitem" className="conversas-acoes-item" onClick={onRenomear}>
          <Pencil size={15} aria-hidden="true" /> Dar nome ao contato
        </button>
      )}
      <button type="button" role="menuitem" className="conversas-acoes-item perigo" onClick={onExcluir}>
        <Trash2 size={15} aria-hidden="true" /> Excluir conversa
      </button>
    </div>
  );
}
