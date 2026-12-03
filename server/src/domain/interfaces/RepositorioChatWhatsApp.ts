import type { AckMensagemChat, MensagemChatWhatsApp, StatusMidiaChat, TipoMensagemChat } from '../whatsappChat.js';

export interface ConversaChatRegistro {
  id: string;
  telefone: string | null;
  nomeContato: string | null;
  /** Nome dado pela equipe no Radar (ex.: colaborador sem vínculo com cliente). */
  nomePersonalizado: string | null;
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
  /** Texto do áudio transcrito pela IA; `null` enquanto ninguém pediu. */
  transcricao: string | null;
  /**
   * Reações atuais. Só vem nas listagens e na resposta de reagir; ausente nas demais
   * atualizações (a tela mantém as que já tinha).
   */
  reacoes?: ReacaoMensagemChat[];
}

export interface ReacaoMensagemChat {
  emoji: string;
  /** Reação do número do Radar (uma só, compartilhada pela equipe). */
  deMim: boolean;
  /** Quem reagiu pelo Radar; `null` quando veio do celular ou do contato. */
  porNome: string | null;
  reagidaEm: number;
}

export interface RegistroReacao {
  mensagemId: string;
  /** `AUTOR_REACAO_NUMERO` para o número do Radar ou o id do contato. */
  autor: string;
  /** Vazio quando a reação foi tirada. */
  emoji: string;
  reagidaEm: number;
  por?: AutorEnvioChat;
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
  /** `null` quando a conversa foi excluída do Radar depois do horário da mensagem (não grava). */
  registrarMensagem(mensagem: MensagemChatWhatsApp, opcoes: OpcoesRegistroMensagem): Promise<ResultadoRegistroMensagem | null>;
  /**
   * Exclui a conversa do Radar: apaga mensagens e reações e marca a data da exclusão.
   * Devolve os arquivos guardados das mensagens (para apagar do disco), ou `null` se a
   * conversa não existe ou já estava excluída.
   */
  excluirConversa(id: string): Promise<{ arquivos: string[] } | null>;
  /** Uids de quem está de plantão (recebe o aviso de mensagem nova). */
  listarPlantonistas(): Promise<string[]>;
  /** Põe ou tira a pessoa do plantão (sem efeito se já estiver como pedido). */
  definirPlantonista(uid: string, ativo: boolean, porNome: string | null): Promise<void>;
  listarConversas(limite: number): Promise<ConversaChatRegistro[]>;
  obterConversa(id: string): Promise<ConversaChatRegistro | null>;
  /** Mensagens em ordem cronológica; `antes` (a mais antiga já exibida) pagina para trás. */
  listarMensagens(conversaId: string, limite: number, antes?: CursorMensagemChat): Promise<MensagemChatRegistro[]>;
  marcarComoLida(conversaId: string): Promise<ConversaChatRegistro | null>;
  /** Nome dado pela equipe (`null` volta ao nome do WhatsApp); `null` se a conversa não existe. */
  renomearConversa(conversaId: string, nome: string | null): Promise<ConversaChatRegistro | null>;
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
  /** Mensagens da conversa com esses ids, em ordem cronológica (ids de outra conversa ficam de fora). */
  listarMensagensPorIds(conversaId: string, ids: string[]): Promise<MensagemChatRegistro[]>;
  /** Guarda a transcrição do áudio; `null` se a mensagem não existe mais. */
  salvarTranscricao(mensagemId: string, texto: string): Promise<MensagemChatRegistro | null>;
  /**
   * Grava, troca ou tira (emoji vazio) a reação de um autor. Reação mais antiga que a
   * gravada é ignorada (eventos fora de ordem). Devolve a mensagem com as reações
   * atuais, ou `null` se nada mudou ou se a mensagem não está gravada.
   */
  registrarReacao(reacao: RegistroReacao): Promise<MensagemChatRegistro | null>;
  /** Cria a conversa sem mensagens (iniciada pelo Radar); se já existe, devolve a atual. */
  /** Cria a conversa ou devolve a existente; uma excluída volta a aparecer (vazia). */
  criarConversa(id: string, telefone: string | null, nomeContato: string | null): Promise<ConversaChatRegistro>;
}
