/**
 * Materiais do chat: imagens de apoio organizadas em seções, que a equipe envia ao cliente
 * pela tela Conversas. Um material com link (ex.: vídeo dos Drops) mostra a imagem só como
 * capa na lista: ao ser escolhido, o link vai para o campo de mensagem. Ver server/WHATSAPP_CHAT.md.
 */
import { ErroChatWhatsApp } from './whatsappChat.js';

export const TAMANHO_MAXIMO_NOME_SECAO = 60;
export const TAMANHO_MAXIMO_TITULO_MATERIAL = 120;
/** Imagens maiores ficam pesadas para o celular do cliente; o WhatsApp recomprime de qualquer forma. */
export const TAMANHO_MAXIMO_IMAGEM_MATERIAL = 8 * 1024 * 1024;
export const TAMANHO_MAXIMO_LINK_MATERIAL = 500;

export interface ItemMaterial {
  id: string;
  secaoId: string;
  titulo: string;
  /** Com link, a imagem é só a capa: quem escolhe o material recebe o link no campo de mensagem. */
  link: string | null;
  mime: string;
  tamanho: number;
  ordem: number;
  atualizadoEm: number;
  atualizadoPorNome: string | null;
}

export interface SecaoMaterial {
  id: string;
  nome: string;
  ordem: number;
  itens: ItemMaterial[];
}

export interface ImagemMaterial {
  dados: Buffer;
  mime: string;
}

/** Tipo real da imagem pelos primeiros bytes (não confia no que a tela informa). */
export function tipoImagemMaterial(dados: Buffer): string | null {
  if (dados.length < 12) return null;
  if (dados[0] === 0xff && dados[1] === 0xd8 && dados[2] === 0xff) return 'image/jpeg';
  if (dados.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (dados.toString('latin1', 0, 4) === 'RIFF' && dados.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export const EXTENSAO_IMAGEM_MATERIAL: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function textoLimpo(valor: unknown): string {
  return typeof valor === 'string' ? valor.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
}

export function validarNomeSecao(valor: unknown): string {
  const nome = textoLimpo(valor);
  if (!nome) throw new ErroChatWhatsApp(400, 'Dê um nome para a seção.');
  if (nome.length > TAMANHO_MAXIMO_NOME_SECAO) {
    throw new ErroChatWhatsApp(400, `O nome da seção pode ter até ${TAMANHO_MAXIMO_NOME_SECAO} caracteres.`);
  }
  return nome;
}

export function validarTituloMaterial(valor: unknown): string {
  const titulo = textoLimpo(valor);
  if (!titulo) throw new ErroChatWhatsApp(400, 'Dê um título para a imagem.');
  if (titulo.length > TAMANHO_MAXIMO_TITULO_MATERIAL) {
    throw new ErroChatWhatsApp(400, `O título pode ter até ${TAMANHO_MAXIMO_TITULO_MATERIAL} caracteres.`);
  }
  return titulo;
}

/** Link opcional do material: vazio ou `null` remove; só endereços http(s) completos. */
export function validarLinkMaterial(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== 'string') throw new ErroChatWhatsApp(400, 'Informe o link como texto.');
  const link = valor.trim();
  if (!link) return null;
  if (link.length > TAMANHO_MAXIMO_LINK_MATERIAL) {
    throw new ErroChatWhatsApp(400, `O link pode ter até ${TAMANHO_MAXIMO_LINK_MATERIAL} caracteres.`);
  }
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new ErroChatWhatsApp(400, 'Informe o link completo, começando com https://');
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || /\s/.test(link)) {
    throw new ErroChatWhatsApp(400, 'Informe o link completo, começando com https://');
  }
  return link;
}

const HOSTS_YOUTUBE = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be']);
const ID_VIDEO_YOUTUBE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Código do vídeo (11 caracteres) de um link do YouTube: watch?v=, youtu.be/, shorts/, embed/ e
 * live/. `null` para outros sites ou links sem vídeo.
 */
export function idVideoYoutube(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (!HOSTS_YOUTUBE.has(url.hostname.toLowerCase())) return null;
  const partes = url.pathname.split('/').filter(Boolean);
  const id = url.hostname.toLowerCase().endsWith('youtu.be')
    ? partes[0]
    : partes[0] === 'watch'
      ? url.searchParams.get('v')
      : ['shorts', 'embed', 'live', 'v'].includes(partes[0] ?? '') ? partes[1] : null;
  return id && ID_VIDEO_YOUTUBE.test(id) ? id : null;
}

/**
 * Endereços da capa (thumbnail) do vídeo, da maior para a menor. Sempre no servidor de imagens
 * do YouTube, montados só com o código validado: o link digitado nunca é acessado pelo servidor.
 */
export function enderecosCapaYoutube(id: string): string[] {
  if (!ID_VIDEO_YOUTUBE.test(id)) return [];
  return ['maxresdefault', 'hqdefault'].map((tamanho) => `https://i.ytimg.com/vi/${id}/${tamanho}.jpg`);
}

/** Imagem enviada pela tela em base64 (com ou sem o prefixo `data:`). Só JPEG, PNG e WEBP. */
export function validarImagemMaterial(valor: unknown): ImagemMaterial {
  let base64 = typeof valor === 'string' ? valor.trim() : '';
  const prefixo = /^data:[^,]*,/.exec(base64);
  if (prefixo) base64 = base64.slice(prefixo[0].length);
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new ErroChatWhatsApp(400, 'Escolha uma imagem.');
  const dados = Buffer.from(base64, 'base64');
  if (dados.length > TAMANHO_MAXIMO_IMAGEM_MATERIAL) {
    throw new ErroChatWhatsApp(413, 'A imagem passa de 8 MB. Reduza o tamanho antes de enviar.');
  }
  const mime = tipoImagemMaterial(dados);
  if (!mime) throw new ErroChatWhatsApp(400, 'Use uma imagem JPG, PNG ou WEBP.');
  return { dados, mime };
}

/** Lista de ids para reordenar: sem repetição e com exatamente os ids existentes. */
export function validarNovaOrdem(valor: unknown, existentes: string[]): string[] {
  const ids = Array.isArray(valor) ? valor.filter((v): v is string => typeof v === 'string') : [];
  const unicos = new Set(ids);
  const atuais = new Set(existentes);
  if (ids.length !== unicos.size || unicos.size !== atuais.size || [...unicos].some((id) => !atuais.has(id))) {
    throw new ErroChatWhatsApp(409, 'A lista mudou enquanto você reorganizava. Recarregue os materiais e tente de novo.');
  }
  return ids;
}
