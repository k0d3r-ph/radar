import { useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { NOVIDADES, type TipoNovidade } from "../../novidades/catalogo";
import { ListaNovidades } from "../../novidades/NovidadeCard";
import { useTourNovidades } from "../../novidades/contextoTour";
import { ROTULO_TIPO_NOVIDADE, novidadesDoPerfil } from "../../novidades/regras";

const TIPOS = Object.keys(ROTULO_TIPO_NOVIDADE) as TipoNovidade[];

/** Histórico de atualizações do Radar, filtrável por área e tipo. */
export default function Novidades() {
  const { role } = useAuth();
  const { iniciar } = useTourNovidades();
  const [area, setArea] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoNovidade | null>(null);

  const doPerfil = useMemo(() => novidadesDoPerfil(NOVIDADES, role), [role]);
  const areas = useMemo(() => [...new Set(doPerfil.map((n) => n.area))].sort((a, b) => a.localeCompare(b, "pt-BR")), [doPerfil]);
  const visiveis = doPerfil.filter((n) => (!area || n.area === area) && (!tipo || n.tipo === tipo));

  return (
    <div className="novidades-pagina">
      <header className="novidades-pagina-cabecalho">
        <h1 className="novidades-pagina-titulo">
          <Sparkles size={26} aria-hidden="true" /> Novidades
        </h1>
        <p className="novidades-pagina-subtitulo">O que mudou no Radar a cada publicação, das mais recentes para as mais antigas. Use "Ver onde mudou" para o Radar mostrar a mudança na própria tela.</p>
      </header>

      <div className="novidades-filtros" role="group" aria-label="Filtrar por área" data-tour="novidades-filtros">
        <button type="button" className="novidades-filtro" aria-pressed={area === null} onClick={() => setArea(null)}>
          Todas as áreas
        </button>
        {areas.map((a) => (
          <button key={a} type="button" className="novidades-filtro" aria-pressed={area === a} onClick={() => setArea(area === a ? null : a)}>
            {a}
          </button>
        ))}
      </div>
      <div className="novidades-filtros" role="group" aria-label="Filtrar por tipo">
        <button type="button" className="novidades-filtro" aria-pressed={tipo === null} onClick={() => setTipo(null)}>
          Todos os tipos
        </button>
        {TIPOS.map((t) => (
          <button key={t} type="button" className="novidades-filtro" aria-pressed={tipo === t} onClick={() => setTipo(tipo === t ? null : t)}>
            {ROTULO_TIPO_NOVIDADE[t]}
          </button>
        ))}
      </div>

      <p className="novidades-contagem" aria-live="polite">
        {visiveis.length === 1 ? "1 atualização" : `${visiveis.length} atualizações`}
      </p>
      {visiveis.length === 0 ? (
        <div className="novidades-vazio">
          <p>Nenhuma atualização com esses filtros.</p>
          <button
            type="button"
            className="novidades-botao-secundario"
            onClick={() => {
              setArea(null);
              setTipo(null);
            }}
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <ListaNovidades novidades={visiveis} onVerTour={iniciar} />
      )}
    </div>
  );
}
