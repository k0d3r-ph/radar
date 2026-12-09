import { io, type Socket } from "socket.io-client";
import { WHATSAPP_API_URL } from "./apiConfig.ts";
import { cabecalhosAutenticados, obterTokenSocketWhatsApp } from "./whatsapp.ts";

/**
 * Chat de WhatsApp do Radar (rotas do processo do bot; ver server/WHATSAPP_CHAT.md).
 * Só master e treinador têm acesso.
 */

export type TipoMensagemChat =
  | "texto"
  | "imagem"
  | "video"
  | "audio"
  | "documento"
  | "figurinha"
  | "localizacao"
  | "contato"
  | "outro";

export interface VinculoClienteChat {
  empresaId: string;
  nomeEmpresa: string;
  contatoNome: string | null;
  /** Cliente em Ongoing. Ausente quando não é (e em respostas de versões antigas da API). */
  ongoing?: boolean;
}

/**
 * Status de entrega do WhatsApp: -1 não enviada, 0 enviando (relógio), 1 enviada (✓),
 * 2 entregue (✓✓), 3 lida (✓✓ azul), 4 áudio ou vídeo reproduzido.
 */
export type AckMensagemChat = -1 | 0 | 1 | 2 | 3 | 4;

export interface ConversaChat {
  id: string;
  telefone: string | null;
  nomeContato: string | null;
  /** Nome dado pela equipe no Radar (contatos sem vínculo, como colaboradores). */
  nomePersonalizado?: string | null;
  /** Usuário do Radar com este telefone no cadastro (reconhecido sem nomear à mão). */
  usuarioRadar?: { uid: string; nome: string } | null;
  ultimaMensagemEm: number | null;
  ultimaMensagemPrevia: string | null;
  ultimaMensagemDeMim: boolean | null;
  /** Status de entrega da última mensagem, para os tiques na lista. */
  ultimaMensagemAck?: AckMensagemChat | null;
  /** Quem enviou a última mensagem pelo Radar; `null` se veio do celular ou do contato. */
  ultimaMensagemPorNome?: string | null;
  naoLidas: number;
  vinculos: VinculoClienteChat[];
}

/**
 * Situação do arquivo no Radar: `pendente` (baixando), `disponivel`, `indisponivel` (o
 * WhatsApp não entregou), `grande` (só no celular) ou `expirada` (apagado após 90 dias).
 */
export type StatusMidiaChat = "pendente" | "disponivel" | "indisponivel" | "grande" | "expirada";

export interface MidiaMensagemChat {
  status: StatusMidiaChat;
  mime: string | null;
  nome: string | null;
  tamanho: number | null;
}

/** Mesmo limite do servidor para anexos enviados pelo Radar. */
export const TAMANHO_MAXIMO_ANEXO = 16 * 1024 * 1024;

export interface MensagemChat {
  id: string;
  conversaId: string;
  deMim: boolean;
  tipo: TipoMensagemChat;
  texto: string;
  enviadaEm: number;
  enviadoPorUid: string | null;
  enviadoPorNome: string | null;
  /** Arquivo da mensagem; `null` em texto e em mensagens gravadas antes dos anexos. */
  midia: MidiaMensagemChat | null;
  /** Status de entrega das mensagens enviadas; `null` nas recebidas e nas gravadas antes desse registro. */
  ack?: AckMensagemChat | null;
  /** Mensagem respondida (citada); ausente ou `null` quando não é resposta. */
  citada?: CitacaoMensagemChat | null;
  encaminhada?: boolean;
  /** Última edição (ms). */
  editadaEm?: number | null;
  /** Texto do áudio transcrito pela IA; ausente ou `null` enquanto ninguém pediu. */
  transcricao?: string | null;
  /** Apagada para todos (ms). O texto original continua visível para a equipe. */
  apagadaEm?: number | null;
  /**
   * Reações (uma por pessoa). Só vem nas listagens e na resposta de reagir: quando ausente
   * num evento (ex.: mudança de status), a tela mantém as que já tinha.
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

export interface CitacaoMensagemChat {
  /** Id da citada no Radar; `null` quando ela não está gravada. */
  id: string | null;
  tipo: TipoMensagemChat;
  texto: string;
  deMim: boolean | null;
}

