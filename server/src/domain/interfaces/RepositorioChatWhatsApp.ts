import type { AckMensagemChat, MensagemChatWhatsApp, StatusMidiaChat, TipoMensagemChat } from '../whatsappChat.js';

export interface ConversaChatRegistro {
  id: string;
  telefone: string | null;
  nomeContato: string | null;
  ultimaMensagemEm: number | null;
  ultimaMensagemPrevia: string | null;
  ultimaMensagemDeMim: boolean | null;
  /** Status de entrega da última mensagem (para os tiques na lista). */
  ultimaMensagemAck: AckMensagemChat | null;
  /** Quem enviou a última mensagem pelo Radar; `null` se veio de outro aparelho ou do contato. */
  ultimaMensagemPorNome: string | null;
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
  /** Status de entrega; `null` em mensagens gravadas antes desse registro. */
  ack: AckMensagemChat | null;
  /** Mensagem respondida; `null` quando esta não é uma resposta. */
  citada: CitacaoMensagemChat | null;
  encaminhada: boolean;
  /** Última edição (ms); `null` se nunca foi editada. */
  editadaEm: number | null;
  /** Apagada para todos (ms). O texto original continua guardado para a equipe. */
  apagadaEm: number | null;
}

export interface CitacaoMensagemChat {
  /** Id da mensagem citada no Radar; `null` quando ela não está gravada. */
  id: string | null;
  tipo: TipoMensagemChat;
  texto: string;
  deMim: boolean | null;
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
  /**
   * Avança o status de entrega (nunca volta). Devolve a mensagem só quando o status mudou;
   * `null` se não mudou ou se a mensagem não está gravada.
   */
  atualizarAck(mensagemId: string, ack: AckMensagemChat): Promise<MensagemChatRegistro | null>;
  /** Troca o texto pela versão editada. Devolve a mensagem só quando o texto mudou. */
  registrarEdicao(mensagemId: string, texto: string, editadaEm: number): Promise<MensagemChatRegistro | null>;
  /** Marca como apagada para todos, sem perder o texto. Devolve a mensagem só na primeira vez. */
  marcarApagada(mensagemId: string, apagadaEm: number): Promise<MensagemChatRegistro | null>;
  obterMensagem(mensagemId: string): Promise<MensagemChatRegistro | null>;
}
