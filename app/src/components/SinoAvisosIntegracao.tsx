import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Bell, Check, CheckCheck, ExternalLink, RefreshCw, X } from "lucide-react";
import { useAvisosIntegracao } from "../hooks/useAvisosIntegracao";
import { previaAviso, tituloAviso } from "../utils/avisosIntegracao";
import type { AvisoIntegracao } from "../services/integracoes";
import "./SinoAvisosIntegracao.css";

const FUSO = "America/Sao_Paulo";
const diaSP = (ms: number) => new Date(ms).toLocaleDateString("pt-BR", { timeZone: FUSO });

function quando(ms: number): string {
  const hora = new Date(ms).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
  const agora = Date.now();
  if (diaSP(ms) === diaSP(agora)) return `hoje, ${hora}`;
  if (diaSP(ms) === diaSP(agora - 86_400_000)) return `ontem, ${hora}`;
  const data = new Date(ms).toLocaleDateString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" });
  return `${data}, ${hora}`;
}

/**
 * Sino no menu lateral com as últimas atualizações que sistemas integrados registraram em
 * ocorrências, para quem perdeu o pop-up. O contador mostra as que chegaram desde a última
 * vez que a lista foi aberta.
 */
export function SinoAvisosIntegracao({ onNavegar }: { onNavegar?: () => void }) {
  const {
    recentes, estado, naoLidos, lidoAte, todasAsOcorrencias, podeAbrir, ativo,
    marcarComoLidos, marcarCiente, recarregar, abrirOcorrencia,
  } = useAvisosIntegracao();
  const [aberto, setAberto] = useState(false);
  /** Marca de "lido" de quando a lista foi aberta: o que é novo continua destacado enquanto ela estiver aberta. */
  const [lidoAoAbrir, setLidoAoAbrir] = useState<number | null>(null);
  const [posicao, setPosicao] = useState<{ left: number; bottom: number } | null>(null);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const painelRef = useRef<HTMLDivElement>(null);
  const idPainel = useId();
  const idTitulo = useId();

  const posicionar = useCallback(() => {
    const r = botaoRef.current?.getBoundingClientRect();
    if (r) setPosicao({ left: Math.round(r.right + 12), bottom: Math.max(12, Math.round(window.innerHeight - r.bottom)) });
  }, []);

  const fechar = useCallback((devolverFoco: boolean) => {
    setAberto(false);
    marcarComoLidos();
    if (devolverFoco) botaoRef.current?.focus();
  }, [marcarComoLidos]);

  const alternar = () => {
    if (aberto) { fechar(false); return; }
    setLidoAoAbrir(lidoAte);
    posicionar();
    setAberto(true);
    marcarComoLidos();
  };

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
    window.addEventListener("keydown", aoTeclar);
    document.addEventListener("mousedown", aoClicarFora);
    window.addEventListener("resize", posicionar);
    return () => {
      window.removeEventListener("keydown", aoTeclar);
      document.removeEventListener("mousedown", aoClicarFora);
      window.removeEventListener("resize", posicionar);
    };
  }, [aberto, fechar, posicionar]);

  if (!ativo) return null;

  const abrir = (aviso: AvisoIntegracao) => {
    setAberto(false);
    marcarComoLidos();
    onNavegar?.();
    abrirOcorrencia(aviso);
  };

  /** O botão clicado some com o item: o foco volta para a lista, sem se perder na página. */
  const ciente = (ids: number[]) => {
    marcarCiente(ids);
    painelRef.current?.focus();
  };

  const contador = naoLidos > 9 ? "9+" : String(naoLidos);
  const rotulo = naoLidos ? `Notificações de ocorrências: ${naoLidos} ${naoLidos === 1 ? "nova" : "novas"}` : "Notificações de ocorrências";

  return (
    <>
      <button
        ref={botaoRef}
        type="button"
        className={`sino-avisos-botao${aberto ? " is-aberto" : ""}`}
        onClick={alternar}
        aria-label={rotulo}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-controls={aberto ? idPainel : undefined}
        title={rotulo}
        data-tour="sino-avisos"
      >
        <i className="sino-avisos-icone" aria-hidden="true">
          <Bell size={16} />
          {naoLidos > 0 && <b className="sino-avisos-contador">{contador}</b>}
        </i>
        <span>Notificações</span>
      </button>

      {aberto && createPortal(
        <div
          id={idPainel}
          ref={painelRef}
          className="sino-avisos-painel"
          role="dialog"
          aria-labelledby={idTitulo}
          tabIndex={-1}
          style={posicao ? ({ "--sino-left": `${posicao.left}px`, "--sino-bottom": `${posicao.bottom}px` } as CSSProperties) : undefined}
        >
          <div className="sino-avisos-cabecalho">
            <div>
              <h2 id={idTitulo}>Atualizações de ocorrências</h2>
              <p>
                {todasAsOcorrencias
                  ? "Todas as ocorrências atualizadas por sistemas integrados."
                  : "Só as ocorrências sob sua responsabilidade."}
              </p>
            </div>
            <div className="sino-avisos-cabecalho-acoes">
              {recentes.length > 1 && (
                <button
                  type="button"
                  className="sino-avisos-ciente-todas"
                  onClick={() => ciente(recentes.map((a) => a.id))}
                  title="Tirar todas as atualizações desta lista"
                >
                  <CheckCheck size={14} aria-hidden="true" /> Ciente de todas
                </button>
              )}
              <button type="button" className="sino-avisos-fechar" onClick={() => fechar(true)} aria-label="Fechar notificações">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="sino-avisos-corpo">
            {estado === "carregando" && recentes.length === 0 && <p className="sino-avisos-estado">Carregando atualizações…</p>}
            {estado === "erro" && recentes.length === 0 && (
              <div className="sino-avisos-estado">
                <p>Não foi possível carregar as atualizações.</p>
                <button type="button" className="sino-avisos-tentar" onClick={recarregar}>
                  <RefreshCw size={14} aria-hidden="true" /> Tentar novamente
                </button>
              </div>
            )}
            {estado === "pronto" && recentes.length === 0 && (
              <p className="sino-avisos-estado">
                Tudo em dia: nenhuma atualização pendente.
                {todasAsOcorrencias
                  ? " As novas atualizações dos sistemas integrados aparecem aqui."
                  : " As novas atualizações que o sistema do CS registrar nas suas ocorrências aparecem aqui."}
              </p>
            )}
            {recentes.length > 0 && (
              <ul className="sino-avisos-lista">
                {recentes.map((aviso) => {
                  const novo = lidoAoAbrir !== null && aviso.id > lidoAoAbrir;
                  return (
                    <li key={aviso.id} className={`sino-aviso${novo ? " is-novo" : ""}`}>
                      <p className="sino-aviso-titulo">
                        {novo && <span className="sino-aviso-novo">Nova</span>}
                        {tituloAviso(aviso)}
                      </p>
                      {aviso.empresa && (
                        <p className="sino-aviso-empresa">{aviso.empresa}{aviso.idCentral ? ` · IdCentral ${aviso.idCentral}` : ""}</p>
                      )}
                      <p className="sino-aviso-texto">{previaAviso(aviso.descricao, 180)}</p>
                      <div className="sino-aviso-rodape">
                        <span>
                          {aviso.autor ? `Por ${aviso.autor} · ` : ""}{quando(aviso.recebidaEm)}
                          {todasAsOcorrencias && aviso.responsavel && <> · Responsável: {aviso.responsavel}</>}
                        </span>
                        <span className="sino-aviso-acoes">
                          <button
                            type="button"
                            className="sino-aviso-ciente"
                            onClick={() => ciente([aviso.id])}
                            aria-label={`Estou ciente da atualização ${aviso.numero ? `da ocorrência ${aviso.numero}` : ""}${aviso.empresa ? ` de ${aviso.empresa}` : ""}`.trim()}
                            title="Tirar da lista sem abrir a ocorrência"
                          >
                            <Check size={12} aria-hidden="true" /> Estou ciente
                          </button>
                          {podeAbrir && (
                            <button
                              type="button"
                              className="sino-aviso-abrir"
                              onClick={() => abrir(aviso)}
                              aria-label={`Abrir ${aviso.numero ? `a ocorrência ${aviso.numero}` : "a ocorrência"}${aviso.empresa ? ` de ${aviso.empresa}` : ""}`}
                            >
                              Abrir <ExternalLink size={12} aria-hidden="true" />
                            </button>
                          )}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
