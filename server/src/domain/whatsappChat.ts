/**
 * Regras puras do chat de WhatsApp do Radar (ver server/WHATSAPP_CHAT.md): normalização
 * de telefones, vínculo de conversas com clientes e classificação das mensagens.
 * Sem dependência de banco ou do WhatsApp Web, para poder ser testado isoladamente.
 */

export type TipoMensagemChat = 'texto' | 'imagem' | 'video' | 'audio' | 'documento' | 'figurinha' | 'localizacao' | 'contato' | 'outro';

/** Mensagem já convertida do WhatsApp Web para o formato do Radar. */
export interface MensagemChatWhatsApp {
  /** Identificador único da mensagem no WhatsApp (`id._serialized`). */
  id: string;
  /** Identificador da conversa (`5586...@c.us` ou `...@lid`). */
  conversaId: string;
  /** Telefone com DDI (só dígitos) quando conhecido; conversas `@lid` podem não ter. */
  telefone: string | null;
  /** Nome exibido no WhatsApp pelo contato (só em mensagens recebidas). */
  nomeContato: string | null;
  deMim: boolean;
  tipo: TipoMensagemChat;
  texto: string;
  /** Milissegundos desde 1970. */
  enviadaEm: number;
  /** Arquivo anexado (imagem, áudio, vídeo, documento, figurinha); ausente em texto. */
  midia?: InfoMidiaWhatsApp | null;
  /** Status de entrega (só faz sentido nas enviadas pelo número); ver `AckMensagemChat`. */
  ack?: AckMensagemChat | null;
  /** Mensagem respondida (citada), quando esta é uma resposta. */
  citacao?: CitacaoWhatsApp | null;
  /** Marcada pelo WhatsApp como encaminhada. */
  encaminhada?: boolean;
  /** Quando foi editada pela última vez (ms); o texto já é o editado. */
  editadaEm?: number | null;
  /**
   * Apagada para todos: só a recuperação traz assim (o WhatsApp troca o conteúdo por
   * "mensagem apagada"). Nunca cria mensagem nova, só marca a já gravada.
   */
  apagada?: boolean;
}

/** Mensagem citada numa resposta, como o WhatsApp a informa. */
export interface CitacaoWhatsApp {
  /** Id completo (`id._serialized`) quando conhecido, como nas respostas enviadas pelo Radar. */
  id: string | null;
  /** Parte final do id da mensagem citada, usada para achá-la entre as gravadas. */
  idCurto: string | null;
  tipo: TipoMensagemChat;
  texto: string;
  /** Citada era do número do Radar; `null` quando o WhatsApp não informa. */
  deMim: boolean | null;
}

/** O que o WhatsApp informa do arquivo antes de baixá-lo. */
export interface InfoMidiaWhatsApp {
  mime: string | null;
  nome: string | null;
  /** Bytes, quando o WhatsApp informa. */
  tamanho: number | null;
}

/**
 * Situação do arquivo no Radar: `pendente` (ainda baixando), `disponivel` (guardado),
 * `indisponivel` (o WhatsApp não entregou), `grande` (acima do limite, só no celular),
 * `expirada` (apagado depois do prazo de guarda).
 */
export type StatusMidiaChat = 'pendente' | 'disponivel' | 'indisponivel' | 'grande' | 'expirada';

/** Arquivo recebido acima disso fica só no celular (o bot baixa tudo em memória). */
export const TAMANHO_MAXIMO_MIDIA_RECEBIDA = 25 * 1024 * 1024;
/** Limite de anexo enviado pelo Radar (o WhatsApp aceita 16 MB em imagem e vídeo). */
export const TAMANHO_MAXIMO_MIDIA_ENVIO = 16 * 1024 * 1024;
/** Arquivos guardados são apagados depois desse prazo; a mensagem continua no histórico. */
export const DIAS_GUARDA_MIDIA = 90;

/** Status inicial do arquivo de uma mensagem nova. */
export function statusInicialMidia(midia: InfoMidiaWhatsApp | null | undefined): StatusMidiaChat | null {
  if (!midia) return null;
  return midia.tamanho !== null && midia.tamanho > TAMANHO_MAXIMO_MIDIA_RECEBIDA ? 'grande' : 'pendente';
}

