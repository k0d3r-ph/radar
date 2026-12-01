import { useEffect, useRef } from "react";
import { Download, X } from "lucide-react";

interface Props {
  url: string;
  descricao: string;
  /** Data e hora da mensagem, para situar a imagem. */
  legenda: string;
  onBaixar: () => void;
  onFechar: () => void;
}

/** Imagem ampliada sobre a conversa. Fecha com Esc, no X ou clicando fora da imagem. */
export function VisualizadorImagem({ url, descricao, legenda, onBaixar, onFechar }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fecharRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focoAnterior = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    fecharRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      focoAnterior?.focus?.();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="conversas-visualizador"
      aria-label={descricao}
      onCancel={(e) => {
        e.preventDefault();
        onFechar();
      }}
      onClick={(e) => {
        // Clique no fundo (fora da imagem e da barra) fecha.
        if (e.target === e.currentTarget) onFechar();
      }}
    >
      <div className="conversas-visualizador-barra">
        <span className="conversas-visualizador-legenda">{legenda}</span>
        <button type="button" className="conversas-visualizador-botao" onClick={onBaixar}>
          <Download size={16} aria-hidden="true" /> Baixar
        </button>
        <button
          ref={fecharRef}
          type="button"
          className="conversas-visualizador-botao"
          onClick={onFechar}
          aria-label="Fechar imagem ampliada"
          title="Fechar (Esc)"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <img src={url} alt={descricao} className="conversas-visualizador-imagem" />
    </dialog>
  );
}
