import type { CitacaoMensagemChat } from "../../services/conversasWhatsApp";
import { resumoCitacao } from "./formatacaoChat";

interface Props {
  citada: CitacaoMensagemChat;
  nomeContato: string;
  /** Leva até a mensagem respondida; só quando ela está gravada no Radar. */
  onIr: (mensagemId: string) => void;
}

/** Trecho da mensagem respondida, no topo da bolha (como no WhatsApp). */
export function CitacaoMensagem({ citada, nomeContato, onIr }: Props) {
  const { autor, texto } = resumoCitacao(citada, nomeContato);
  const conteudo = (
    <>
      <span className="conversas-citacao-autor">{autor}</span>
      <span className="conversas-citacao-texto">{texto}</span>
    </>
  );
  const citadaId = citada.id;
  if (!citadaId) return <blockquote className="conversas-citacao">{conteudo}</blockquote>;
  return (
    <button
      type="button"
      className="conversas-citacao"
      onClick={() => onIr(citadaId)}
      aria-label={`Resposta a ${autor}: ${texto}. Ir para a mensagem respondida.`}
    >
      {conteudo}
    </button>
  );
}