const EXTENSOES_MIME: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'video/mp4': 'mp4', 'video/3gpp': '3gp', 'video/quicktime': 'mov',
  'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr', 'audio/wav': 'wav',
  'audio/webm': 'webm', 'video/webm': 'webm',
  'application/pdf': 'pdf', 'text/plain': 'txt', 'text/csv': 'csv', 'application/zip': 'zip',
  'application/msword': 'doc', 'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
};

/** Tipo MIME sem parâmetros (ex.: "audio/ogg; codecs=opus" → "audio/ogg"). */
export function mimeBase(mime: string | null | undefined): string {
  return (mime || '').split(';')[0].trim().toLowerCase();
}

/** Extensão segura para gravar o arquivo em disco (só letras e números). */
export function extensaoMidia(mime: string | null | undefined, nome: string | null | undefined): string {
  const conhecida = EXTENSOES_MIME[mimeBase(mime)];
  if (conhecida) return conhecida;
  const doNome = /\.([a-z0-9]{1,8})$/i.exec(nome || '')?.[1];
  return doNome ? doNome.toLowerCase() : 'bin';
}

/** Nome exibido e usado no download: sem caminho, sem caracteres de controle, até 120 caracteres. */
export function nomeArquivoSeguro(nome: string | null | undefined, padrao: string): string {
  const limpo = String(nome ?? '')
    .replace(/^.*[\\/]/, '')
    .replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '')
    .trim()
    .slice(0, 120);
  return limpo || padrao;
}

/** `voz`: gravado na tela, sai como mensagem de voz (convertido para OGG/Opus antes do envio). */
export type ModoEnvioMidia = 'imagem' | 'video' | 'documento' | 'voz';

export interface AnexoEnvio {
  /** Conteúdo em base64 (sem o prefixo `data:`). */
  base64: string;
  mime: string;
  nome: string;
  tamanho: number;
  modo: ModoEnvioMidia;
}

/**
 * Valida o anexo enviado pela tela. Imagens e vídeos comuns vão como mídia (aparecem
 * no chat do cliente); o resto vai como documento, inclusive áudio, que assim mantém a
 * legenda com o nome de quem enviou. Áudio gravado na tela (`voz: true`) sai como
 * mensagem de voz.
 */
export function validarAnexoEnvio(entrada: unknown): AnexoEnvio {
  const dados = (entrada && typeof entrada === 'object' ? entrada : {}) as Record<string, unknown>;
  let base64 = typeof dados.base64 === 'string' ? dados.base64.trim() : '';
  const prefixo = /^data:([^;,]+)(;[^,]*)?,/.exec(base64);
  if (prefixo) base64 = base64.slice(prefixo[0].length);
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new ErroChatWhatsApp(400, 'Escolha um arquivo para enviar.');
  }
  const tamanho = Math.floor((base64.length * 3) / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
  if (tamanho <= 0) throw new ErroChatWhatsApp(400, 'O arquivo está vazio.');
  if (tamanho > TAMANHO_MAXIMO_MIDIA_ENVIO) {
    throw new ErroChatWhatsApp(413, 'O arquivo passa de 16 MB. Envie um arquivo menor ou mande pelo celular.');
  }
  const mime = mimeBase(typeof dados.mime === 'string' ? dados.mime : prefixo?.[1]) || 'application/octet-stream';
  const nome = nomeArquivoSeguro(typeof dados.nome === 'string' ? dados.nome : '', `arquivo.${extensaoMidia(mime, null)}`);
  if (dados.voz === true && !mime.startsWith('audio/')) {
    throw new ErroChatWhatsApp(400, 'A gravação de voz não veio em um formato de áudio. Grave de novo.');
  }
  const modo: ModoEnvioMidia = dados.voz === true
    ? 'voz'
    : ['image/jpeg', 'image/png', 'image/webp'].includes(mime)
      ? 'imagem'
      : mime === 'video/mp4' ? 'video' : 'documento';
  return { base64, mime, nome, tamanho, modo };
}