/** Prazos do WhatsApp (os mesmos do servidor, em server/src/domain/whatsappChat.ts). */
export const PRAZO_EDICAO_MS = 15 * 60 * 1000;
export const PRAZO_APAGAR_PARA_TODOS_MS = 60 * 60 * 60 * 1000;
export const MAXIMO_DESTINOS_ENCAMINHAR = 5;

export type EventoChat =
  | { tipo: "mensagem"; conversa: ConversaChat; mensagem: MensagemChat }
  | { tipo: "conversa"; conversa: ConversaChat }
  | { tipo: "conversa-excluida"; conversaId: string }
  | { tipo: "plantao"; plantonistas: string[] };

/** Mensagem nova de um contato, enviada pelo socket só para quem está de plantão. */
export interface NotificacaoChat {
  conversa: ConversaChat;
  mensagem: MensagemChat;
}

/**
 * `erroDoServidor403`: nas ações sobre uma mensagem, o 403 explica a regra ("só quem enviou
 * pode apagar"), então a mensagem do servidor é mantida.
 */
export async function requisitar<T>(
  caminho: string,
  init: RequestInit = {},
  padraoErro: string,
  erroDoServidor403 = false,
): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`${WHATSAPP_API_URL}${caminho}`, {
      ...init,
      headers: await cabecalhosAutenticados(
        init.body ? { "Content-Type": "application/json" } : {},
      ),
    });
  } catch (erro) {
    throw new Error("Sem conexão com o serviço de WhatsApp. Verifique a internet e tente de novo.", { cause: erro });
  }
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok || dados.success !== true) {
    if (resposta.status === 403 && !(erroDoServidor403 && dados.error)) {
      throw new Error("Seu perfil não tem acesso às conversas do WhatsApp.");
    }
    throw new Error(dados.error || padraoErro);
  }
  return dados as T;
}

const caminhoConversa = (id: string) => `/api/whatsapp/conversas/${encodeURIComponent(id)}`;

export async function listarConversasChat(opcoes: { recarregarVinculos?: boolean } = {}): Promise<ConversaChat[]> {
  const query = opcoes.recarregarVinculos ? "?recarregar=1" : "";
  const dados = await requisitar<{ conversas: ConversaChat[] }>(
    `/api/whatsapp/conversas${query}`, {}, "Não foi possível carregar as conversas.",
  );
  return dados.conversas;
}

/** Mensagens em ordem cronológica; `antes` é a mais antiga já exibida (para carregar anteriores). */
export async function listarMensagensChat(
  conversaId: string,
  antes?: Pick<MensagemChat, "enviadaEm" | "id">,
): Promise<MensagemChat[]> {
  const query = antes
    ? `?antesEm=${antes.enviadaEm}&antesId=${encodeURIComponent(antes.id)}`
    : "";
  const dados = await requisitar<{ mensagens: MensagemChat[] }>(
    `${caminhoConversa(conversaId)}/mensagens${query}`, {}, "Não foi possível carregar as mensagens.",
  );
  return dados.mensagens;
}

export async function enviarMensagemChat(conversaId: string, texto: string, citadaId?: string): Promise<MensagemChat> {
  const dados = await requisitar<{ mensagem: MensagemChat }>(
    `${caminhoConversa(conversaId)}/mensagens`,
    { method: "POST", body: JSON.stringify({ texto, citadaId }) },
    "Não foi possível enviar a mensagem pelo WhatsApp.",
  );
  return dados.mensagem;
}

export interface AnexoChat {
  /** Conteúdo em base64, sem o prefixo `data:`. */
  base64: string;
  mime: string;
  nome: string;
  /** Gravação feita na tela: o servidor converte e envia como mensagem de voz (sem legenda). */
  voz?: boolean;
}

export async function enviarMidiaChat(
  conversaId: string,
  arquivo: AnexoChat,
  legenda: string,
  citadaId?: string,
): Promise<MensagemChat> {
  const dados = await requisitar<{ mensagem: MensagemChat }>(
    `${caminhoConversa(conversaId)}/midias`,
    { method: "POST", body: JSON.stringify({ arquivo, legenda, citadaId }) },
    "Não foi possível enviar o arquivo pelo WhatsApp.",
  );
  return dados.mensagem;
}

