/** Onde ficam os arquivos do chat (imagens, áudios, documentos). Ver server/WHATSAPP_CHAT.md. */
export interface ArmazenamentoMidiaChat {
  /** Grava e devolve o nome do arquivo (relativo ao armazenamento). */
  salvar(mensagemId: string, dados: Buffer, extensao: string): Promise<string>;
  /** `null` quando o arquivo não existe mais. */
  ler(arquivo: string): Promise<Buffer | null>;
  remover(arquivo: string): Promise<void>;
}
