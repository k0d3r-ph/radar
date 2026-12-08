import type { ImagemMaterial } from '../materiaisChat.js';

/** Capa automática de um material com link de vídeo (thumbnail do YouTube). */
export interface BuscadorCapaVideo {
  /**
   * `null` quando o link não tem capa automática (não é vídeo do YouTube). Vídeo sem capa ou
   * falha de rede lançam ErroChatWhatsApp com a mensagem para a tela.
   */
  capa(link: string): Promise<ImagemMaterial | null>;
}
