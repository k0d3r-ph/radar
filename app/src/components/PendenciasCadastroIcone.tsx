import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent as EventoMouse } from "react";
import { createPortal } from "react-dom";
import { Pencil, X } from "lucide-react";
import { ROTULO_CAMPO_CADASTRO, type CampoCadastro } from "../utils/pendenciasCadastro";
import "./PendenciasCadastroIcone.css";

interface Props {
  nomeCliente: string;
  pendencias: CampoCadastro[];
  /** Abre a edição do cadastro (só para quem pode editar). */
  onCompletar?: () => void;
}

const LARGURA_PAINEL = 300;

/**
 * Ícone "!" ao lado do nome do cliente quando faltam dados no cadastro. O clique mostra o que
 * falta (sem abrir o cliente: o clique não chega à linha da tabela).
 */
export function PendenciasCadastroIcone({ nomeCliente, pendencias, onCompletar }: Props) {
  const [aberto, setAberto] = useState(false);
  const [posicao, setPosicao] = useState<{ top: number; left: number } | null>(null);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const painelRef = useRef<HTMLDivElement>(null);
  const idTitulo = useId();

  const fechar = useCallback((devolverFoco: boolean) => {
    setAberto(false);
    if (devolverFoco) botaoRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (aberto) painelRef.current?.focus();
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); fechar(true); } };
    const aoClicarFora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (!painelRef.current?.contains(alvo) && !botaoRef.current?.contains(alvo)) fechar(false);
    };
    // A tabela rola dentro da página: o painel fecharia descolado do ícone.
    const aoRolar = (e: Event) => { if (!painelRef.current?.contains(e.target as Node)) fechar(false); };
    window.addEventListener("keydown", aoTeclar, true);
    document.addEventListener("mousedown", aoClicarFora);
    window.addEventListener("scroll", aoRolar, true);
    const aoRedimensionar = () => fechar(false);
    window.addEventListener("resize", aoRedimensionar);
    return () => {
      window.removeEventListener("keydown", aoTeclar, true);
      document.removeEventListener("mousedown", aoClicarFora);
      window.removeEventListener("scroll", aoRolar, true);
      window.removeEventListener("resize", aoRedimensionar);
    };
  }, [aberto, fechar]);

  if (!pendencias.length) return null;

  const alternar = (e: EventoMouse) => {
    e.stopPropagation();
    if (aberto) { fechar(false); return; }
    const r = botaoRef.current?.getBoundingClientRect();
    if (r) {
      const left = Math.max(8, Math.min(r.left, window.innerWidth - LARGURA_PAINEL - 8));
      // Abaixo do ícone; perto do fim da tela, acima dele.
      const abaixo = r.bottom + 6;
      const top = abaixo + 260 > window.innerHeight ? Math.max(8, r.top - 6 - 260) : abaixo;
      setPosicao({ top, left });
    }
    setAberto(true);
  };

  const quantidade = pendencias.length;
  const rotulo = `Cadastro incompleto: ${quantidade === 1 ? "falta 1 informação" : `faltam ${quantidade} informações`}. Ver quais.`;

  return (
    <>
      <button
        ref={botaoRef}
        type="button"
        className={`pendencias-cadastro-icone${aberto ? " is-aberto" : ""}`}
        onClick={alternar}
        onKeyDown={(e) => e.stopPropagation()}
        aria-label={rotulo}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        title={rotulo}
      >
        !
      </button>
      {aberto && createPortal(
        <div
          ref={painelRef}
          className="pendencias-cadastro-painel"
          role="dialog"
          aria-labelledby={idTitulo}
          tabIndex={-1}
          style={posicao ? ({ top: posicao.top, left: posicao.left, width: LARGURA_PAINEL } as CSSProperties) : undefined}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="pendencias-cadastro-topo">
            <div>
              <h2 id={idTitulo}>Cadastro incompleto</h2>
              <p>{nomeCliente}</p>
            </div>
            <button type="button" className="pendencias-cadastro-fechar" onClick={() => fechar(true)} aria-label="Fechar">
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <p className="pendencias-cadastro-resumo">
            {quantidade === 1 ? "Falta preencher:" : `Faltam ${quantidade} informações:`}
          </p>
          <ul className="pendencias-cadastro-lista">
            {pendencias.map((campo) => <li key={campo}>{ROTULO_CAMPO_CADASTRO[campo]}</li>)}
          </ul>
          {onCompletar ? (
            <button
              type="button"
              className="pendencias-cadastro-completar"
              onClick={() => { setAberto(false); onCompletar(); }}
            >
              <Pencil size={13} aria-hidden="true" /> Completar cadastro
            </button>
          ) : (
            <p className="pendencias-cadastro-dica">Peça ao treinador ou ao Master para completar o cadastro.</p>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
