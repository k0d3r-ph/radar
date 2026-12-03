import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, Copy, Forward, ListChecks, Pencil, Plus, Reply, Trash2 } from "lucide-react";
import type { MensagemChat } from "../../services/conversasWhatsApp";
import { acoesPermitidas } from "./formatacaoChat";
import { REACOES_RAPIDAS } from "./emojis";

/**
 * `reagir`: abrir o seletor com todos os emojis para reagir. `selecionar`: entrar no modo de
 * seleção (encaminhar várias ou resumir o atendimento com a IA), já com esta mensagem marcada.
 */
export type AcaoMensagem = "responder" | "encaminhar" | "selecionar" | "copiar" | "editar" | "apagar" | "reagir";

interface Props {
  mensagem: MensagemChat;
  /** Usuário logado: só ele edita e apaga as mensagens que enviou. */
  uid: string | null;
  /** Responder, editar e apagar precisam do WhatsApp conectado. */
  conectado: boolean;
  onAcao: (acao: AcaoMensagem, mensagem: MensagemChat) => void;
  /** Reação pelo número; emoji vazio tira a reação atual. */
  onReagir: (mensagem: MensagemChat, emoji: string) => void;
}

const OPCOES: { acao: Exclude<AcaoMensagem, "reagir">; rotulo: string; Icone: typeof Reply; precisaConexao: boolean; perigo?: boolean }[] = [
  { acao: "responder", rotulo: "Responder", Icone: Reply, precisaConexao: true },
  { acao: "encaminhar", rotulo: "Encaminhar", Icone: Forward, precisaConexao: true },
  { acao: "selecionar", rotulo: "Selecionar mensagens", Icone: ListChecks, precisaConexao: false },
  { acao: "copiar", rotulo: "Copiar texto", Icone: Copy, precisaConexao: false },
  { acao: "editar", rotulo: "Editar", Icone: Pencil, precisaConexao: true },
  { acao: "apagar", rotulo: "Apagar para todos", Icone: Trash2, precisaConexao: true, perigo: true },
];

/** Largura e altura máximas do menu, para não abrir para fora da tela no clique direito. */
const LARGURA_MENU = 236;
const ALTURA_MENU = 280;

const ITENS_MENU = "[role='menuitem'], [role='menuitemcheckbox']";

/**
 * Botão com o menu de ações da mensagem (como a setinha do WhatsApp Web). Abre por clique,
 * por teclado ou com o botão direito sobre a bolha (na posição do cursor); setas navegam,
 * Esc fecha e devolve o foco ao botão. Com texto selecionado ou sobre um link, o botão
 * direito mantém o menu do navegador, para copiar o trecho ou o endereço.
 */
