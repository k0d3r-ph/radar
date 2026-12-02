/** Foto de perfil guardada. `dados: null`: o WhatsApp foi consultado e o contato não tem foto visível. */
export interface FotoPerfilGuardada {
  dados: Buffer | null;
  /** Quando o WhatsApp foi consultado (ms). */
  conferidaEm: number;
}

/** Onde ficam os arquivos do chat (imagens, áudios, documentos). Ver server/WHATSAPP_CHAT.md. */
export interface ArmazenamentoMidiaChat {
  /** Grava e devolve o nome do arquivo (relativo ao armazenamento). */
  salvar(mensagemId: string, dados: Buffer, extensao: string): Promise<string>;
  /** `null` quando o arquivo não existe mais. */
  ler(arquivo: string): Promise<Buffer | null>;
  remover(arquivo: string): Promise<void>;
  /** `null` quando a foto da conversa nunca foi consultada. */
  lerFotoPerfil(conversaId: string): Promise<FotoPerfilGuardada | null>;
  /** Guarda a foto atual; `null` registra que o contato não tem foto visível. */
  salvarFotoPerfil(conversaId: string, dados: Buffer | null): Promise<void>;
}