/**
 * Assinatura das mensagens enviadas pelo Radar: o nome em negrito numa linha e o texto
 * na linha de baixo (`*Pedro Henrique:*\nOlá!`). Sem nome cadastrado, sai sem assinatura.
 */
export function assinarMensagem(nome: string | null | undefined, texto: string): string {
  const limpo = (nome || '').replace(/[*\r\n]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!limpo) return texto;
  return texto ? `*${limpo}:*\n${texto}` : `*${limpo}:*`;
}

/**
 * Status de entrega do WhatsApp (`ack`): -1 falhou, 0 enviando, 1 enviada (✓),
 * 2 entregue (✓✓), 3 lida (✓✓ azul), 4 áudio ou vídeo reproduzido.
 */
export type AckMensagemChat = -1 | 0 | 1 | 2 | 3 | 4;

/** `null` quando o valor não é um status conhecido. */
export function normalizarAck(valor: unknown): AckMensagemChat | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const numero = Number(valor);
  return Number.isInteger(numero) && numero >= -1 && numero <= 4 ? (numero as AckMensagemChat) : null;
}

/**
 * O status só avança (enviada → entregue → lida), porque os eventos podem chegar fora de
 * ordem. A falha (-1) só vale enquanto a mensagem não tinha saído do aparelho.
 */
export function proximoAck(atual: AckMensagemChat | null, novo: AckMensagemChat | null): AckMensagemChat | null {
  if (novo === null) return atual;
  if (atual === null) return novo;
  if (novo === -1) return atual <= 0 ? -1 : atual;
  return novo > atual ? novo : atual;
}

/** Vínculo de um telefone com um contato de cliente do cadastro. */
export interface VinculoClienteChat {
  empresaId: string;
  nomeEmpresa: string;
  contatoNome: string | null;
  /** Cliente em Ongoing, para a tela de Conversas identificar. Ausente quando não é. */
  ongoing?: boolean;
}

/** Usuário do Radar dono do telefone da conversa (ex.: colaborador no número do Treinamento). */
export interface UsuarioRadarChat {
  uid: string;
  nome: string;
}

/** Tipos de mensagem do WhatsApp Web que não são conversa (avisos de sistema, reações etc.). */
const TIPOS_IGNORADOS = new Set([
  'e2e_notification', 'notification', 'notification_template', 'gp2', 'group_notification',
  'protocol', 'call_log', 'ciphertext', 'debug', 'broadcast_notification', 'reaction', 'revoked',
]);

const TIPOS_CHAT: Record<string, TipoMensagemChat> = {
  chat: 'texto',
  image: 'imagem',
  album: 'imagem',
  video: 'video',
  audio: 'audio',
  ptt: 'audio',
  document: 'documento',
  sticker: 'figurinha',
  location: 'localizacao',
  vcard: 'contato',
  multi_vcard: 'contato',
};

/** `null` quando o tipo não deve virar mensagem no chat. */
export function classificarTipoMensagem(tipoWhatsApp: string | undefined): TipoMensagemChat | null {
  if (!tipoWhatsApp || TIPOS_IGNORADOS.has(tipoWhatsApp)) return null;
  return TIPOS_CHAT[tipoWhatsApp] ?? 'outro';
}

const ROTULO_MIDIA: Record<Exclude<TipoMensagemChat, 'texto'>, string> = {
  imagem: '📷 Imagem',
  video: '🎬 Vídeo',
  audio: '🎤 Áudio',
  documento: '📄 Documento',
  figurinha: '🏷️ Figurinha',
  localizacao: '📍 Localização',
  contato: '👤 Contato',
  outro: 'Mensagem não suportada',
};

/** Texto curto para a lista de conversas. */
export function previaMensagem(tipo: TipoMensagemChat, texto: string): string {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  if (tipo === 'texto') return limpo.slice(0, 120);
  const rotulo = ROTULO_MIDIA[tipo];
  return (limpo ? `${rotulo}: ${limpo}` : rotulo).slice(0, 120);
}

/**
 * Só conversas individuais entram no chat: grupos, status, canais e listas de transmissão
 * são sempre ignorados, em qualquer ambiente.
 */
