import type { MensagemChatWhatsApp, StatusMidiaChat, TipoMensagemChat } from '../whatsappChat.js';

export interface ConversaChatRegistro {
  id: string;
  telefone: string | null;
  nomeContato: string | null;
  ultimaMensagemEm: number | null;
  ultimaMensagemPrevia: string | null;
  ultimaMensagemDeMim: boolean | null;
  naoLidas: number;
}

export interface MensagemChatRegistro {
  id: string;
  conversaId: string;
  deMim: boolean;
  tipo: TipoMensagemChat;
  texto: string;
  enviadaEm: number;
  enviadoPorUid: string | null;
  enviadoPorNome: string | null;
  /** Arquivo da mensagem, como a tela o vê (sem o caminho em disco). */
  midia: MidiaMensagemChat | null;
}

export interface MidiaMensagemChat {
  status: StatusMidiaChat;
  mime: string | null;
  nome: string | null;
  tamanho: number | null;
}

/** Arquivo da mensagem com o nome usado no armazenamento (só no servidor). */
export interface MidiaGuardadaChat extends MidiaMensagemChat {
  mensagemId: string;
  conversaId: string;
  arquivo: string | null;
}

export interface AtualizacaoMidiaChat {
  status: StatusMidiaChat;
  arquivo?: string | null;
  mime?: string | null;
  nome?: string | null;
  tamanho?: number | null;
}

/** Posição na conversa: o WhatsApp registra o horário em segundos, então o id desempata. */
export interface CursorMensagemChat {
  enviadaEm: number;
  id: string;
}

export interface AutorEnvioChat {
  uid: string;
  nome: string | null;
}

export interface OpcoesRegistroMensagem {
  /** Quem enviou pelo Radar (mensagens enviadas pelo celular ou outro aparelho não têm). */
  autor?: AutorEnvioChat;
  /** Mensagem recebida em tempo real conta como não lida; a recuperação após queda não conta. */
  contarNaoLida: boolean;
}

export interface ResultadoRegistroMensagem {
  /** `false` quando a mensagem já estava gravada (reenvio do WhatsApp ou recuperação). */
  nova: boolean;
  conversa: ConversaChatRegistro;
  mensagem: MensagemChatRegistro;
}

export interface RepositorioChatWhatsApp {
  registrarMensagem(mensagem: MensagemChatWhatsApp, opcoes: OpcoesRegistroMensagem): Promise<ResultadoRegistroMensagem>;
  listarConversas(limite: number): Promise<ConversaChatRegistro[]>;
  obterConversa(id: string): Promise<ConversaChatRegistro | null>;
  /** Mensagens em ordem cronológica; `antes` (a mais antiga já exibida) pagina para trás. */
  listarMensagens(conversaId: string, limite: number, antes?: CursorMensagemChat): Promise<MensagemChatRegistro[]>;
  marcarComoLida(conversaId: string): Promise<ConversaChatRegistro | null>;
  definirNaoLidas(conversaId: string, quantidade: number): Promise<void>;
  obterMidia(mensagemId: string): Promise<MidiaGuardadaChat | null>;
  /** Atualiza o arquivo da mensagem; `null` se a mensagem não existe. */
  atualizarMidia(mensagemId: string, dados: AtualizacaoMidiaChat): Promise<MensagemChatRegistro | null>;
  /** Arquivos guardados de mensagens enviadas antes de `antesDe` (ms), para apagar. */
  listarMidiasVencidas(antesDe: number, limite: number): Promise<MidiaGuardadaChat[]>;
}
