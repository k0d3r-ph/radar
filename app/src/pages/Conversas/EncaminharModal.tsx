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

interface Props {
  mensagem: MensagemChat;
  /** Conversa de onde a mensagem sai (nome do contato na prévia). */
  nomeContato: string;
  conversas: ConversaChat[];
  onFechar: () => void;
  onConcluido: (resultado: ResultadoEncaminhamento) => void;
}

const LIMITE_RESULTADOS = 50;

/** Escolhe até 5 conversas do Radar e encaminha a mensagem (com o arquivo, se houver). */
export function EncaminharModal({ mensagem, nomeContato, conversas, onFechar, onConcluido }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  const tituloId = useId();
  const buscaId = useId();
  const erroId = useId();
  const [busca, setBusca] = useState("");
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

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

  const previa = resumoCitacao(mensagem, nomeContato);
  const noLimite = selecionadas.length >= MAXIMO_DESTINOS_ENCAMINHAR;

  function alternar(id: string) {
    setErro("");
    setSelecionadas((atual) => (atual.includes(id) ? atual.filter((s) => s !== id) : noLimite ? atual : [...atual, id]));
  }

  async function encaminhar() {
    if (selecionadas.length === 0 || enviando) return;
    setEnviando(true);
    setErro("");
    try {
      const resultado = await encaminharMensagemChat(mensagem.id, selecionadas);
      if (resultado.encaminhadas.length === 0) {
        setErro(resultado.falhas[0]?.erro || "O WhatsApp não encaminhou a mensagem. Tente de novo.");
        setEnviando(false);
        return;
      }
      onConcluido(resultado);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível encaminhar a mensagem. Tente de novo.");
      setEnviando(false);
    }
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
        <h2 id={tituloId} className="conversas-modal-titulo">Encaminhar mensagem</h2>
        <blockquote className="conversas-citacao conversas-citacao-modal">
          <span className="conversas-citacao-autor">{previa.autor}</span>
          <span className="conversas-citacao-texto">{previa.texto}</span>
        </blockquote>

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
              const atual = conversa.id === mensagem.conversaId;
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
            {enviando ? "Encaminhando…" : selecionadas.length > 1 ? `Encaminhar para ${selecionadas.length}` : "Encaminhar"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
