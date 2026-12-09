import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Compass, History, Sparkles, X } from "lucide-react";
import type { Novidade } from "./catalogo";
import { TourContext } from "./contextoTour";
import { useTheme } from "../context/ThemeContext";
import { FOLGA_DESTAQUE, alvoVisivel, areaDestaque, posicionarBalao, precisaNavegar, rotaDoPasso, seletorAlvo, type Janela, type Retangulo } from "./tour";
import "./Novidades.css";

/** Quanto esperar a tela carregar o alvo antes de avisar que ele não apareceu. */
const ESPERA_ALVO_MS = 6000;
/** Alvo que existe mas está escondido (ex.: menu fechado no celular): desiste antes. */
const ESPERA_ALVO_OCULTO_MS = 700;
/** Altura reservada para os rótulos "Antes" e "Agora" da comparação. */
const ESPACO_ROTULOS = 28;
/** Espaço mínimo de um lado da barra para o rótulo daquele lado aparecer. */
const LARGURA_ROTULO = 72;

interface EstadoTour {
  novidade: Novidade;
  passo: number;
  /** Sentido da última navegação, para pular passos opcionais na direção certa. */
  direcao: 1 | -1;
  /** Tela onde o tour começou; volta para ela ao encerrar. */
  origem: string;
}

/**
 * Tour guiado das novidades: leva o usuário à tela de cada passo, destaca o elemento da
 * mudança e bloqueia o restante da tela até o fim (é um diálogo modal).
 */
export function TourNovidadesProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoTour | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const localRef = useRef(location);
  const retornoRef = useRef<string | null>(null);

  useEffect(() => {
    localRef.current = location;
  }, [location]);

  const iniciar = useCallback((novidade: Novidade) => {
    if (!novidade.tour?.length) return;
    const { pathname, search } = localRef.current;
    retornoRef.current = novidade.id;
    setEstado({ novidade, passo: 0, direcao: 1, origem: `${pathname}${search}` });
  }, []);

  const irPara = useCallback((passo: number) => {
    setEstado((atual) => {
      if (!atual?.novidade.tour || passo < 0 || passo >= atual.novidade.tour.length) return atual;
      return { ...atual, passo, direcao: passo >= atual.passo ? 1 : -1 };
    });
  }, []);

  const estadoRef = useRef(estado);
  useEffect(() => {
    estadoRef.current = estado;
  }, [estado]);

  const encerrar = useCallback(() => {
    const atual = estadoRef.current;
    if (!atual) return;
    estadoRef.current = null;
    setEstado(null);
    if (precisaNavegar(localRef.current, atual.origem)) navigate(atual.origem);
  }, [navigate]);

  // Ao encerrar, devolve o foco ao "Ver onde mudou" que abriu o tour (a tela pode estar remontando).
  useEffect(() => {
    if (estado || !retornoRef.current) return;
    const id = retornoRef.current;
    retornoRef.current = null;
    let tentativas = 0;
    let frame = 0;
    const focar = () => {
      const botao = document.querySelector<HTMLElement>(`[data-tour-inicio="${id}"]`);
      if (botao) botao.focus({ preventScroll: false });
      else if ((tentativas += 1) < 60) frame = requestAnimationFrame(focar);
    };
    frame = requestAnimationFrame(focar);
    return () => cancelAnimationFrame(frame);
  }, [estado]);

  const valor = useMemo(() => ({ iniciar, ativo: estado !== null }), [iniciar, estado]);

  return (
    <TourContext.Provider value={valor}>
      {children}
      {estado && <DialogoTour estado={estado} onIrPara={irPara} onEncerrar={encerrar} />}
    </TourContext.Provider>
  );
}

type Situacao = "procurando" | "destacado" | "sem-alvo" | "ausente";

interface BuscaAlvo {
  /** Passo a que a busca se refere; outro passo = ainda procurando. */
  passo: number;
  situacao: Situacao;
  area: Retangulo | null;
}

function lerJanela(): Janela {
  return { largura: window.innerWidth, altura: window.innerHeight };
}

