import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ConversorAudioVoz } from '../../domain/interfaces/ConversorAudioVoz.js';
import { ErroChatWhatsApp, extensaoMidia } from '../../domain/whatsappChat.js';

const TEMPO_LIMITE_MS = 60_000;

/**
 * Converte a gravação do navegador para OGG/Opus mono com o ffmpeg do sistema (`FFMPEG_PATH`
 * ou `ffmpeg` no PATH; no Docker vem do apt). Usa arquivos temporários em vez de pipe porque
 * o MP4 gravado pelo Safari guarda o índice no fim e não pode ser lido em fluxo.
 */
export class ConversorAudioFfmpeg implements ConversorAudioVoz {
  constructor(private readonly executavel = process.env.FFMPEG_PATH?.trim() || 'ffmpeg') {}

  async paraVoz(audio: Buffer, mime: string): Promise<Buffer> {
    const pasta = await mkdtemp(path.join(tmpdir(), 'radar-voz-'));
    const entrada = path.join(pasta, `entrada.${extensaoMidia(mime, null)}`);
    const saida = path.join(pasta, 'voz.ogg');
    try {
      await writeFile(entrada, audio);
      await this.executar([
        '-hide_banner', '-loglevel', 'error', '-y', '-i', entrada,
        '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '32k', '-application', 'voip',
        saida,
      ]);
      return await readFile(saida);
    } finally {
      await rm(pasta, { recursive: true, force: true }).catch(() => {});
    }
  }

  private executar(argumentos: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const processo = spawn(this.executavel, argumentos, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
      let erro = '';
      processo.stderr.on('data', (parte: Buffer) => { if (erro.length < 2000) erro += parte.toString(); });
      const timer = setTimeout(() => processo.kill('SIGKILL'), TEMPO_LIMITE_MS);
      processo.on('error', (falha: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        reject(falha.code === 'ENOENT'
          ? new ErroChatWhatsApp(503, 'O envio de áudio não está disponível neste servidor (ffmpeg não instalado). Avise o administrador.')
          : falha);
      });
      processo.on('close', (codigo, sinal) => {
        clearTimeout(timer);
        if (codigo === 0) return resolve();
        console.warn('[Chat WhatsApp] Falha ao converter áudio:', sinal ?? codigo, erro.trim());
        reject(new ErroChatWhatsApp(400, 'Não foi possível converter a gravação para o WhatsApp. Grave de novo.'));
      });
    });
  }
}