const caminhoMensagem = (id: string) => `/api/whatsapp/mensagens/${encodeURIComponent(id)}`;

/** Edita texto ou legenda (só quem enviou, até 15 minutos depois do envio). */
export async function editarMensagemChat(mensagemId: string, texto: string): Promise<MensagemChat> {
  const dados = await requisitar<{ mensagem: MensagemChat }>(
    caminhoMensagem(mensagemId),
    { method: "PATCH", body: JSON.stringify({ texto }) },
    "Não foi possível editar a mensagem.",
    true,
  );
  return dados.mensagem;
}

/** Apaga para todos (só quem enviou, dentro do prazo do WhatsApp). */
export async function apagarMensagemChat(mensagemId: string): Promise<MensagemChat> {
  const dados = await requisitar<{ mensagem: MensagemChat }>(
    caminhoMensagem(mensagemId),
    { method: "DELETE" },
    "Não foi possível apagar a mensagem.",
    true,
  );
  return dados.mensagem;
}

/** Reage pelo número do Radar; emoji vazio tira a reação. Qualquer pessoa da equipe pode trocar. */
export async function reagirMensagemChat(mensagemId: string, emoji: string): Promise<MensagemChat> {
  const dados = await requisitar<{ mensagem: MensagemChat }>(
    `${caminhoMensagem(mensagemId)}/reacao`,
    { method: "POST", body: JSON.stringify({ emoji }) },
    "Não foi possível reagir à mensagem.",
    true,
  );
  return dados.mensagem;
}

/**
 * Abre (ou reabre) a conversa com um número. O servidor confere se o número tem WhatsApp;
 * no modo "só clientes", só aceita números de contatos cadastrados.
 */
export async function iniciarConversaChat(telefone: string, nome: string | null): Promise<ConversaChat> {
  const dados = await requisitar<{ conversa: ConversaChat }>(
    "/api/whatsapp/conversas",
    { method: "POST", body: JSON.stringify({ telefone, nome }) },
    "Não foi possível iniciar a conversa.",
    true,
  );
  return dados.conversa;
}

/**
 * Exclui a conversa só do Radar (mensagens, reações e arquivos guardados); no celular ela
 * continua. Se o contato escrever de novo, ela volta só com as mensagens novas.
 */
export async function excluirConversaChat(conversaId: string): Promise<void> {
  await requisitar<{ success: true }>(
    caminhoConversa(conversaId),
    { method: "DELETE" },
    "Não foi possível excluir a conversa.",
  );
}

/** Transcreve o áudio pela IA (ou devolve a transcrição já guardada). */
export async function transcreverAudioChat(mensagemId: string): Promise<MensagemChat> {
  const dados = await requisitar<{ mensagem: MensagemChat }>(
    `/api/whatsapp/mensagens/${encodeURIComponent(mensagemId)}/transcricao`,
    { method: "POST" },
    "Não foi possível transcrever o áudio.",
  );
  return dados.mensagem;
}

/** Tipos de ocorrência e as listas de assunto (Dúvida, Solicitação) para a IA sugerir. */
export interface OpcoesTabulacaoResumo {
  tipos: string[];
  assuntos: Record<string, string[]>;
}

export interface ResumoAtendimentoChat {
  resumo: string;
  /** Tipo sugerido pela IA, exatamente como na lista; `null` sem sugestão. */
  tipo: string | null;
  assuntos: string[];
  mensagens: number;
  audiosSemTranscricao: number;
  inicioEm: number;
  fimEm: number;
}

/** Resume as mensagens selecionadas com a IA, sugerindo tipo e assuntos das listas. */
export async function resumirAtendimentoChat(
  conversaId: string,
  mensagemIds: string[],
  opcoes: OpcoesTabulacaoResumo,
): Promise<ResumoAtendimentoChat> {
  const dados = await requisitar<{ resumo: ResumoAtendimentoChat }>(
    `${caminhoConversa(conversaId)}/resumo`,
    { method: "POST", body: JSON.stringify({ mensagemIds, opcoes }) },
    "Não foi possível resumir o atendimento.",
  );
  return dados.resumo;
}