export function AcoesMensagem({ mensagem, uid, conectado, onAcao, onReagir }: Props) {
  const [aberto, setAberto] = useState(false);
  const [paraCima, setParaCima] = useState(false);
  /** Aberto pelo botão direito: o menu fica na posição do cursor. */
  const [noCursor, setNoCursor] = useState<{ x: number; y: number } | null>(null);
  // Os prazos de editar e apagar são conferidos no momento em que o menu abre.
  const [agora, setAgora] = useState(0);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const permitidas = acoesPermitidas(mensagem, uid, agora);
  const opcoes = OPCOES.filter((o) => permitidas[o.acao] && (!o.precisaConexao || conectado));
  // Reação é do número (uma por mensagem): qualquer pessoa da equipe troca ou tira.
  const podeReagir = conectado && !mensagem.apagadaEm;
  const reacaoDoNumero = mensagem.reacoes?.find((r) => r.deMim)?.emoji ?? "";

  useEffect(() => {
    if (!aberto) return;
    menuRef.current?.querySelector<HTMLButtonElement>(ITENS_MENU)?.focus();
    function aoClicarFora(evento: PointerEvent) {
      const alvo = evento.target as Node;
      if (!menuRef.current?.contains(alvo) && !botaoRef.current?.contains(alvo)) setAberto(false);
    }
    // O menu do clique direito fica fixo na tela: rolar a conversa o fecharia fora do lugar.
    function aoRolar(evento: Event) {
      if (!menuRef.current?.contains(evento.target as Node)) setAberto(false);
    }
    document.addEventListener("pointerdown", aoClicarFora);
    window.addEventListener("scroll", aoRolar, true);
    window.addEventListener("resize", aoRolar);
    return () => {
      document.removeEventListener("pointerdown", aoClicarFora);
      window.removeEventListener("scroll", aoRolar, true);
      window.removeEventListener("resize", aoRolar);
    };
  }, [aberto]);

  // Botão direito sobre a bolha abre o mesmo menu, na posição do cursor.
  useEffect(() => {
    const bolha = botaoRef.current?.closest<HTMLElement>(".conversas-mensagem");
    if (!bolha) return;
    function aoClicarComDireito(evento: MouseEvent) {
      const alvo = evento.target as HTMLElement | null;
      const selecao = window.getSelection();
      const temSelecao = !!selecao && !selecao.isCollapsed && !!bolha?.contains(selecao.anchorNode);
      if (temSelecao || alvo?.closest("a, audio, video")) return;
      evento.preventDefault();
      setParaCima(false);
      setNoCursor({
        x: Math.max(8, Math.min(evento.clientX, window.innerWidth - LARGURA_MENU - 8)),
        y: Math.max(8, Math.min(evento.clientY, window.innerHeight - ALTURA_MENU - 8)),
      });
      setAgora(performance.timeOrigin + evento.timeStamp);
      setAberto(true);
    }
    bolha.addEventListener("contextmenu", aoClicarComDireito);
    return () => bolha.removeEventListener("contextmenu", aoClicarComDireito);
  }, []);

  /** `instante`: horário do clique ou da tecla, para conferir os prazos de editar e apagar. */
  function abrir(instante: number) {
    const rect = botaoRef.current?.getBoundingClientRect();
    // Perto do fim da tela, o menu abre para cima para não ficar cortado.
    setParaCima(!!rect && window.innerHeight - rect.bottom < ALTURA_MENU + 10);
    setNoCursor(null);
    setAgora(instante);
    setAberto(true);
  }

  function fechar(devolverFoco: boolean) {
    setAberto(false);
    if (devolverFoco) botaoRef.current?.focus();
  }

  function escolher(acao: AcaoMensagem) {
    // Copiar e o seletor de emojis devolvem o foco à mensagem; os demais o levam ao campo ou ao modal.
    fechar(acao === "copiar" || acao === "reagir" || acao === "selecionar");
    onAcao(acao, mensagem);
  }

  function reagir(emoji: string) {
    fechar(true);
    onReagir(mensagem, emoji === reacaoDoNumero ? "" : emoji);
  }

  function navegar(evento: KeyboardEvent<HTMLDivElement>) {
    const itens = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>(ITENS_MENU) ?? []);
    const atual = itens.indexOf(document.activeElement as HTMLButtonElement);
    if (evento.key === "Escape") {
      evento.preventDefault();
      evento.stopPropagation();
      fechar(true);
    } else if (["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(evento.key)) {
      evento.preventDefault();
      const passo = evento.key === "ArrowDown" || evento.key === "ArrowRight" ? 1 : -1;
      itens[(atual + passo + itens.length) % itens.length]?.focus();
    } else if (evento.key === "Home" || evento.key === "End") {
      evento.preventDefault();
      itens[evento.key === "Home" ? 0 : itens.length - 1]?.focus();
    } else if (evento.key === "Tab") {
      fechar(false);
    }
  }

  return (
    <div className={`conversas-acoes${aberto ? " aberto" : ""}`}>
      <button
        ref={botaoRef}
        type="button"
        className="conversas-acoes-botao"
        aria-label="Ações da mensagem"
        title="Ações da mensagem"
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={aberto ? menuId : undefined}
        onClick={(e) => (aberto ? fechar(false) : abrir(performance.timeOrigin + e.timeStamp))}
        onKeyDown={(e) => {
          if ((e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") && !aberto) {
            e.preventDefault();
            abrir(performance.timeOrigin + e.timeStamp);
          }
        }}
      >
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {aberto && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Ações da mensagem"
          className={`conversas-acoes-menu${paraCima ? " para-cima" : ""}${noCursor ? " no-cursor" : ""}`}
          style={noCursor ? { left: noCursor.x, top: noCursor.y } : undefined}
          onKeyDown={navegar}
        >
          {podeReagir && (
            <div className="conversas-acoes-reacoes" role="group" aria-label="Reagir">
              {REACOES_RAPIDAS.map((emoji) => {
                const atual = emoji === reacaoDoNumero;
                return (
                  <button
                    key={emoji}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={atual}
                    tabIndex={-1}
                    className={`conversas-acoes-reacao${atual ? " atual" : ""}`}
                    aria-label={atual ? `Tirar a reação ${emoji}` : `Reagir com ${emoji}`}
                    title={atual ? "Tirar a reação" : `Reagir com ${emoji}`}
                    onClick={() => reagir(emoji)}
                  >
                    {emoji}
                  </button>
                );
              })}
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="conversas-acoes-reacao conversas-acoes-reacao-mais"
                aria-label="Reagir com outro emoji"
                title="Outros emojis"
                onClick={() => escolher("reagir")}
              >
                <Plus size={16} aria-hidden="true" />
              </button>
            </div>
          )}
          {opcoes.length === 0 ? (
            <p className="conversas-acoes-vazio">Reconecte o WhatsApp para responder ou encaminhar.</p>
          ) : (
            opcoes.map(({ acao, rotulo, Icone, perigo }) => (
              <button
                key={acao}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={`conversas-acoes-item${perigo ? " perigo" : ""}`}
                onClick={() => escolher(acao)}
              >
                <Icone size={15} aria-hidden="true" /> {rotulo}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
