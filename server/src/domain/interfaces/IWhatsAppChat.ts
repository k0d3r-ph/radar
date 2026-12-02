import type { AckMensagemChat, AnexoEnvio, MensagemChatWhatsApp } from '../whatsappChat.js';

/** Mudança no status de entrega de uma mensagem (evento `message_ack` do WhatsApp). */
export interface ConfirmacaoMensagemWhatsApp {
  mensagemId: string;
  ack: AckMensagemChat;
}

/** Mensagem editada no WhatsApp (por qualquer aparelho do número ou pelo contato). */
export interface EdicaoMensagemWhatsApp {
  mensagemId: string;
  texto: string;
  editadaEm: number;
}

/** Reação feita, trocada ou tirada (emoji vazio) por qualquer lado da conversa. */
export interface ReacaoWhatsApp {
  mensagemId: string;
  /** `AUTOR_REACAO_NUMERO` quando foi o próprio número. */
  autor: string;
  emoji: string;
  reagidaEm: number;
}

export interface OpcoesEnvioWhatsApp {
  /** Responde citando esta mensagem (id completo). */
  citadaId?: string;
}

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
  /** Enviada, entregue, lida ou reproduzida: o WhatsApp avisa a cada avanço. */
  onConfirmacao(callback: (confirmacao: ConfirmacaoMensagemWhatsApp) => void): void;
  onEdicao(callback: (edicao: EdicaoMensagemWhatsApp) => void): void;
  /** Mensagem apagada para todos (pelo contato ou pelo número). */
  onApagada(callback: (mensagemId: string) => void): void;
  onReacao(callback: (reacao: ReacaoWhatsApp) => void): void;
  /** Chamado a cada vez que a sessão fica pronta (inclusive após reconectar). */
  onConectado(callback: () => void): void;
  estaConectado(): boolean;
  enviarTexto(conversaId: string, texto: string, opcoes?: OpcoesEnvioWhatsApp): Promise<MensagemChatWhatsApp>;
  listarConversasRecentes(limite: number): Promise<ConversaRecenteWhatsApp[]>;
  buscarMensagens(conversaId: string, limite: number): Promise<MensagemChatWhatsApp[]>;
  /** Baixa o arquivo de uma mensagem; `null` se o WhatsApp não o entregar mais. */
  baixarMidia(mensagemId: string): Promise<ArquivoMidiaWhatsApp | null>;
  enviarMidia(conversaId: string, anexo: AnexoEnvio, legenda: string, opcoes?: OpcoesEnvioWhatsApp): Promise<MensagemChatWhatsApp>;
  /** Edita texto ou legenda de mensagem do número; erro se o WhatsApp não permitir mais. */
  editarMensagem(mensagemId: string, texto: string): Promise<void>;
  /** Apaga para todos; erro (sem apagar só no aparelho) se o WhatsApp não permitir. */
  apagarParaTodos(mensagemId: string): Promise<void>;
  /** Encaminha a mensagem (com arquivo e legenda) para outra conversa. */
  encaminhar(mensagemId: string, conversaId: string): Promise<void>;
  /**
   * Confere se o telefone (só dígitos, com DDI) tem WhatsApp e devolve o id da conversa no
   * Radar; `null` quando o número não tem WhatsApp.
   */
  resolverNumero(telefone: string): Promise<{ conversaId: string; telefone: string | null } | null>;
  /** Reage com o emoji; vazio tira a reação do número. */
  reagir(mensagemId: string, emoji: string): Promise<void>;
  /**
   * Imagem da foto de perfil do contato; `null` quando ele não tem foto ou a esconde pela
   * privacidade. Lança erro quando não deu para consultar (tentar de novo depois).
   */
  baixarFotoPerfil(conversaId: string): Promise<Buffer | null>;
}

export interface ArquivoMidiaWhatsApp {
  dados: Buffer;
  mime: string | null;
  nome: string | null;
}
