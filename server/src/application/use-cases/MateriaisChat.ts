import type { AutorEnvioChat, MensagemChatRegistro } from '../../domain/interfaces/RepositorioChatWhatsApp.js';
import type { BuscadorCapaVideo } from '../../domain/interfaces/BuscadorCapaVideo.js';
import type { RepositorioMateriais } from '../../domain/interfaces/RepositorioMateriais.js';
import {
  EXTENSAO_IMAGEM_MATERIAL,
  validarImagemMaterial,
  validarLinkMaterial,
  validarNomeSecao,
  validarTituloMaterial,
  type ImagemMaterial,
  type ItemMaterial,
  type SecaoMaterial,
} from '../../domain/materiaisChat.js';
import { ErroChatWhatsApp, nomeArquivoSeguro } from '../../domain/whatsappChat.js';

/** Quantas imagens podem ir de uma vez: mais que isso vira uma enxurrada no celular do cliente. */
export const MAXIMO_MATERIAIS_POR_ENVIO = 10;

/** O envio reaproveita o do chat (assinatura, citação, cópia guardada e aviso à tela). */
export interface EnviadorMidiaChat {
  enviarMidia(conversaId: string, arquivo: unknown, legenda: unknown, autor: AutorEnvioChat): Promise<MensagemChatRegistro>;
}

export interface ResultadoEnvioMateriais {
  enviadas: MensagemChatRegistro[];
  /** Imagens que não saíram (a primeira falha interrompe as seguintes, para não embaralhar a ordem). */
  naoEnviadas: string[];
  erro: string | null;
}

/** Materiais do chat: seções de imagens de apoio, editadas pela equipe e enviadas pela tela Conversas. */
export class MateriaisChat {
  constructor(
    private readonly repositorio: RepositorioMateriais,
    private readonly chat: EnviadorMidiaChat,
    /** Capa automática de um Drop sem imagem (thumbnail do YouTube). */
    private readonly capas?: BuscadorCapaVideo,
  ) {}

  listar(): Promise<SecaoMaterial[]> {
    return this.repositorio.listar();
  }

  async imagem(itemId: string): Promise<ImagemMaterial> {
    const imagem = await this.repositorio.imagem(itemId);
    if (!imagem) throw new ErroChatWhatsApp(404, 'Esta imagem não existe mais nos materiais.');
    return { dados: imagem.dados, mime: imagem.mime };
  }

  criarSecao(nome: unknown): Promise<SecaoMaterial> {
    return this.repositorio.criarSecao(validarNomeSecao(nome));
  }

  async renomearSecao(id: string, nome: unknown): Promise<SecaoMaterial> {
    const secao = await this.repositorio.renomearSecao(id, validarNomeSecao(nome));
    if (!secao) throw new ErroChatWhatsApp(404, 'Esta seção não existe mais. Recarregue os materiais.');
    return secao;
  }

  async excluirSecao(id: string): Promise<number> {
    const apagadas = await this.repositorio.excluirSecao(id);
    if (apagadas === null) throw new ErroChatWhatsApp(404, 'Esta seção não existe mais. Recarregue os materiais.');
    return apagadas;
  }

  ordenarSecoes(ids: unknown): Promise<void> {
    return this.repositorio.ordenarSecoes(ids);
  }

  async adicionarImagem(
    secaoId: unknown,
    titulo: unknown,
    imagem: unknown,
    autorNome: string | null,
    link?: unknown,
  ): Promise<ItemMaterial> {
    const tituloValido = validarTituloMaterial(titulo);
    const linkValido = validarLinkMaterial(link);
    const imagemValida = await this.imagemOuCapa(imagem, linkValido);
    const item = typeof secaoId === 'string'
      ? await this.repositorio.criarItem(secaoId, tituloValido, imagemValida, autorNome, linkValido)
      : null;
    if (!item) throw new ErroChatWhatsApp(404, 'A seção escolhida não existe mais. Recarregue os materiais.');
    return item;
  }

