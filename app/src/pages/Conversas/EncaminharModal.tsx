import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  MAXIMO_DESTINOS_ENCAMINHAR,
  encaminharMensagemChat,
  type ConversaChat,
  type MensagemChat,
  type ResultadoEncaminhamento,
} from "../../services/conversasWhatsApp";
import { AvatarContato } from "./AvatarContato";
import { normalizarBusca, resumoCitacao, subtituloConversa, telefoneConversa, tituloConversa } from "./formatacaoChat";

/** Mensagens encaminhadas de uma vez (o WhatsApp também limita a seleção). */
export const MAXIMO_MENSAGENS_ENCAMINHAR = 30;

/** Resultado de encaminhar uma ou várias mensagens. */
export interface ResultadoEncaminharVarias extends ResultadoEncaminhamento {
  /** Quantas mensagens foram para cada conversa de `encaminhadas`. */
  mensagens: number;
}

interface Props {
  /** Em ordem de envio (a mais antiga primeiro). */
  mensagens: MensagemChat[];
  /** Conversa de onde a mensagem sai (nome do contato na prévia). */
  nomeContato: string;
  conversas: ConversaChat[];
  onFechar: () => void;
  onConcluido: (resultado: ResultadoEncaminharVarias) => void;
}

const LIMITE_RESULTADOS = 50;

/**
 * Escolhe até 5 conversas do Radar e encaminha as mensagens (com os arquivos, se houver),
 * uma a uma e na ordem da conversa. Uma conversa que falha numa mensagem não recebe as
 * seguintes, para não chegar com buracos no meio.
 */
