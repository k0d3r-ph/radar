import { useEffect, useId, useRef, useState } from "react";
import { renomearConversaChat, TAMANHO_MAXIMO_NOME_CONVERSA, type ConversaChat } from "../../services/conversasWhatsApp";
import { telefoneConversa } from "./formatacaoChat";

interface Props {
  conversa: ConversaChat;
  onFechar: () => void;
  onSalvo: (conversa: ConversaChat) => void;
}

/**
 * Dá um nome a um contato sem vínculo com cliente (ex.: colaborador da Systemsat que fala
 * pelo número do Treinamento). Vale só no Radar, para toda a equipe; o nome do WhatsApp
 * continua guardado e volta se o campo ficar vazio.
 */
export function NomeContatoModal({ conversa, onFechar, onSalvo }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const tituloId = useId();
  const nomeId = useId();
  const ajudaId = useId();
  const erroId = useId();

  const [nome, setNome] = useState(conversa.nomePersonalizado ?? conversa.usuarioRadar?.nome ?? conversa.nomeContato ?? "");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focoAnterior = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    inputRef.current?.select();
    return () => {
      focoAnterior?.focus?.();
    };
  }, []);

  async function salvar(valor: string) {
    if (salvando) return;
    setSalvando(true);
    setErro("");
    try {
      onSalvo(await renomearConversaChat(conversa.id, valor.trim()));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar o nome. Tente de novo.");
      setSalvando(false);
    }
  }

  const telefone = telefoneConversa(conversa);

  return (
    <dialog
      ref={dialogRef}
      className="conversas-modal"
      aria-labelledby={tituloId}
      onCancel={(e) => {
        e.preventDefault();
        if (!salvando) onFechar();
      }}
    >
      <form
        className="conversas-modal-conteudo"
        onSubmit={(e) => {
          e.preventDefault();
          void salvar(nome);
        }}
      >
        <h2 id={tituloId} className="conversas-modal-titulo">Nome do contato</h2>
        <p className="conversas-modal-descricao">
          Para contatos que não são de clientes, como colaboradores da Systemsat. O nome aparece para toda a
          equipe no Radar; no WhatsApp nada muda.
        </p>

        <label htmlFor={nomeId} className="conversas-modal-label">Nome</label>
        <input
          id={nomeId}
          ref={inputRef}
          className="conversas-modal-input"
          value={nome}
          onChange={(e) => {
            setNome(e.target.value);
            setErro("");
          }}
          maxLength={TAMANHO_MAXIMO_NOME_CONVERSA}
          placeholder="Ex.: Maria (Systemsat)"
          autoComplete="off"
          aria-invalid={!!erro}
          aria-describedby={`${ajudaId}${erro ? ` ${erroId}` : ""}`}
        />
        <p id={ajudaId} className="conversas-modal-ajuda">
          {telefone ? `${telefone} · ` : ""}
          {conversa.usuarioRadar ? `Usuário do Radar: ${conversa.usuarioRadar.nome}. ` : ""}
          {conversa.nomeContato ? `No WhatsApp: ${conversa.nomeContato}. ` : ""}
          {conversa.usuarioRadar
            ? "Deixe vazio para voltar ao nome do cadastro de usuários."
            : "Deixe vazio para voltar ao nome do WhatsApp."}
        </p>
        {erro && <p id={erroId} className="conversas-modal-erro" role="alert">{erro}</p>}

        <div className="conversas-modal-acoes">
          {conversa.nomePersonalizado && (
            <button
              type="button"
              className="conversas-botao-secundario conversas-modal-acao-esquerda"
              onClick={() => void salvar("")}
              disabled={salvando}
            >
              Remover nome
            </button>
          )}
          <button type="button" className="conversas-botao-secundario" onClick={onFechar} disabled={salvando}>
            Cancelar
          </button>
          <button type="submit" className="conversas-botao-primario" disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
