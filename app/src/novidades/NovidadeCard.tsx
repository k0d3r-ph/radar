import type { Novidade } from "./catalogo";
import { ROTULO_TIPO_NOVIDADE, agruparPorDia, rotuloDataNovidade } from "./regras";
import "./Novidades.css";

export function NovidadeCard({ novidade }: { novidade: Novidade }) {
  return (
    <article className="novidade-card">
      <p className="novidade-card-rotulos">
        <span className={`novidade-tipo novidade-tipo--${novidade.tipo}`}>{ROTULO_TIPO_NOVIDADE[novidade.tipo]}</span>
        <span className="novidade-area">{novidade.area}</span>
      </p>
      <h3 className="novidade-card-titulo">{novidade.titulo}</h3>
      <p className="novidade-card-descricao">{novidade.descricao}</p>
    </article>
  );
}

/** Lista agrupada por dia ("03 DE DEZEMBRO DE 2026"), na ordem recebida. */
export function ListaNovidades({ novidades }: { novidades: Novidade[] }) {
  return (
    <div className="novidades-lista">
      {agruparPorDia(novidades).map((grupo) => (
        <section key={grupo.data} className="novidades-dia" aria-label={rotuloDataNovidade(grupo.data)}>
          <h2 className="novidades-dia-titulo">{rotuloDataNovidade(grupo.data)}</h2>
          {grupo.itens.map((n) => (
            <NovidadeCard key={n.id} novidade={n} />
          ))}
        </section>
      ))}
    </div>
  );
}