export function ehConversaIndividual(conversaId: string | undefined): conversaId is string {
  if (!conversaId) return false;
  if (conversaId === 'status@broadcast') return false;
  return conversaId.endsWith('@c.us') || conversaId.endsWith('@lid');
}

/** Telefone (só dígitos) embutido num identificador `...@c.us`; `null` para `@lid`. */
export function telefoneDoIdConversa(conversaId: string): string | null {
  if (!conversaId.endsWith('@c.us')) return null;
  const digitos = conversaId.slice(0, -'@c.us'.length).replace(/\D/g, '');
  return digitos || null;
}

/**
 * Chave de comparação de telefones. Para números do Brasil usa DDD + 8 últimos dígitos,
 * o que torna equivalentes "86 9 8102-0204", "558681020204" e "5586981020204" (o WhatsApp
 * ainda identifica contas antigas sem o 9). Outros países usam todos os dígitos.
 */
export function chaveTelefone(bruto: string | null | undefined): string | null {
  if (!bruto) return null;
  let digitos = String(bruto).replace(/\D/g, '').replace(/^0+/, '');
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) {
    digitos = digitos.slice(2);
  }
  if (digitos.length === 10 || digitos.length === 11) {
    return `55${digitos.slice(0, 2)}${digitos.slice(-8)}`;
  }
  return digitos.length >= 8 ? `+${digitos}` : null;
}

interface EmpresaComTelefones {
  id: string;
  nomeEmpresa?: string;
  isOngoing?: boolean;
  telefone?: string;
  contatos?: { nome?: string; telefone?: string; telefones?: string[] }[];
}

interface UsuarioComTelefone {
  id: string;
  nome?: string;
  email?: string;
  telefone?: string;
  /** Conta desativada: o telefone deixa de identificar a pessoa. */
  inativo?: boolean;
}

/**
 * Índice telefone → clientes (cadastro de empresas) e telefone → usuário do Radar (campo
 * `telefone` do cadastro de usuários), para a conversa ser reconhecida sem nomear à mão.
 */
export class IndiceTelefonesClientes {
  private readonly mapa = new Map<string, VinculoClienteChat[]>();
  private readonly usuarios = new Map<string, UsuarioRadarChat>();

  constructor(empresas: EmpresaComTelefones[], usuarios: UsuarioComTelefone[] = []) {
    for (const usuario of usuarios) {
      const chave = chaveTelefone(usuario.telefone);
      const nome = (typeof usuario.nome === 'string' && usuario.nome.trim()) || (typeof usuario.email === 'string' && usuario.email.trim()) || '';
      // Dois usuários com o mesmo telefone: fica o primeiro (a ordem do banco é estável por id).
      if (chave && nome && usuario.inativo !== true && !this.usuarios.has(chave)) this.usuarios.set(chave, { uid: usuario.id, nome });
    }
    for (const empresa of empresas) {
      const nomeEmpresa = (empresa.nomeEmpresa || '').trim() || 'Cliente sem nome';
      const ongoing = empresa.isOngoing === true ? { ongoing: true } : {};
      const adicionar = (telefone: string | undefined, contatoNome: string | null) => {
        const chave = chaveTelefone(telefone);
        if (!chave) return;
        const lista = this.mapa.get(chave) ?? [];
        if (lista.some((v) => v.empresaId === empresa.id && v.contatoNome === contatoNome)) return;
        lista.push({ empresaId: empresa.id, nomeEmpresa, contatoNome, ...ongoing });
        this.mapa.set(chave, lista);
      };
      for (const contato of empresa.contatos ?? []) {
        const nome = contato.nome?.trim() || null;
        const telefones = contato.telefones?.length ? contato.telefones : [contato.telefone];
        for (const telefone of telefones) adicionar(telefone, nome);
      }
      adicionar(empresa.telefone, null);
    }
    // Contato com nome vem antes do telefone genérico do cadastro.
    for (const lista of this.mapa.values()) {
      lista.sort((a, b) => Number(b.contatoNome !== null) - Number(a.contatoNome !== null));
    }
  }

