import {
  PRAZO_APAGAR_PARA_TODOS_MS,
  PRAZO_EDICAO_MS,
  type AckMensagemChat,
  type CitacaoMensagemChat,
  type ConversaChat,
  type MensagemChat,
  type TipoMensagemChat,
} from "../../services/conversasWhatsApp";
import { isEmpresaInterna } from "../../services/empresas";
import { formatarNome } from "../../utils/formatarNome";
import { formatarTelefoneExibicao } from "../../utils/telefone";

const ASSINATURA_NO_INICIO = /^\*([^*\n]{1,80}):\*\s*/;

/**
 * Autor e texto curto de uma mensagem citada (numa resposta ou na barra "Respondendo").
 * O autor sai da assinatura "*Nome:*" quando a mensagem foi enviada pelo número; sem ela,
 * "Você" para o número e o nome do contato para ele.
 */
export function resumoCitacao(
  citada: Pick<CitacaoMensagemChat, "tipo" | "texto" | "deMim">,
  nomeContato: string,
): { autor: string; texto: string } {
  const assinatura = ASSINATURA_NO_INICIO.exec(citada.texto);
  const corpo = semFormatacaoWhatsApp(
    (assinatura ? citada.texto.slice(assinatura[0].length) : citada.texto).replace(/\s+/g, " ").trim(),
  );
  const rotulo = citada.tipo === "texto" ? "" : ROTULO_TIPO_MENSAGEM[citada.tipo];
  const texto = (rotulo && corpo ? `${rotulo}: ${corpo}` : rotulo || corpo || "Mensagem").slice(0, 160);
  const nomeAssinatura = assinatura?.[1].trim() || "";
  const autor = citada.deMim === false
    ? nomeContato
    : nomeAssinatura || (citada.deMim ? "Você" : "Mensagem respondida");
  return { autor, texto };
}

const TIPOS_EDITAVEIS = new Set<TipoMensagemChat>(["texto", "imagem", "video", "documento"]);

/**
 * Ações que a pessoa pode fazer numa mensagem, com as mesmas regras do servidor: editar e
 * apagar só as próprias mensagens enviadas pelo Radar, dentro do prazo do WhatsApp.
 */
export function acoesPermitidas(mensagem: MensagemChat, uid: string | null, agora: number) {
  const apagada = !!mensagem.apagadaEm;
  const minha = mensagem.deMim && !!uid && mensagem.enviadoPorUid === uid;
  return {
    responder: !apagada,
    encaminhar: !apagada,
    selecionar: true,
    copiar: !!mensagem.texto,
    editar: minha && !apagada && TIPOS_EDITAVEIS.has(mensagem.tipo) && agora - mensagem.enviadaEm <= PRAZO_EDICAO_MS,
    apagar: minha && !apagada && agora - mensagem.enviadaEm <= PRAZO_APAGAR_PARA_TODOS_MS,
  };
}

const FUSO = "America/Sao_Paulo";

const formatoDia = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });
const formatoHora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
const formatoDiaSemana = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, weekday: "long" });

/** "dd/mm/aaaa" no horário de Brasília. */
export function diaBrasilia(ms: number): string {
  return formatoDia.format(ms);
}

export function horaBrasilia(ms: number): string {
  return formatoHora.format(ms);
}

const UM_DIA = 24 * 60 * 60 * 1000;

/** Horário curto da lista: hora se hoje, "Ontem", dia da semana na última semana, senão a data. */
export function horarioLista(ms: number | null, agora = Date.now()): string {
  if (!ms) return "";
  const dia = diaBrasilia(ms);
  if (dia === diaBrasilia(agora)) return horaBrasilia(ms);
  if (dia === diaBrasilia(agora - UM_DIA)) return "Ontem";
  if (agora - ms < 6 * UM_DIA) {
    const semana = formatoDiaSemana.format(ms);
    return semana.charAt(0).toUpperCase() + semana.slice(1);
  }
  return dia;
}

/** Rótulo do separador de dia dentro da conversa. */
export function rotuloDia(ms: number, agora = Date.now()): string {
  const dia = diaBrasilia(ms);
  if (dia === diaBrasilia(agora)) return "Hoje";
  if (dia === diaBrasilia(agora - UM_DIA)) return "Ontem";
  return dia;
}

/**
 * Nome principal da conversa: contato do cadastro do cliente, nome dado pela equipe,
 * usuário do Radar com esse telefone, nome no WhatsApp ou o telefone.
 */
export function tituloConversa(conversa: ConversaChat): string {
  const vinculo = conversa.vinculos[0];
  return (
    vinculo?.contatoNome ||
    conversa.nomePersonalizado ||
    (conversa.usuarioRadar ? formatarNome(conversa.usuarioRadar.nome) || conversa.usuarioRadar.nome : "") ||
    conversa.nomeContato ||
    telefoneConversa(conversa) ||
    "Contato sem telefone"
  );
}

/** Rótulo de quem é da casa: usuário do Radar ou contato do cliente interno. */
export const NOME_EQUIPE = "Systemsat";

/**
 * Conversa com alguém da Systemsat: telefone de um usuário do Radar ou só de contatos do
 * cliente interno (o mesmo usado nos treinamentos da própria Systemsat).
 */
export function ehConversaDaEquipe(conversa: ConversaChat): boolean {
  if (conversa.vinculos.length === 0) return !!conversa.usuarioRadar;
  return conversa.vinculos.every((v) => isEmpresaInterna({ nomeEmpresa: v.nomeEmpresa }));
}

