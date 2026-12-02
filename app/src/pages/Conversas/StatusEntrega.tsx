import { AlertCircle, Check, CheckCheck, Clock } from "lucide-react";
import type { AckMensagemChat } from "../../services/conversasWhatsApp";
import { ROTULO_ACK } from "./formatacaoChat";

/**
 * Tiques do WhatsApp para mensagens enviadas: relógio (enviando), ✓ (enviada), ✓✓ (entregue)
 * e ✓✓ azul (lida ou reproduzida). O texto acompanha o ícone para leitores de tela e no
 * título, para não depender só da cor.
 */
export function StatusEntrega({ ack }: { ack: AckMensagemChat | null | undefined }) {
  if (ack === null || ack === undefined) return null;
  const rotulo = ROTULO_ACK[ack];
  const Icone = ack === -1 ? AlertCircle : ack === 0 ? Clock : ack === 1 ? Check : CheckCheck;
  const classe = ack === -1 ? "falhou" : ack >= 3 ? "lida" : "";
  return (
    <span className={`conversas-status-entrega ${classe}`.trim()} title={rotulo}>
      <Icone size={15} aria-hidden="true" />
      <span className="sr-only">{rotulo}</span>
    </span>
  );
}
