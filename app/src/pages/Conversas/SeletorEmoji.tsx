import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ALTURA_SELETOR_EMOJI, GRUPOS_EMOJIS, LARGURA_SELETOR_EMOJI, buscarEmojis, type PosicaoSeletor } from "./emojis";

const COLUNAS = 8;

interface Props {
  posicao: PosicaoSeletor;
  /** Nome do seletor para leitores de tela ("Inserir emoji", "Reagir com outro emoji"). */
  rotulo: string;
  onEscolher: (emoji: string) => void;
  /** Fecha sem escolher (Esc, clique fora ou rolagem). O foco volta para quem abriu. */
  onFechar: () => void;
}

/**
 * Seletor de emojis próprio do chat: busca em português, grupos e navegação por setas.
 * Esc ou clique fora fecha e devolve o foco ao elemento que estava focado ao abrir.
 */
export function SeletorEmoji({ posicao, rotulo, onEscolher, onFechar }: Props) {
  const [busca, setBusca] = useState("");
  const [grupoId, setGrupoId] = useState(GRUPOS_EMOJIS[0].id);
  const painelRef = useRef<HTMLDivElement>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  const gradeRef = useRef<HTMLDivElement>(null);
  const onFecharRef = useRef(onFechar);
  const buscaId = useId();

  useEffect(() => {
    onFecharRef.current = onFechar;
  }, [onFechar]);

  useEffect(() => {
    const focoAnterior = document.activeElement as HTMLElement | null;
    buscaRef.current?.focus();
    function aoClicarFora(evento: PointerEvent) {
      const alvo = evento.target as HTMLElement;
      // O botão que abre o seletor alterna sozinho (senão fecharia aqui e reabriria no clique).
      if (painelRef.current?.contains(alvo) || alvo.closest?.("[data-abre-seletor-emoji]")) return;
      onFecharRef.current();
    }
    // Fixo na tela: rolar a conversa deixaria o seletor longe de onde foi aberto.
    function aoRolar(evento: Event) {
      if (!painelRef.current?.contains(evento.target as Node)) onFecharRef.current();
    }
    document.addEventListener("pointerdown", aoClicarFora);
    window.addEventListener("scroll", aoRolar, true);
    window.addEventListener("resize", aoRolar);
    return () => {
      document.removeEventListener("pointerdown", aoClicarFora);
      window.removeEventListener("scroll", aoRolar, true);
      window.removeEventListener("resize", aoRolar);
      if (focoAnterior?.isConnected) focoAnterior.focus();
    };
  }, []);

  const termo = busca.trim();
  const itens = useMemo(
    () => (termo ? buscarEmojis(termo) : GRUPOS_EMOJIS.find((g) => g.id === grupoId)?.emojis ?? []),
    [termo, grupoId],
  );

  function aoTeclar(evento: KeyboardEvent<HTMLDivElement>) {
    if (evento.key === "Escape") {
      evento.preventDefault();
      evento.stopPropagation();
      onFechar();
    }
  }

  function navegarGrade(evento: KeyboardEvent<HTMLDivElement>) {
    const botoes = Array.from(gradeRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const atual = botoes.indexOf(document.activeElement as HTMLButtonElement);
    if (atual < 0) return;
    const passos: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUNAS, ArrowUp: -COLUNAS };
    const passo = passos[evento.key];
    if (passo === undefined) return;
    evento.preventDefault();
    const destino = atual + passo;
    if (destino < 0 && evento.key === "ArrowUp") {
      buscaRef.current?.focus();
      return;
    }
    botoes[Math.max(0, Math.min(destino, botoes.length - 1))]?.focus();
  }

  return (
    <div
      ref={painelRef}
      className="conversas-emojis"
      role="dialog"
      aria-label={rotulo}
      style={{ left: posicao.left, top: posicao.top, width: LARGURA_SELETOR_EMOJI, height: ALTURA_SELETOR_EMOJI }}
      onKeyDown={aoTeclar}
    >
      <label htmlFor={buscaId} className="sr-only">Buscar emoji</label>
      <input
        ref={buscaRef}
        id={buscaId}
        type="search"
        className="conversas-emojis-busca"
        placeholder="Buscar emoji (ex.: obrigado, ok, festa)"
        value={busca}
        autoComplete="off"
        onChange={(e) => setBusca(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            gradeRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
          } else if (e.key === "Enter") {
            // Enter na busca escolhe o primeiro resultado.
            e.preventDefault();
            if (termo && itens[0]) onEscolher(itens[0].emoji);
          }
        }}
      />
      {!termo && (
        <div className="conversas-emojis-grupos" role="group" aria-label="Grupos de emojis">
          {GRUPOS_EMOJIS.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`conversas-emojis-grupo${g.id === grupoId ? " ativo" : ""}`}
              aria-pressed={g.id === grupoId}
              title={g.nome}
              onClick={() => setGrupoId(g.id)}
            >
              <span aria-hidden="true">{g.emojis[0].emoji}</span>
              <span className="sr-only">{g.nome}</span>
            </button>
          ))}
        </div>
      )}
      <p className="conversas-emojis-titulo" aria-live="polite">
        {termo
          ? itens.length === 0
            ? `Nenhum emoji encontrado para "${termo}".`
            : `${itens.length} encontrado(s)`
          : GRUPOS_EMOJIS.find((g) => g.id === grupoId)?.nome}
      </p>
      <div ref={gradeRef} className="conversas-emojis-grade" onKeyDown={navegarGrade}>
        {itens.map((item) => (
          <button
            key={item.emoji}
            type="button"
            className="conversas-emojis-item"
            title={item.palavras.split(" ").slice(0, 3).join(", ")}
            onClick={() => onEscolher(item.emoji)}
          >
            {item.emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
