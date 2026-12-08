import type { BuscadorCapaVideo } from '../../domain/interfaces/BuscadorCapaVideo.js';
import {
  TAMANHO_MAXIMO_IMAGEM_MATERIAL,
  enderecosCapaYoutube,
  idVideoYoutube,
  validarImagemMaterial,
  type ImagemMaterial,
} from '../../domain/materiaisChat.js';
import { ErroChatWhatsApp } from '../../domain/whatsappChat.js';

type Buscar = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Thumbnail do YouTube como capa dos Drops: tenta a maior (maxresdefault, nem todo vídeo tem) e
 * depois a padrão (hqdefault). Só acessa i.ytimg.com, com o código do vídeo já validado.
 */
export class CapaVideoYoutube implements BuscadorCapaVideo {
  constructor(
    private readonly buscar: Buscar = (url, init) => fetch(url, init),
    private readonly tempoLimiteMs = 10_000,
  ) {}

  async capa(link: string): Promise<ImagemMaterial | null> {
    const id = idVideoYoutube(link);
    if (!id) return null;
    for (const endereco of enderecosCapaYoutube(id)) {
      let resposta: Response;
      try {
        resposta = await this.buscar(endereco, { redirect: 'error', signal: AbortSignal.timeout(this.tempoLimiteMs) });
      } catch {
        throw new ErroChatWhatsApp(503, 'Não foi possível buscar a capa do vídeo agora. Tente de novo ou escolha uma imagem.');
      }
      if (resposta.status === 404) continue;
      if (!resposta.ok) {
        throw new ErroChatWhatsApp(503, 'Não foi possível buscar a capa do vídeo agora. Tente de novo ou escolha uma imagem.');
      }
      const tamanho = Number(resposta.headers.get('content-length'));
      if (tamanho > TAMANHO_MAXIMO_IMAGEM_MATERIAL) continue;
      return validarImagemMaterial(Buffer.from(await resposta.arrayBuffer()).toString('base64'));
    }
    throw new ErroChatWhatsApp(400, 'Não encontrei a capa deste vídeo no YouTube. Confira o link ou escolha uma imagem.');
  }
}
