import { useEffect, useId, useMemo, useRef, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Sparkles, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { NOVIDADES } from "./catalogo";
import { ListaNovidades } from "./NovidadeCard";
import { useTourNovidades } from "./contextoTour";
import { idMaisRecente, novidadesDoPerfil, novidadesNaoVistas } from "./regras";

/**
 * Aviso ao entrar com o que mudou desde o último acesso (só o que o perfil enxerga).
 * Fechar de qualquer jeito (Entendi, Ver todas, Ver onde mudou, X ou Esc) marca tudo como visto.
 */
export function NovidadesPopup() {
  const { role, novidadesVistasAte, marcarNovidadesVistas } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const tour = useTourNovidades();
  // Calculado uma vez por marca: a lista não muda enquanto o aviso está aberto.
  const pendentes = useMemo(
    () => (novidadesVistasAte === undefined || !role ? [] : novidadesNaoVistas(novidadesDoPerfil(NOVIDADES, role), novidadesVistasAte, new Date())),
    [novidadesVistasAte, role],
  );
  const naTelaDeNovidades = location.pathname === "/novidades";
  const ultima = idMaisRecente(NOVIDADES);
  // Quem já está na tela de Novidades viu tudo; quem não tem nada novo para o perfil só avança a marca.
  const avancarSemAviso = novidadesVistasAte !== undefined && !!ultima && (novidadesVistasAte ?? "") < ultima
    && (naTelaDeNovidades || pendentes.length === 0);

  useEffect(() => {
    if (avancarSemAviso && ultima) void marcarNovidadesVistas(ultima);
  }, [avancarSemAviso, ultima, marcarNovidadesVistas]);

  // Durante o tour o aviso espera: ele é modal e disputaria a tela com o destaque.
  if (pendentes.length === 0 || naTelaDeNovidades || !ultima || tour.ativo) return null;
  return (
    <DialogoNovidades
      total={pendentes.length}
      conteudo={
        <ListaNovidades
          novidades={pendentes}
          onVerTour={(novidade) => {
            void marcarNovidadesVistas(ultima);
            tour.iniciar(novidade);
          }}
        />
      }
      onEntendi={() => void marcarNovidadesVistas(ultima)}
      onVerTodas={() => {
        void marcarNovidadesVistas(ultima);
        navigate("/novidades");
      }}
    />
  );
}

interface PropsDialogo {
  total: number;
  conteudo: ReactNode;
  onEntendi: () => void;
  onVerTodas: () => void;
}

function DialogoNovidades({ total, conteudo, onEntendi, onVerTodas }: PropsDialogo) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const entendiRef = useRef<HTMLButtonElement>(null);
  const tituloId = useId();
  const descricaoId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focoAnterior = document.activeElement;
    if (!dialog.open) dialog.showModal();
    entendiRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      if (focoAnterior instanceof HTMLElement && focoAnterior.isConnected) focoAnterior.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="novidades-popup"
      aria-labelledby={tituloId}
      aria-describedby={descricaoId}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onEntendi();
      }}
    >
      <header className="novidades-popup-cabecalho">
        <span className="novidades-popup-icone" aria-hidden="true">
          <Sparkles size={24} />
        </span>
        <button type="button" className="novidades-popup-fechar" onClick={onEntendi} aria-label="Fechar novidades" title="Fechar (Esc)">
          <X size={18} aria-hidden="true" />
        </button>
        <h2 id={tituloId} className="novidades-popup-titulo">Novidades no Radar</h2>
        <p id={descricaoId} className="novidades-popup-subtitulo">
          {total === 1 ? "1 mudança desde o seu último acesso." : `${total} mudanças desde o seu último acesso.`}
        </p>
      </header>
      <div className="novidades-popup-corpo">{conteudo}</div>
      <footer className="novidades-popup-acoes">
        <button type="button" className="novidades-botao-secundario" onClick={onVerTodas}>
          Ver todas
        </button>
        <button ref={entendiRef} type="button" className="novidades-botao-primario" onClick={onEntendi}>
          Entendi
        </button>
      </footer>
    </dialog>
  );
}
