import { MessageCircle, X } from "lucide-react";
import { AvatarContato } from "../pages/Conversas/AvatarContato";
import "./NotificacoesWhatsApp.css";

interface Props {
  conversaId: string;
  nome: string;
  empresa: string | null;
  texto: string;
  /** Mensagens que chegaram desta conversa desde o último pop-up fechado. */
  quantidade: number;
  onAbrir: () => void;
  onFechar: () => void;
}

/** Cartão do pop-up de mensagem nova do WhatsApp (conteúdo do toast do sonner). */
export function CartaoNotificacaoWhatsApp({ conversaId, nome, empresa, texto, quantidade, onAbrir, onFechar }: Props) {
  return (
    <div className="notificacao-whatsapp" role="status" aria-live="polite">
      <div className="notificacao-whatsapp-topo">
        <span className="notificacao-whatsapp-origem">
          <MessageCircle size={13} aria-hidden="true" /> WhatsApp
          {quantidade > 1 && <span className="notificacao-whatsapp-contagem">{quantidade} mensagens novas</span>}
        </span>
        <button type="button" className="notificacao-whatsapp-fechar" onClick={onFechar} aria-label="Fechar aviso">
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="notificacao-whatsapp-corpo">
        <AvatarContato conversaId={conversaId} titulo={nome} tamanho={40} />
        <div className="notificacao-whatsapp-textos">
          <strong className="notificacao-whatsapp-nome">{nome}</strong>
          {empresa && <span className="notificacao-whatsapp-empresa">{empresa}</span>}
          <p className="notificacao-whatsapp-previa">{texto}</p>
        </div>
      </div>
      <button type="button" className="notificacao-whatsapp-abrir" onClick={onAbrir}>
        Abrir conversa
      </button>
    </div>
  );
}