function prefereMenosMovimento(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function mesmaArea(a: Retangulo | null, b: Retangulo | null): boolean {
  if (!a || !b) return a === b;
  return a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;
}

interface PropsDialogo {
  estado: EstadoTour;
  onIrPara: (passo: number) => void;
  onEncerrar: () => void;
}

function DialogoTour({ estado, onIrPara, onEncerrar }: PropsDialogo) {
  const passos = estado.novidade.tour ?? [];
  const passo = passos[estado.passo];
  const total = passos.length;
  const ultimo = estado.passo === total - 1;
  const rota = rotaDoPasso(passos, estado.passo, estado.origem);

  const location = useLocation();
  const navigate = useNavigate();
  const localRef = useRef(location);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const balaoRef = useRef<HTMLDivElement>(null);
  const proximoRef = useRef<HTMLButtonElement>(null);
  const tituloId = useId();
  const textoId = useId();

  const [busca, setBusca] = useState<BuscaAlvo>({ passo: -1, situacao: "procurando", area: null });
  const [janela, setJanela] = useState<Janela>(lerJanela);
  const [tamanhoBalao, setTamanhoBalao] = useState<{ largura: number; altura: number } | null>(null);
  const [antesNoPasso, setAntesNoPasso] = useState<number | null>(null);
  /** Posição da barra de comparação, em % da largura (à esquerda dela, a tela antiga). */
  const [divisao, setDivisao] = useState(50);
  const [imagensComErro, setImagensComErro] = useState<string[]>([]);
  const { theme } = useTheme();

  useEffect(() => {
    localRef.current = location;
  }, [location]);

  // Abre como modal: o resto da página fica inerte (sem clique, sem foco) enquanto durar o tour.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const aoRedimensionar = () => setJanela(lerJanela());
    window.addEventListener("resize", aoRedimensionar);
    return () => {
      window.removeEventListener("resize", aoRedimensionar);
      if (dialog.open) dialog.close();
    };
  }, []);

  // Mede o balão (o conteúdo muda a cada passo e ao alternar Antes/Agora).
  useEffect(() => {
    const balao = balaoRef.current;
    if (!balao || typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(() => {
      setTamanhoBalao((atual) => {
        const largura = balao.offsetWidth;
        const altura = balao.offsetHeight;
        return atual && atual.largura === largura && atual.altura === altura ? atual : { largura, altura };
      });
    });
    observador.observe(balao);
    return () => observador.disconnect();
  }, []);

  const indice = estado.passo;
  const imagemAntes = (theme === "light" && passo?.imagemAntesClaro) || passo?.imagemAntes;
  const temImagem = !!imagemAntes && !imagensComErro.includes(imagemAntes);
  // Comparando: o destaque vai para a área que a captura cobre, sem folga, para a imagem casar com a tela.
  const comparando = antesNoPasso === indice && temImagem;
  const alvo = comparando ? (passo?.alvoAntes ?? passo?.alvo) : passo?.alvo;
  const folga = comparando ? 0 : FOLGA_DESTAQUE;
  // Um passo opcional não é pulado só porque a área de comparação sumiu.
  const opcional = !!passo?.opcional && !comparando;
  const direcao = estado.direcao;

  // Vai para a tela do passo e acompanha o alvo a cada quadro (rolagem, carregamento, layout).
  useEffect(() => {
    if (precisaNavegar(localRef.current, rota)) navigate(rota);

    let cancelado = false;
    let frame = 0;
    let elemento: Element | null = null;
    let rolou = false;
    const inicio = performance.now();
    let ocultoDesde: number | null = null;
    let ultima: BuscaAlvo | null = null;

    const publicar = (nova: BuscaAlvo) => {
      if (ultima && ultima.situacao === nova.situacao && mesmaArea(ultima.area, nova.area)) return;
      ultima = nova;
      setBusca(nova);
    };

    const quadro = () => {
      if (cancelado) return;
      const agora = performance.now();
      const j = lerJanela();
      if (!alvo) {
        publicar({ passo: indice, situacao: "sem-alvo", area: null });
        return;
      }
      if (!elemento?.isConnected) elemento = document.querySelector(seletorAlvo(alvo));
      const retangulo = elemento?.getBoundingClientRect();
      if (elemento && retangulo && alvoVisivel(retangulo, j)) {
        ocultoDesde = null;
        if (!rolou) {
          rolou = true;
          elemento.scrollIntoView({ block: "center", inline: "nearest", behavior: prefereMenosMovimento() ? "auto" : "smooth" });
        }
        publicar({ passo: indice, situacao: "destacado", area: areaDestaque(retangulo, j, folga) });
      } else {
        if (elemento) ocultoDesde ??= agora;
        const desistir = agora - inicio > ESPERA_ALVO_MS || (ocultoDesde !== null && agora - ocultoDesde > ESPERA_ALVO_OCULTO_MS);
        if (desistir) {
          const vizinho = indice + direcao;
          if (opcional && vizinho >= 0 && vizinho < total) {
            onIrPara(vizinho);
            return;
          }
          publicar({ passo: indice, situacao: "ausente", area: null });
        }
      }
      frame = requestAnimationFrame(quadro);
    };
    frame = requestAnimationFrame(quadro);
    return () => {
      cancelado = true;
      cancelAnimationFrame(frame);
    };
  }, [indice, rota, alvo, folga, opcional, direcao, total, navigate, onIrPara]);

  // A cada passo, o foco vai para o botão principal (Esc e as setas continuam valendo).
  useEffect(() => {
    proximoRef.current?.focus({ preventScroll: true });
  }, [indice]);

  if (!passo) return null;

  const situacao = busca.passo === indice ? busca.situacao : "procurando";
  const area = situacao === "destacado" ? busca.area : null;
  const verAntes = antesNoPasso === indice && !!(passo.antes || passo.imagemAntes);
  const temAntes = !!(passo.antes || passo.imagemAntes);
  // Comparando, o balão abre mais longe, para não cobrir os rótulos "Antes" e "Agora" (acima ou abaixo da área).
  const areaDoBalao = comparando && area ? { ...area, top: area.top - ESPACO_ROTULOS, height: area.height + ESPACO_ROTULOS * 2 } : area;
  const posicao = tamanhoBalao ? posicionarBalao(areaDoBalao, tamanhoBalao, janela) : null;
  // Sem alvo, o "furo" encolhe para o centro e o véu cobre tudo (e anima até o próximo alvo).
  const furo = area ?? { top: janela.altura / 2, left: janela.largura / 2, width: 0, height: 0 };

  const avancar = () => (ultimo ? onEncerrar() : onIrPara(indice + 1));
  const voltar = () => onIrPara(indice - 1);

  // Clique fora do balão não faz nada; o balão balança para mostrar onde continuar.
  const chamarAtencao = (evento: PointerEvent) => {
    const balao = balaoRef.current;
    if (!balao || balao.contains(evento.target as Node) || prefereMenosMovimento()) return;
    balao.animate?.(
      [{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-3px)" }, { transform: "translateX(0)" }],
      { duration: 320, easing: "ease-out" },
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className="tour-novidades"
      aria-labelledby={tituloId}
      aria-describedby={textoId}
      onCancel={(e) => {
        e.preventDefault();
        onEncerrar();
      }}
      onPointerDown={chamarAtencao}
      onKeyDown={(e) => {
        // Na barra de comparação, as setas movem a barra, não o passo.
        if (e.target instanceof HTMLInputElement) return;
        if (e.key === "ArrowRight") {
          e.preventDefault();
          avancar();
        } else if (e.key === "ArrowLeft" && indice > 0) {
          e.preventDefault();
          voltar();
        }
      }}
    >
      <div
        className={`tour-novidades-veu${area ? " tour-novidades-veu--destacado" : ""}`}
        style={{ top: furo.top, left: furo.left, width: furo.width, height: furo.height }}
        aria-hidden="true"
      />

      {comparando && area && imagemAntes && (
        <div
          className={`tour-novidades-comparacao${area.top < 30 ? " tour-novidades-comparacao--rotulos-abaixo" : ""}`}
          style={{ top: area.top, left: area.left, width: area.width, height: area.height }}
        >
          <div className="tour-novidades-comparacao-recorte">
            <img
              src={imagemAntes}
              alt=""
              className="tour-novidades-comparacao-imagem"
              style={{ clipPath: `inset(0 ${100 - divisao}% 0 0)` }}
              onError={() => setImagensComErro((lista) => [...lista, imagemAntes])}
            />
            <span className="tour-novidades-comparacao-divisor" style={{ left: `${divisao}%` }} aria-hidden="true">
              <span className="tour-novidades-comparacao-alca">
                <ArrowLeft size={12} />
                <ArrowRight size={12} />
              </span>
            </span>
          </div>
          {/* Os rótulos andam com a barra; o de um lado some quando não sobra nada daquele lado. */}
          <span
            className="tour-novidades-comparacao-rotulo tour-novidades-comparacao-rotulo--antes"
            style={{ left: `${divisao}%`, opacity: (area.width * divisao) / 100 >= LARGURA_ROTULO ? 1 : 0 }}
            aria-hidden="true"
          >
            ← Antes
          </span>
          <span
            className="tour-novidades-comparacao-rotulo tour-novidades-comparacao-rotulo--agora"
            style={{ left: `${divisao}%`, opacity: (area.width * (100 - divisao)) / 100 >= LARGURA_ROTULO ? 1 : 0 }}
            aria-hidden="true"
          >
            Agora →
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={divisao}
            onChange={(e) => setDivisao(Number(e.target.value))}
            className="tour-novidades-comparacao-controle"
            aria-label="Comparar antes e agora: à esquerda da barra, como era; à direita, como está"
            aria-valuetext={`${divisao}% mostrando como era antes`}
          />
        </div>
      )}

      <div
        ref={balaoRef}
        className={`tour-novidades-balao${posicao ? ` tour-novidades-balao--${posicao.lado}` : ""}`}
        style={posicao ? { top: posicao.top, left: posicao.left } : { visibility: "hidden" }}
      >
        <header className="tour-novidades-cabecalho">
          <span className="tour-novidades-selo">
            <Compass size={14} aria-hidden="true" /> {estado.novidade.area}
          </span>
          <span className="tour-novidades-progresso">
            Passo {indice + 1} de {total}
          </span>
          <button type="button" className="tour-novidades-fechar" onClick={onEncerrar} aria-label="Encerrar tour" title="Encerrar (Esc)">
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <h2 id={tituloId} className="tour-novidades-titulo">
          {passo.titulo}
        </h2>

        {temAntes && (
          <div className="tour-novidades-comparar" role="group" aria-label="Comparar com como era antes">
            <button type="button" aria-pressed={!verAntes} onClick={() => setAntesNoPasso(null)}>
              <Sparkles size={13} aria-hidden="true" /> Agora
            </button>
            <button type="button" aria-pressed={verAntes} onClick={() => setAntesNoPasso(indice)}>
              <History size={13} aria-hidden="true" /> Antes
            </button>
          </div>
        )}

        <div id={textoId} className="tour-novidades-texto" aria-live="polite">
          {verAntes ? (
            <div className="tour-novidades-antes">
              <p className="tour-novidades-antes-rotulo">Como era antes</p>
              {passo.antes && <p>{passo.antes}</p>}
              {comparando && area ? (
                <p className="tour-novidades-antes-dica">Arraste a barra sobre a tela: à esquerda dela, como era; à direita, como está hoje.</p>
              ) : (
                temImagem && imagemAntes && <img src={imagemAntes} alt={`Como era antes: ${passo.titulo}`} loading="lazy" />
              )}
            </div>
          ) : (
            <p>{passo.texto}</p>
          )}
        </div>

        {situacao === "procurando" && (
          <p className="tour-novidades-aviso" role="status">
            Abrindo a tela…
          </p>
        )}
        {situacao === "ausente" && (
          <p className="tour-novidades-aviso tour-novidades-aviso--ausente" role="status">
            Este ponto não está visível agora. Ele pode depender dos dados da tela ou do tamanho da janela; siga pelo texto acima.
          </p>
        )}

        <ol className="tour-novidades-pontos" aria-hidden="true">
          {passos.map((p, i) => (
            <li key={`${i}-${p.titulo}`} className={i === indice ? "atual" : i < indice ? "feito" : undefined} />
          ))}
        </ol>

        <footer className="tour-novidades-acoes">
          <button type="button" className="tour-novidades-encerrar" onClick={onEncerrar}>
            Encerrar
          </button>
          {indice > 0 && (
            <button type="button" className="novidades-botao-secundario" onClick={voltar}>
              <ArrowLeft size={15} aria-hidden="true" /> Voltar
            </button>
          )}
          <button ref={proximoRef} type="button" className="novidades-botao-primario" onClick={avancar}>
            {ultimo ? (
              <>
                <Check size={15} aria-hidden="true" /> Concluir
              </>
            ) : (
              <>
                Próximo <ArrowRight size={15} aria-hidden="true" />
              </>
            )}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
