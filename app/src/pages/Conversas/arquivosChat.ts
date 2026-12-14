import { baixarMidiaChat } from "../../services/conversasWhatsApp";
import { tocadorAudio } from "./tocadorAudio";

/**
 * Endereços locais (blob:) dos arquivos já baixados nesta aba. Limitado para não acumular
 * memória: os mais antigos são liberados e baixados de novo se voltarem à tela.
 */
const cacheArquivos = new Map<string, string>();
const LIMITE_CACHE = 60;

export function arquivoEmCache(mensagemId: string): string | null {
  return cacheArquivos.get(mensagemId) ?? null;
}

export function guardarNoCache(mensagemId: string, blob: Blob): string {
  const url = URL.createObjectURL(blob);
  cacheArquivos.set(mensagemId, url);
  while (cacheArquivos.size > LIMITE_CACHE) {
    const [maisAntigo, urlAntiga] = cacheArquivos.entries().next().value as [string, string];
    cacheArquivos.delete(maisAntigo);
    // O áudio que está tocando (talvez de outra conversa) continua válido.
    if (urlAntiga !== tocadorAudio.urlEmUso()) URL.revokeObjectURL(urlAntiga);
  }
  return url;
}

/** Endereço do arquivo da mensagem: o do cache ou, se não houver, baixado agora. */
export async function obterArquivo(mensagemId: string): Promise<string> {
  return arquivoEmCache(mensagemId) ?? guardarNoCache(mensagemId, await baixarMidiaChat(mensagemId));
}