  /** Sem imagem, um material com link de vídeo do YouTube usa a thumbnail do vídeo como capa. */
  private async imagemOuCapa(imagem: unknown, link: string | null): Promise<ImagemMaterial> {
    const semImagem = imagem === undefined || imagem === null || (typeof imagem === 'string' && !imagem.trim());
    if (!semImagem || !link) return validarImagemMaterial(imagem);
    const capa = this.capas ? await this.capas.capa(link) : null;
    if (!capa) {
      throw new ErroChatWhatsApp(400, 'Este link não tem capa automática (só vídeos do YouTube têm). Escolha uma imagem para a capa.');
    }
    return capa;
  }

  async alterarItem(
    id: string,
    dados: { titulo?: unknown; secaoId?: unknown; imagem?: unknown; link?: unknown },
    autorNome: string | null,
  ): Promise<ItemMaterial> {
    const alteracao = {
      ...(dados.titulo !== undefined ? { titulo: validarTituloMaterial(dados.titulo) } : {}),
      ...(dados.secaoId !== undefined ? { secaoId: typeof dados.secaoId === 'string' ? dados.secaoId : '' } : {}),
      ...(dados.imagem !== undefined ? { imagem: validarImagemMaterial(dados.imagem) } : {}),
      ...(dados.link !== undefined ? { link: validarLinkMaterial(dados.link) } : {}),
    };
    if (Object.keys(alteracao).length === 0) throw new ErroChatWhatsApp(400, 'Nada para alterar.');
    const item = await this.repositorio.alterarItem(id, alteracao, autorNome);
    if (!item) throw new ErroChatWhatsApp(404, 'A imagem ou a seção de destino não existe mais. Recarregue os materiais.');
    return item;
  }

  async excluirItem(id: string): Promise<void> {
    if (!(await this.repositorio.excluirItem(id))) {
      throw new ErroChatWhatsApp(404, 'Esta imagem não existe mais nos materiais.');
    }
  }

  async ordenarItens(secaoId: string, ids: unknown): Promise<void> {
    if (!(await this.repositorio.ordenarItens(secaoId, ids))) {
      throw new ErroChatWhatsApp(404, 'Esta seção não existe mais. Recarregue os materiais.');
    }
  }

  /**
   * Envia as imagens na ordem escolhida; a legenda vai junto da primeira. Materiais com link
   * não passam por aqui: a tela põe o link no campo de mensagem.
   */
  async enviar(conversaId: string, itemIds: unknown, legenda: unknown, autor: AutorEnvioChat): Promise<ResultadoEnvioMateriais> {
    const ids = Array.isArray(itemIds) ? [...new Set(itemIds.filter((v): v is string => typeof v === 'string' && !!v))] : [];
    if (ids.length === 0) throw new ErroChatWhatsApp(400, 'Escolha ao menos uma imagem para enviar.');
    if (ids.length > MAXIMO_MATERIAIS_POR_ENVIO) {
      throw new ErroChatWhatsApp(400, `Envie até ${MAXIMO_MATERIAIS_POR_ENVIO} imagens por vez.`);
    }
    // Confere todas antes de enviar a primeira: não manda metade se uma foi apagada.
    const imagens = await Promise.all(ids.map((id) => this.repositorio.imagem(id)));
    if (imagens.some((i) => !i)) {
      throw new ErroChatWhatsApp(404, 'Uma das imagens escolhidas não existe mais. Recarregue os materiais.');
    }
    const enviadas: MensagemChatRegistro[] = [];
    for (const [indice, imagem] of imagens.entries()) {
      const { dados, mime, titulo } = imagem!;
      const nome = nomeArquivoSeguro(`${titulo}.${EXTENSAO_IMAGEM_MATERIAL[mime] ?? 'jpg'}`, 'material.jpg');
      try {
        enviadas.push(await this.chat.enviarMidia(
          conversaId, { base64: dados.toString('base64'), mime, nome }, indice === 0 ? legenda : '', autor,
        ));
      } catch (erro) {
        // A primeira falha devolve o erro como de costume; depois dela, informa o que já saiu.
        if (enviadas.length === 0) throw erro;
        return {
          enviadas,
          naoEnviadas: ids.slice(indice),
          erro: erro instanceof Error ? erro.message : 'Falha ao enviar pelo WhatsApp.',
        };
      }
    }
    return { enviadas, naoEnviadas: [], erro: null };
  }
}
