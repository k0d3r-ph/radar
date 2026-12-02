import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ArmazenamentoMidiaChat, FotoPerfilGuardada } from '../../domain/interfaces/ArmazenamentoMidiaChat.js';

/** Só nomes gerados por `salvar` são aceitos: impede ler ou apagar fora da pasta. */
const FORMATO_ARQUIVO = /^[a-f0-9]{2}\/[a-f0-9]{40}\.[a-z0-9]{1,8}$/;

/**
 * Arquivos do chat numa pasta do bot (`WHATSAPP_MIDIA_DIR`, volume próprio no Docker).
 * O nome vem do hash do id da mensagem, então o mesmo arquivo nunca é gravado duas vezes
 * com nomes diferentes e nada do conteúdo ou do contato aparece no caminho.
 *
 * Fotos de perfil ficam em `fotos/`, uma por conversa (nome pelo hash do id): `<hash>.foto`
 * com a imagem ou `<hash>.sem` quando o contato não tem foto visível. A data do arquivo diz
 * quando o WhatsApp foi consultado.
 */
export class ArmazenamentoMidiaDisco implements ArmazenamentoMidiaChat {
  constructor(private readonly pasta: string) {}

  private caminho(arquivo: string): string {
    if (!FORMATO_ARQUIVO.test(arquivo)) throw new Error('Nome de arquivo do chat inválido.');
    return path.join(this.pasta, arquivo);
  }

  private caminhosFoto(conversaId: string): { foto: string; sem: string } {
    const hash = createHash('sha256').update(`foto:${conversaId}`).digest('hex').slice(0, 40);
    const base = path.join(this.pasta, 'fotos', hash);
    return { foto: `${base}.foto`, sem: `${base}.sem` };
  }

  /** Grava num temporário e renomeia: quem lê nunca vê um arquivo pela metade. */
  private async gravarAtomico(destino: string, dados: Buffer): Promise<void> {
    await fs.mkdir(path.dirname(destino), { recursive: true });
    const temporario = `${destino}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporario, dados);
      await fs.rename(temporario, destino);
    } catch (erro) {
      await fs.rm(temporario, { force: true }).catch(() => undefined);
      throw erro;
    }
  }

  async lerFotoPerfil(conversaId: string): Promise<FotoPerfilGuardada | null> {
    const { foto, sem } = this.caminhosFoto(conversaId);
    for (const [caminho, comFoto] of [[foto, true], [sem, false]] as const) {
      try {
        const { mtimeMs } = await fs.stat(caminho);
        return { dados: comFoto ? await fs.readFile(caminho) : null, conferidaEm: mtimeMs };
      } catch (erro) {
        if ((erro as NodeJS.ErrnoException).code !== 'ENOENT') throw erro;
      }
    }
    return null;
  }

  async salvarFotoPerfil(conversaId: string, dados: Buffer | null): Promise<void> {
    const { foto, sem } = this.caminhosFoto(conversaId);
    await this.gravarAtomico(dados ? foto : sem, dados ?? Buffer.alloc(0));
    await fs.rm(dados ? sem : foto, { force: true });
  }

  async salvar(mensagemId: string, dados: Buffer, extensao: string): Promise<string> {
    const hash = createHash('sha256').update(mensagemId).digest('hex').slice(0, 40);
    const ext = /^[a-z0-9]{1,8}$/.test(extensao) ? extensao : 'bin';
    const arquivo = `${hash.slice(0, 2)}/${hash}.${ext}`;
    await this.gravarAtomico(this.caminho(arquivo), dados);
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