  vinculos(telefone: string | null | undefined): VinculoClienteChat[] {
    const chave = chaveTelefone(telefone);
    return chave ? [...(this.mapa.get(chave) ?? [])] : [];
  }

  usuario(telefone: string | null | undefined): UsuarioRadarChat | null {
    const chave = chaveTelefone(telefone);
    const usuario = chave ? this.usuarios.get(chave) : undefined;
    return usuario ? { ...usuario } : null;
  }
}

/** Limite do texto enviado pelo Radar (o WhatsApp aceita bem mais, mas o chat é para respostas curtas). */
export const TAMANHO_MAXIMO_MENSAGEM_CHAT = 4096;

export function validarTextoEnvio(texto: unknown): string {
  if (typeof texto !== 'string' || !texto.trim()) {
    throw new ErroChatWhatsApp(400, 'Digite a mensagem antes de enviar.');
  }
  if (texto.length > TAMANHO_MAXIMO_MENSAGEM_CHAT) {
    throw new ErroChatWhatsApp(400, `A mensagem passou de ${TAMANHO_MAXIMO_MENSAGEM_CHAT} caracteres. Divida em partes menores.`);
  }
  return texto.replace(/\s+$/, '');
}

/** O WhatsApp só deixa editar uma mensagem até 15 minutos depois do envio. */
export const PRAZO_EDICAO_MS = 15 * 60 * 1000;
/** Apagar para todos vale até cerca de 2 dias e 12 horas depois do envio. */
export const PRAZO_APAGAR_PARA_TODOS_MS = 60 * 60 * 60 * 1000;
/** Destinos por encaminhamento (o WhatsApp limita a 5 conversas por vez). */
export const MAXIMO_DESTINOS_ENCAMINHAR = 5;
/** Prévia da lista quando a última mensagem foi apagada para todos. */
export const PREVIA_MENSAGEM_APAGADA = '🚫 Mensagem apagada';

const TIPOS_EDITAVEIS: ReadonlySet<TipoMensagemChat> = new Set(['texto', 'imagem', 'video', 'documento']);

/** O que as regras de editar e apagar precisam saber da mensagem gravada. */
export interface MensagemAcaoAutor {
  deMim: boolean;
  tipo: TipoMensagemChat;
  enviadaEm: number;
  enviadoPorUid: string | null;
  apagadaEm: number | null;
}

/**
 * Só quem enviou a mensagem pelo Radar pode editá-la ou apagá-la, dentro do prazo do
 * WhatsApp. Mensagens enviadas pelo celular ou por outro sistema não têm autor no Radar.
 */
export function verificarAcaoDoAutor(
  mensagem: MensagemAcaoAutor,
  uid: string,
  acao: 'editar' | 'apagar',
  agora = Date.now(),
): void {
  if (!mensagem.deMim || !mensagem.enviadoPorUid) {
    throw new ErroChatWhatsApp(403, acao === 'editar'
      ? 'Só dá para editar mensagens enviadas por você pelo Radar.'
      : 'Só dá para apagar mensagens enviadas por você pelo Radar.');
  }
  if (mensagem.enviadoPorUid !== uid) {
    throw new ErroChatWhatsApp(403, acao === 'editar'
      ? 'Só quem enviou a mensagem pode editá-la.'
      : 'Só quem enviou a mensagem pode apagá-la.');
  }
  if (mensagem.apagadaEm !== null) {
    throw new ErroChatWhatsApp(400, 'Esta mensagem já foi apagada.');
  }
  if (acao === 'editar') {
    if (!TIPOS_EDITAVEIS.has(mensagem.tipo)) {
      throw new ErroChatWhatsApp(400, 'O WhatsApp só permite editar textos e legendas.');
    }
    if (agora - mensagem.enviadaEm > PRAZO_EDICAO_MS) {
      throw new ErroChatWhatsApp(400, 'O WhatsApp só permite editar até 15 minutos depois do envio.');
    }
  } else if (agora - mensagem.enviadaEm > PRAZO_APAGAR_PARA_TODOS_MS) {
    throw new ErroChatWhatsApp(400, 'O prazo do WhatsApp para apagar para todos já passou (cerca de 2 dias e meio).');
  }
}

