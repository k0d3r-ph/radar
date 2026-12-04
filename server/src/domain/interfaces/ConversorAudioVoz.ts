/** Converte um áudio gravado no navegador (WebM, MP4, OGG…) para OGG/Opus, o formato das mensagens de voz do WhatsApp. */
export interface ConversorAudioVoz {
  paraVoz(audio: Buffer, mime: string): Promise<Buffer>;
}
