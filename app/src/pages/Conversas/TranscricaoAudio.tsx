import { useState } from "react";
import { FileAudio } from "lucide-react";
import { transcreverAudioChat, type MensagemChat } from "../../services/conversasWhatsApp";

interface Props {
  mensagem: MensagemChat;
  onTranscrita: (mensagem: MensagemChat) => void;
}

/**
 * Transcrição do áudio pela IA, sob demanda. Depois de feita, fica guardada e aparece para
 * toda a equipe (as outras telas recebem pelo socket).
 */
export function TranscricaoAudio({ mensagem, onTranscrita }: Props) {
  const [transcrevendo, setTranscrevendo] = useState(false);
  const [erro, setErro] = useState("");

  if (mensagem.transcricao) {
    return (
      <span className="conversas-transcricao">
        <span className="conversas-transcricao-rotulo">
          <FileAudio size={12} aria-hidden="true" /> Transcrição
        </span>
        <span className="conversas-transcricao-texto">{mensagem.transcricao}</span>
      </span>
    );
  }
  if (mensagem.midia?.status !== "disponivel" && mensagem.midia?.status !== "pendente") return null;

  async function transcrever() {
    if (transcrevendo) return;
    setTranscrevendo(true);
    setErro("");
    try {
      onTranscrita(await transcreverAudioChat(mensagem.id));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível transcrever o áudio.");
    } finally {
      setTranscrevendo(false);
    }
  }

  return (
    <span className="conversas-transcricao-acao">
      <button
        type="button"
        className="conversas-transcrever"
        onClick={() => void transcrever()}
        disabled={transcrevendo}
        aria-busy={transcrevendo}
      >
        <FileAudio size={13} aria-hidden="true" /> {transcrevendo ? "Transcrevendo…" : "Transcrever"}
      </button>
      {erro && <span className="conversas-transcricao-erro" role="alert">{erro}</span>}
    </span>
  );
}
