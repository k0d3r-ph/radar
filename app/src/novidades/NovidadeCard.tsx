import { Compass } from "lucide-react";
import type { Novidade } from "./catalogo";
import { ROTULO_TIPO_NOVIDADE, agruparPorDia, rotuloDataNovidade } from "./regras";
import "./Novidades.css";

interface PropsCard {
  novidade: Novidade;
  /** Abre o tour guiado; o botão só aparece quando a novidade tem passos. */
  onVerTour?: (novidade: Novidade) => void;
}

export function NovidadeCard({ novidade, onVerTour }: PropsCard) {
  return (
    <article className="novidade-card">
      <p className="novidade-card-rotulos">
        <span className={`novidade-tipo novidade-tipo--${novidade.tipo}`}>{ROTULO_TIPO_NOVIDADE[novidade.tipo]}</span>
        <span className="novidade-area">{novidade.area}</span>
      </p>
      <h3 className="novidade-card-titulo">{novidade.titulo}</h3>
      <p className="novidade-card-descricao">{novidade.descricao}</p>
      {onVerTour && !!novidade.tour?.length && (
        <button
          type="button"
          className="novidade-card-tour"
          data-tour="novidades-ver-tour"
          data-tour-inicio={novidade.id}
          onClick={() => onVerTour(novidade)}
          aria-label={`Ver onde mudou: ${novidade.titulo}`}
        >
          <Compass size={15} aria-hidden="true" /> Ver onde mudou
        </button>
      )}
    </article>
  );
}

/** Lista agrupada por dia ("03 DE DEZEMBRO DE 2026"), na ordem recebida. */
export function ListaNovidades({ novidades, onVerTour }: { novidades: Novidade[]; onVerTour?: (novidade: Novidade) => void }) {
  return (
    <div className="novidades-lista">
      {agruparPorDia(novidades).map((grupo) => (
        <section key={grupo.data} className="novidades-dia" aria-label={rotuloDataNovidade(grupo.data)}>
          <h2 className="novidades-dia-titulo">{rotuloDataNovidade(grupo.data)}</h2>
          {grupo.itens.map((n) => (
            <NovidadeCard key={n.id} novidade={n} onVerTour={onVerTour} />
          ))}
        </section>
      ))}
    </div>
  );
}
