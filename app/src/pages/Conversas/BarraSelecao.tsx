import { Forward, Sparkles, X } from "lucide-react";
import type { MensagemChat } from "../../services/conversasWhatsApp";
import { MAXIMO_MENSAGENS_ENCAMINHAR } from "./EncaminharModal";
import { MENSAGEM_SEM_VINCULO } from "./ResumoAtendimentoModal";

/** Mesmo limite do servidor para um resumo. */
export const MAXIMO_MENSAGENS_RESUMO = 300;

interface Props {
  /** Mensagens marcadas, na ordem da conversa. */
  selecionadas: MensagemChat[];
  conectado: boolean;
  /** O resumo vira ocorrência do cliente vinculado ao número: sem vínculo, não há onde registrar. */
  vinculada: boolean;
  onEncaminhar: () => void;
  onResumir: () => void;
  onCancelar: () => void;
}

/** Barra do modo de seleção: ocupa o lugar do campo de envio até cancelar. */
export function BarraSelecao({ selecionadas, conectado, vinculada, onEncaminhar, onResumir, onCancelar }: Props) {
  const total = selecionadas.length;
  const apagadas = selecionadas.filter((m) => m.apagadaEm).length;
  const motivoEncaminhar =
    total === 0 ? "Marque as mensagens que quer encaminhar."
      : !conectado ? "Reconecte o WhatsApp para encaminhar."
        : apagadas > 0 ? "Mensagens apagadas não podem ser encaminhadas: desmarque-as."
          : total > MAXIMO_MENSAGENS_ENCAMINHAR ? `Encaminhe até ${MAXIMO_MENSAGENS_ENCAMINHAR} mensagens por vez.`
            : "";
  const motivoResumir =
    !vinculada ? MENSAGEM_SEM_VINCULO
      : total === 0 ? "Marque as mensagens do atendimento."
      : total > MAXIMO_MENSAGENS_RESUMO ? `Resuma até ${MAXIMO_MENSAGENS_RESUMO} mensagens por vez.`
        : "";

  return (
    <div className="conversas-selecao" role="toolbar" aria-label="Mensagens selecionadas">
      <button type="button" className="conversas-selecao-fechar" onClick={onCancelar} aria-label="Cancelar seleção (Esc)" title="Cancelar seleção (Esc)">
        <X size={18} aria-hidden="true" />
      </button>
      <span className="conversas-selecao-contagem" aria-live="polite">
        {total === 0 ? "Nenhuma mensagem selecionada" : `${total} selecionada${total === 1 ? "" : "s"}`}
      </span>
      <span className="conversas-selecao-dica">Clique nas mensagens para marcar ou desmarcar.</span>
      <div className="conversas-selecao-acoes">
        <button
          type="button"
          className="conversas-botao-secundario"
          onClick={onEncaminhar}
          disabled={!!motivoEncaminhar}
          title={motivoEncaminhar || "Encaminhar as mensagens marcadas"}
        >
          <Forward size={15} aria-hidden="true" /> Encaminhar
        </button>
        <button
          type="button"
          className="conversas-botao-primario"
          onClick={onResumir}
          disabled={!!motivoResumir}
          title={motivoResumir || "Resumir o atendimento com a IA e registrar no Histórico"}
        >
          <Sparkles size={15} aria-hidden="true" /> Resumir com IA
        </button>
      </div>
    </div>
  );
}
