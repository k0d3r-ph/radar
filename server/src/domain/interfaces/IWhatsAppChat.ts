import type { AnexoEnvio, MensagemChatWhatsApp } from '../whatsappChat.js';

export interface ConversaRecenteWhatsApp {
  conversaId: string;
  /** Não lidas segundo o próprio WhatsApp (o que ainda não foi lido no celular). */
  naoLidas: number;
  /**
   * Conversas do próprio WhatsApp que formam esta (o mesmo contato pode ter uma antiga pelo
   * telefone e outra pelo `@lid`). Sem isso, vale `conversaId`.
   */
  idsWhatsApp?: string[];
}

/** Operações do WhatsApp usadas pelo chat do Radar (implementado por WhatsAppWebClient). */
export interface IWhatsAppChat {
  /** Toda mensagem criada numa conversa: recebida ou enviada de qualquer aparelho do número. */
  onMensagem(callback: (mensagem: MensagemChatWhatsApp) => void): void;
  /** Chamado a cada vez que a sessão fica pronta (inclusive após reconectar). */
  onConectado(callback: () => void): void;
  estaConectado(): boolean;
  enviarTexto(conversaId: string, texto: string): Promise<MensagemChatWhatsApp>;
  listarConversasRecentes(limite: number): Promise<ConversaRecenteWhatsApp[]>;
  buscarMensagens(conversaId: string, limite: number): Promise<MensagemChatWhatsApp[]>;
  /** Baixa o arquivo de uma mensagem; `null` se o WhatsApp não o entregar mais. */
  baixarMidia(mensagemId: string): Promise<ArquivoMidiaWhatsApp | null>;
  enviarMidia(conversaId: string, anexo: AnexoEnvio, legenda: string): Promise<MensagemChatWhatsApp>;
}

export interface ArquivoMidiaWhatsApp {
  dados: Buffer;
  mime: string | null;
  nome: string | null;
}
