import type { Request, Response } from 'express';
import type { MateriaisChat } from '../../application/use-cases/MateriaisChat.js';
import { ErroChatWhatsApp } from '../../domain/whatsappChat.js';
import type { UsuarioRadar } from '../middlewares/autenticacaoRadar.js';
import type { BuscarNomeUsuario } from './ChatWhatsAppController.js';

function responderErro(res: Response, erro: unknown, padrao: string): void {
  if (erro instanceof ErroChatWhatsApp) {
    res.status(erro.status).json({ success: false, error: erro.message });
    return;
  }
  console.error(`[Materiais] ${padrao}`, erro);
  res.status(500).json({ success: false, error: padrao });
}

/** Rotas dos materiais do chat (ver server/WHATSAPP_CHAT.md). Mesmos perfis do chat: master e treinador. */
export class MateriaisController {
  constructor(
    private readonly materiais: MateriaisChat,
    private readonly buscarNome: BuscarNomeUsuario,
  ) {}

  private async nome(res: Response): Promise<string | null> {
    const usuario = res.locals.usuarioRadar as UsuarioRadar;
    return this.buscarNome(usuario.uid).catch(() => null);
  }

  private executar(padrao: string, acao: (req: Request, res: Response) => Promise<unknown>) {
    return async (req: Request, res: Response): Promise<void> => {
      try {
        res.json({ success: true, ...((await acao(req, res)) as object | undefined) });
      } catch (erro) {
        responderErro(res, erro, padrao);
      }
    };
  }

  listar = this.executar('Não foi possível carregar os materiais.', async () => ({ secoes: await this.materiais.listar() }));

  async imagem(req: Request, res: Response): Promise<void> {
    try {
      const { dados, mime } = await this.materiais.imagem(req.params.id);
      // A URL muda quando a imagem é trocada (`?v=`), então o navegador pode guardar.
      res.set({ 'Content-Type': mime, 'Cache-Control': 'private, max-age=604800, immutable', 'X-Content-Type-Options': 'nosniff' });
      res.send(dados);
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível carregar a imagem.');
    }
  }

  criarSecao = this.executar('Não foi possível criar a seção.', async (req) => ({ secao: await this.materiais.criarSecao(req.body?.nome) }));

  renomearSecao = this.executar('Não foi possível renomear a seção.', async (req) => ({
    secao: await this.materiais.renomearSecao(req.params.id, req.body?.nome),
  }));

  excluirSecao = this.executar('Não foi possível excluir a seção.', async (req) => ({
    imagensExcluidas: await this.materiais.excluirSecao(req.params.id),
  }));

  ordenarSecoes = this.executar('Não foi possível reordenar as seções.', async (req) => {
    await this.materiais.ordenarSecoes(req.body?.ids);
  });

  adicionarImagem = this.executar('Não foi possível adicionar a imagem.', async (req, res) => ({
    item: await this.materiais.adicionarImagem(
      req.body?.secaoId, req.body?.titulo, req.body?.imagem, await this.nome(res), req.body?.link,
    ),
  }));

  alterarItem = this.executar('Não foi possível alterar a imagem.', async (req, res) => ({
    item: await this.materiais.alterarItem(
      req.params.id,
      { titulo: req.body?.titulo, secaoId: req.body?.secaoId, imagem: req.body?.imagem, link: req.body?.link },
      await this.nome(res),
    ),
  }));

  excluirItem = this.executar('Não foi possível excluir a imagem.', async (req) => {
    await this.materiais.excluirItem(req.params.id);
  });

  ordenarItens = this.executar('Não foi possível reordenar as imagens.', async (req) => {
    await this.materiais.ordenarItens(req.params.id, req.body?.ids);
  });

  enviar = this.executar('Não foi possível enviar os materiais pelo WhatsApp.', async (req, res) => {
    const usuario = res.locals.usuarioRadar as UsuarioRadar;
    return this.materiais.enviar(req.params.id, req.body?.itens, req.body?.legenda, { uid: usuario.uid, nome: await this.nome(res) });
  });
}