/** Conversas de destino do encaminhamento: de 1 a 5, sem repetição. */
export function validarDestinosEncaminhar(entrada: unknown): string[] {
  const lista = Array.isArray(entrada) ? entrada : [];
  const destinos = [...new Set(lista.filter((d): d is string => typeof d === 'string' && d.trim() !== '').map((d) => d.trim()))];
  if (destinos.length === 0) throw new ErroChatWhatsApp(400, 'Escolha ao menos uma conversa para encaminhar.');
  if (destinos.length > MAXIMO_DESTINOS_ENCAMINHAR) {
    throw new ErroChatWhatsApp(400, `Encaminhe para no máximo ${MAXIMO_DESTINOS_ENCAMINHAR} conversas por vez.`);
  }
  return destinos;
}

/**
 * Telefone digitado para iniciar uma conversa, só com dígitos e com DDI. Números do Brasil
 * podem vir sem o 55 (DDD + número, com ou sem o 9).
 */
export function normalizarTelefoneNovaConversa(entrada: unknown): string {
  const texto = typeof entrada === 'string' ? entrada.trim() : '';
  const digitos = texto.replace(/\D/g, '').replace(/^0+/, '');
  // Sem "+", número de 10 dígitos (DDD + fixo) ou de 11 com o 9 do celular é brasileiro.
  // Com "+", vale como digitado: o código do país já veio (ex.: +1 415 555 2671).
  const brasileiroSemDdi = !texto.startsWith('+')
    && (digitos.length === 10 || (digitos.length === 11 && digitos[2] === '9'));
  const comDdi = brasileiroSemDdi ? `55${digitos}` : digitos;
  const brasil = comDdi.startsWith('55');
  if ((brasil && comDdi.length !== 12 && comDdi.length !== 13) || comDdi.length < 10 || comDdi.length > 15) {
    throw new ErroChatWhatsApp(400, 'Telefone inválido. Use DDD e número, por exemplo (86) 98102-0204, ou o código do país para números de fora.');
  }
  return comDdi;
}

/** Autor da reação feita pelo número do Radar (as do contato usam o id dele no WhatsApp). */
export const AUTOR_REACAO_NUMERO = 'eu';

/**
 * Emoji de reação: um único emoji (com tons de pele e combinações), ou vazio para tirar.
 * Texto comum é recusado, porque o WhatsApp só aceita emoji.
 */
export function validarEmojiReacao(entrada: unknown): string {
  if (entrada === '' || entrada === null) return '';
  const emoji = typeof entrada === 'string' ? entrada.trim() : '';
  const segmentos = emoji ? [...new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }).segment(emoji)] : [];
  if (segmentos.length !== 1 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(emoji) || emoji.length > 32) {
    throw new ErroChatWhatsApp(400, 'Escolha um emoji para reagir.');
  }
  return emoji;
}

export class ErroChatWhatsApp extends Error {
  constructor(public readonly status: 400 | 403 | 404 | 409 | 410 | 413 | 503, message: string) { super(message); }
}

// ---------------------------------------------------------------- fotos de perfil

/** Por quanto tempo a foto (ou a falta dela) guardada vale antes de perguntar de novo ao WhatsApp. */
export const VALIDADE_FOTO_PERFIL_MS = 24 * 60 * 60 * 1000;
/** Fotos de perfil do WhatsApp têm dezenas de KB; acima disso algo está errado. */
export const TAMANHO_MAXIMO_FOTO_PERFIL = 2 * 1024 * 1024;

/**
 * Tipo da imagem pelo conteúdo (não pelo que o servidor diz): só JPEG, PNG e WebP são
 * servidos como foto. `null` para qualquer outra coisa.
 */
export function tipoImagemFotoPerfil(dados: Buffer): string | null {
  if (dados.length < 12 || dados.length > TAMANHO_MAXIMO_FOTO_PERFIL) return null;
  if (dados[0] === 0xff && dados[1] === 0xd8 && dados[2] === 0xff) return 'image/jpeg';
  if (dados.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (dados.toString('latin1', 0, 4) === 'RIFF' && dados.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