/**
 * Filtro "Sem vínculo": número que ainda precisa ser vinculado a um cliente. Usuários do
 * Radar (equipe Systemsat) não entram, porque não são clientes a vincular.
 */
export function ehSemVinculoDeCliente(conversa: ConversaChat): boolean {
  return conversa.vinculos.length === 0 && !ehConversaDaEquipe(conversa);
}

/**
 * Linha secundária: empresa vinculada (com "+N" se o telefone estiver em mais de um cliente)
 * ou "Systemsat" quando o telefone é de um usuário do Radar. Cliente em Ongoing leva
 * "(Ongoing)" ao lado do nome.
 */
export function subtituloConversa(conversa: ConversaChat): string | null {
  const empresas = Array.from(new Set(conversa.vinculos.map((v) => (v.ongoing ? `${v.nomeEmpresa} (Ongoing)` : v.nomeEmpresa))));
  if (empresas.length === 0) return conversa.usuarioRadar ? NOME_EQUIPE : null;
  return empresas.length === 1 ? empresas[0] : `${empresas[0]} +${empresas.length - 1}`;
}

export function telefoneConversa(conversa: Pick<ConversaChat, "telefone">): string {
  if (!conversa.telefone) return "";
  return formatarTelefoneExibicao(conversa.telefone) || `+${conversa.telefone}`;
}

export const ROTULO_TIPO_MENSAGEM: Record<Exclude<TipoMensagemChat, "texto">, string> = {
  imagem: "📷 Imagem",
  video: "🎬 Vídeo",
  audio: "🎤 Áudio",
  documento: "📄 Documento",
  figurinha: "🏷️ Figurinha",
  localizacao: "📍 Localização",
  contato: "👤 Contato compartilhado",
  outro: "Mensagem não suportada pelo Radar",
};

/** Busca sem acentos nem caixa. */
export function normalizarBusca(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Tamanho legível: "850 KB", "3,2 MB". */
export function formatarTamanho(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

/**
 * Tira a assinatura "*Nome:* " que o Radar põe nas mensagens enviadas: na bolha o autor já
 * aparece no rodapé ("por Nome"). Mensagens de outros aparelhos ficam como chegaram.
 */
export function removerAssinatura(texto: string, nome: string | null): string {
  if (!nome) return texto;
  const limpo = nome.replace(/[*\r\n]/g, " ").replace(/\s+/g, " ").trim();
  const prefixo = `*${limpo}:*`;
  if (!limpo || !texto.startsWith(prefixo)) return texto;
  return texto.slice(prefixo.length).replace(/^[ \t]*\n?/, "");
}

/**
 * Prévia da lista sem a assinatura "*Nome:* " de mensagens enviadas pelo número, inclusive
 * depois do rótulo de arquivo ("📷 Imagem: *Nome:* legenda" → "📷 Imagem: legenda").
 */
export function removerAssinaturaPrevia(previa: string): string {
  const rotulo = Object.values(ROTULO_PREVIA_MIDIA).find((r) => previa.startsWith(`${r}: `));
  if (!rotulo) return previa.replace(/^\*[^*\n]{1,80}:\*\s?/, "");
  const resto = previa.slice(rotulo.length + 2).replace(/^\*[^*\n]{1,80}:\*\s?/, "");
  return resto ? `${rotulo}: ${resto}` : rotulo;
}

/** Nome da assinatura "*Nome:*" no começo da prévia (também depois do rótulo de arquivo). */
export function autorDaPrevia(previa: string | null): string | null {
  if (!previa) return null;
  const rotulo = Object.values(ROTULO_PREVIA_MIDIA).find((r) => previa.startsWith(`${r}: `));
  const resto = rotulo ? previa.slice(rotulo.length + 2) : previa;
  const nome = /^\*([^*\n]{1,80}):\*/.exec(resto)?.[1].trim();
  return nome || null;
}

/**
 * Quem enviou a última mensagem da conversa, para a prévia da lista: o autor registrado pelo
 * Radar, senão o nome da assinatura (enviada por outro sistema com o mesmo padrão), senão "Você".
 */
export function autorUltimaMensagem(conversa: Pick<ConversaChat, "ultimaMensagemPorNome" | "ultimaMensagemPrevia">): string {
  return conversa.ultimaMensagemPorNome?.trim() || autorDaPrevia(conversa.ultimaMensagemPrevia) || "Você";
}

/** Texto do status de entrega, para leitores de tela e para a dica ao passar o mouse. */
export const ROTULO_ACK: Record<AckMensagemChat, string> = {
  [-1]: "Não enviada",
  0: "Enviando",
  1: "Enviada",
  2: "Entregue",
  3: "Lida",
  4: "Reproduzida",
};

/** Rótulos que o servidor põe na prévia de mensagens com arquivo (ver previaMensagem). */
const ROTULO_PREVIA_MIDIA = {
  imagem: "📷 Imagem",
  video: "🎬 Vídeo",
  audio: "🎤 Áudio",
  documento: "📄 Documento",
  figurinha: "🏷️ Figurinha",
} as const;

/** Prévia em texto simples: tira as marcações *negrito*, _itálico_ e ~riscado~ do WhatsApp. */
export function semFormatacaoWhatsApp(texto: string): string {
  return texto.replace(/\*([^*\n]+)\*|_([^_\n]+)_|~([^~\n]+)~/g, (_m, a, b, c) => a ?? b ?? c);
}