export function EncaminharModal({ mensagens, nomeContato, conversas, onFechar, onConcluido }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  const tituloId = useId();
  const buscaId = useId();
  const erroId = useId();
  const [busca, setBusca] = useState("");
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [progresso, setProgresso] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focoAnterior = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    buscaRef.current?.focus();
    return () => {
      focoAnterior?.focus?.();
    };
  }, []);

  const resultados = useMemo(() => {
    const termo = normalizarBusca(busca);
    const digitos = busca.replace(/\D/g, "");
    const filtradas = termo
      ? conversas.filter((c) => {
        const textos = [tituloConversa(c), c.nomeContato ?? "", ...c.vinculos.map((v) => v.nomeEmpresa)];
        return textos.some((t) => normalizarBusca(t).includes(termo)) || (digitos.length >= 3 && (c.telefone ?? "").includes(digitos));
      })
      : conversas;
    return filtradas.slice(0, LIMITE_RESULTADOS);
  }, [conversas, busca]);

  const varias = mensagens.length > 1;
  const previas = mensagens.slice(0, 3).map((m) => ({ id: m.id, ...resumoCitacao(m, nomeContato) }));
  const conversaOrigem = mensagens[0]?.conversaId;
  const noLimite = selecionadas.length >= MAXIMO_DESTINOS_ENCAMINHAR;

  function alternar(id: string) {
    setErro("");
    setSelecionadas((atual) => (atual.includes(id) ? atual.filter((s) => s !== id) : noLimite ? atual : [...atual, id]));
  }

  async function encaminhar() {
    if (selecionadas.length === 0 || enviando || mensagens.length === 0) return;
    setEnviando(true);
    setErro("");
    let ativas = [...selecionadas];
    const falhas: ResultadoEncaminhamento["falhas"] = [];
    for (const [indice, mensagem] of mensagens.entries()) {
      if (ativas.length === 0) break;
      setProgresso(indice + 1);
      try {
        const resultado = await encaminharMensagemChat(mensagem.id, ativas);
        falhas.push(...resultado.falhas);
        const falharam = new Set(resultado.falhas.map((f) => f.conversaId));
        ativas = ativas.filter((id) => !falharam.has(id));
      } catch (e) {
        const motivo = e instanceof Error ? e.message : "Não foi possível encaminhar a mensagem.";
        falhas.push(...ativas.map((conversaId) => ({ conversaId, erro: motivo })));
        ativas = [];
      }
    }
    if (ativas.length === 0) {
      setErro(falhas[0]?.erro || "O WhatsApp não encaminhou. Tente de novo.");
      setEnviando(false);
      setProgresso(0);
      return;
    }
    onConcluido({ encaminhadas: ativas, falhas, mensagens: mensagens.length });
  }

  return (
    <dialog
      ref={dialogRef}
      className="conversas-modal"
      aria-labelledby={tituloId}
      onCancel={(e) => {
        e.preventDefault();
        if (!enviando) onFechar();
      }}
    >
      <form
        className="conversas-modal-conteudo"
        onSubmit={(e) => {
          e.preventDefault();
          encaminhar();
        }}
      >
        <h2 id={tituloId} className="conversas-modal-titulo">
          {varias ? `Encaminhar ${mensagens.length} mensagens` : "Encaminhar mensagem"}
        </h2>
        <div className="conversas-encaminhar-previas">
          {previas.map((previa) => (
            <blockquote key={previa.id} className="conversas-citacao conversas-citacao-modal">
              <span className="conversas-citacao-autor">{previa.autor}</span>
              <span className="conversas-citacao-texto">{previa.texto}</span>
            </blockquote>
          ))}
          {mensagens.length > previas.length && (
            <p className="conversas-modal-descricao">
              e mais {mensagens.length - previas.length} mensage{mensagens.length - previas.length === 1 ? "m" : "ns"}, na ordem da conversa.
            </p>
          )}
        </div>

        <label htmlFor={buscaId} className="conversas-modal-label">Para quais conversas?</label>
        <input
          ref={buscaRef}
          id={buscaId}
          type="search"
          className="conversas-modal-input"
          placeholder="Buscar por contato, cliente ou telefone"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          aria-describedby={erro ? erroId : undefined}
        />
        <p className="conversas-modal-descricao conversas-encaminhar-contagem" aria-live="polite">
          {selecionadas.length === 0
            ? `Escolha até ${MAXIMO_DESTINOS_ENCAMINHAR} conversas.`
            : `${selecionadas.length} de ${MAXIMO_DESTINOS_ENCAMINHAR} escolhida(s)${noLimite ? " — limite atingido" : ""}.`}
        </p>
        <fieldset className="conversas-modal-lista conversas-encaminhar-lista">
          <legend className="sr-only">Conversas</legend>
          {resultados.length === 0 ? (
            <p className="conversas-modal-vazio">Nenhuma conversa encontrada para "{busca}".</p>
          ) : (
            resultados.map((conversa) => {
              const marcada = selecionadas.includes(conversa.id);
              // O mesmo contato pode ter mais de um número: o telefone sempre aparece para diferenciar.
              const subtitulo = [subtituloConversa(conversa), telefoneConversa(conversa) || "telefone não informado"]
                .filter(Boolean)
                .join(" · ");
              const atual = conversa.id === conversaOrigem;
              return (
                <label
                  key={conversa.id}
                  className={`conversas-modal-opcao conversas-encaminhar-opcao${marcada ? " selecionada" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={marcada}
                    disabled={enviando || (!marcada && noLimite)}
                    onChange={() => alternar(conversa.id)}
                  />
                  <AvatarContato conversaId={conversa.id} titulo={tituloConversa(conversa)} tamanho={32} />
                  <span className="conversas-encaminhar-nome">
                    <span>
                      {tituloConversa(conversa)}
                      {atual && <span className="conversas-encaminhar-atual"> (esta conversa)</span>}
                    </span>
                    <span className="conversas-encaminhar-sub">{subtitulo}</span>
                  </span>
                </label>
              );
            })
          )}
        </fieldset>

        {erro && <p id={erroId} className="conversas-modal-erro" role="alert">{erro}</p>}

        <div className="conversas-modal-acoes">
          <button type="button" className="conversas-botao-secundario" onClick={onFechar} disabled={enviando}>
            Cancelar
          </button>
          <button type="submit" className="conversas-botao-primario" disabled={selecionadas.length === 0 || enviando}>
            {enviando
              ? varias ? `Encaminhando ${progresso} de ${mensagens.length}…` : "Encaminhando…"
              : selecionadas.length > 1 ? `Encaminhar para ${selecionadas.length}` : "Encaminhar"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