/** Mesmo limite do servidor para o nome dado a um contato. */
export const TAMANHO_MAXIMO_NOME_CONVERSA = 60;

/** Dá um nome ao contato no Radar (`""` volta ao nome do WhatsApp). */
export async function renomearConversaChat(conversaId: string, nome: string): Promise<ConversaChat> {
  const dados = await requisitar<{ conversa: ConversaChat }>(
    `${caminhoConversa(conversaId)}/nome`,
    { method: "PUT", body: JSON.stringify({ nome }) },
    "Não foi possível salvar o nome do contato.",
  );
  return dados.conversa;
}

/** Uids de quem está de plantão (recebe o pop-up de mensagem nova). */
export async function obterPlantaoChat(): Promise<string[]> {
  const dados = await requisitar<{ plantonistas: string[] }>(
    "/api/whatsapp/plantao", {}, "Não foi possível carregar o plantão.",
  );
  return dados.plantonistas;
}

/** Põe ou tira alguém do plantão; devolve a lista atualizada. */
export async function definirPlantaoChat(uid: string, ativo: boolean): Promise<string[]> {
  const dados = await requisitar<{ plantonistas: string[] }>(
    `/api/whatsapp/plantao/${encodeURIComponent(uid)}`,
    { method: "PUT", body: JSON.stringify({ ativo }) },
    "Não foi possível atualizar o plantão.",
  );
  return dados.plantonistas;
}

export interface ResultadoEncaminhamento {
  encaminhadas: string[];
  falhas: { conversaId: string; erro: string }[];
}

export async function encaminharMensagemChat(mensagemId: string, conversas: string[]): Promise<ResultadoEncaminhamento> {
  return requisitar<ResultadoEncaminhamento>(
    `${caminhoMensagem(mensagemId)}/encaminhar`,
    { method: "POST", body: JSON.stringify({ conversas }) },
    "Não foi possível encaminhar a mensagem.",
    true,
  );
}

/** Baixa o arquivo de uma mensagem com o token do usuário (a tela exibe como blob). */
export async function baixarMidiaChat(mensagemId: string): Promise<Blob> {
  let resposta: Response;
  try {
    resposta = await fetch(`${WHATSAPP_API_URL}/api/whatsapp/midias/${encodeURIComponent(mensagemId)}`, {
      headers: await cabecalhosAutenticados(),
    });
  } catch (erro) {
    throw new Error("Sem conexão com o serviço de WhatsApp. Verifique a internet e tente de novo.", { cause: erro });
  }
  if (!resposta.ok) {
    const dados = await resposta.json().catch(() => ({}));
    if (resposta.status === 403) throw new Error("Seu perfil não tem acesso às conversas do WhatsApp.");
    throw new Error(dados.error || "Não foi possível abrir o arquivo.");
  }
  return resposta.blob();
}

/**
 * Foto de perfil do contato; `null` quando ele não tem foto visível. O bot guarda a foto por
 * 24 h e o navegador por 6 h (cabeçalho Cache-Control).
 */
export async function baixarFotoContatoChat(conversaId: string): Promise<Blob | null> {
  const resposta = await fetch(`${WHATSAPP_API_URL}${caminhoConversa(conversaId)}/foto`, {
    headers: await cabecalhosAutenticados(),
  });
  if (resposta.status === 404) return null;
  if (!resposta.ok) throw new Error("Não foi possível carregar a foto do contato.");
  return resposta.blob();
}

export async function marcarConversaChatComoLida(conversaId: string): Promise<ConversaChat> {
  const dados = await requisitar<{ conversa: ConversaChat }>(
    `${caminhoConversa(conversaId)}/lida`,
    { method: "POST" },
    "Não foi possível marcar a conversa como lida.",
  );
  return dados.conversa;
}

/** Socket do bot (status da sessão e eventos do chat), com o token renovado a cada conexão. */
export function conectarSocketWhatsApp(): Socket {
  return io(WHATSAPP_API_URL, {
    auth: (callback) => {
      obterTokenSocketWhatsApp().then(
        (token) => callback({ token }),
        () => callback({}),
      );
    },
  });
}
