import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ArmazenamentoMidiaChat } from '../../domain/interfaces/ArmazenamentoMidiaChat.js';

/** Só nomes gerados por `salvar` são aceitos: impede ler ou apagar fora da pasta. */
const FORMATO_ARQUIVO = /^[a-f0-9]{2}\/[a-f0-9]{40}\.[a-z0-9]{1,8}$/;

/**
 * Arquivos do chat numa pasta do bot (`WHATSAPP_MIDIA_DIR`, volume próprio no Docker).
 * O nome vem do hash do id da mensagem, então o mesmo arquivo nunca é gravado duas vezes
 * com nomes diferentes e nada do conteúdo ou do contato aparece no caminho.
 */
export class ArmazenamentoMidiaDisco implements ArmazenamentoMidiaChat {
  constructor(private readonly pasta: string) {}

  private caminho(arquivo: string): string {
    if (!FORMATO_ARQUIVO.test(arquivo)) throw new Error('Nome de arquivo do chat inválido.');
    return path.join(this.pasta, arquivo);
  }

  async salvar(mensagemId: string, dados: Buffer, extensao: string): Promise<string> {
    const hash = createHash('sha256').update(mensagemId).digest('hex').slice(0, 40);
    const ext = /^[a-z0-9]{1,8}$/.test(extensao) ? extensao : 'bin';
    const arquivo = `${hash.slice(0, 2)}/${hash}.${ext}`;
    const destino = this.caminho(arquivo);
    await fs.mkdir(path.dirname(destino), { recursive: true });
    // Grava num temporário e renomeia: quem lê nunca vê um arquivo pela metade.
    const temporario = `${destino}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporario, dados);
      await fs.rename(temporario, destino);
    } catch (erro) {
      await fs.rm(temporario, { force: true }).catch(() => undefined);
      throw erro;
    }
    return arquivo;
  }

  async ler(arquivo: string): Promise<Buffer | null> {
    try {
      return await fs.readFile(this.caminho(arquivo));
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw erro;
    }
  }

  async remover(arquivo: string): Promise<void> {
    await fs.rm(this.caminho(arquivo), { force: true });
  }
}
