import type { Request, Response } from 'express';
import type { ChatWhatsApp } from '../../application/use-cases/ChatWhatsApp.js';
import type { CursorMensagemChat } from '../../domain/interfaces/RepositorioChatWhatsApp.js';
import { ErroChatWhatsApp } from '../../domain/whatsappChat.js';
import type { UsuarioRadar } from '../middlewares/autenticacaoRadar.js';

/** Nome de quem enviou pelo Radar, a partir do cadastro em `usuarios`. */
export type BuscarNomeUsuario = (uid: string) => Promise<string | null>;

function responderErro(res: Response, erro: unknown, padrao: string): void {
  if (erro instanceof ErroChatWhatsApp) {
    res.status(erro.status).json({ success: false, error: erro.message });
    return;
  }
  console.error(`[Chat WhatsApp] ${padrao}`, erro);
  res.status(500).json({ success: false, error: erro instanceof Error && erro.message ? erro.message : padrao });
}

function lerCursor(req: Request): CursorMensagemChat | undefined {
  const enviadaEm = Number(req.query.antesEm);
  const id = typeof req.query.antesId === 'string' ? req.query.antesId : '';
  return Number.isFinite(enviadaEm) && enviadaEm > 0 && id ? { enviadaEm, id } : undefined;
}

/** Rotas do chat (ver server/WHATSAPP_CHAT.md). Exigem master ou treinador. */
export class ChatWhatsAppController {
  constructor(private readonly chat: ChatWhatsApp, private readonly buscarNome: BuscarNomeUsuario) {}

  async conversas(req: Request, res: Response): Promise<void> {
    try {
      const conversas = await this.chat.listarConversas({ recarregarVinculos: req.query.recarregar === '1' });
      res.json({ success: true, conversas });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível carregar as conversas.');
    }
  }

  async mensagens(req: Request, res: Response): Promise<void> {
    try {
      const mensagens = await this.chat.listarMensagens(req.params.id, lerCursor(req));
      res.json({ success: true, mensagens });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível carregar as mensagens.');
    }
  }

  async enviar(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const nome = await this.buscarNome(usuario.uid).catch(() => null);
      const mensagem = await this.chat.enviar(req.params.id, req.body?.texto, { uid: usuario.uid, nome }, req.body?.citadaId);
      res.json({ success: true, mensagem });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível enviar a mensagem pelo WhatsApp.');
    }
  }

  async enviarMidia(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const nome = await this.buscarNome(usuario.uid).catch(() => null);
      const mensagem = await this.chat.enviarMidia(
        req.params.id, req.body?.arquivo, req.body?.legenda, { uid: usuario.uid, nome }, req.body?.citadaId,
      );
      res.json({ success: true, mensagem });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível enviar o arquivo pelo WhatsApp.');
    }
  }

  /** Conteúdo do arquivo de uma mensagem (a tela baixa com o token e mostra como blob). */
  async midia(req: Request, res: Response): Promise<void> {
    try {
      const arquivo = await this.chat.obterArquivo(req.params.mensagemId);
      const nome = arquivo.nome ? `; filename*=UTF-8''${encodeURIComponent(arquivo.nome)}` : '';
      res.set({
        'Content-Type': arquivo.mime,
        'Content-Length': String(arquivo.dados.length),
        'Content-Disposition': `inline${nome}`,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      });
      res.send(arquivo.dados);
    } catch (erro) {
      res.set('Cache-Control', 'no-store');
      responderErro(res, erro, 'Não foi possível abrir o arquivo.');
    }
  }

  /** Foto de perfil do contato; 404 quando ele não tem foto (a tela mostra as iniciais). */
  async foto(req: Request, res: Response): Promise<void> {
    try {
      const { foto, conferida } = await this.chat.obterFotoPerfil(req.params.id);
      // O navegador guarda por 6 h; o bot consulta o WhatsApp de novo a cada 24 h.
      res.set('Cache-Control', conferida ? 'private, max-age=21600' : 'no-store');
      if (!foto) {
        res.status(404).json({ success: false, semFoto: true });
        return;
      }
      res.set({
        'Content-Type': foto.mime,
        'Content-Length': String(foto.dados.length),
        'X-Content-Type-Options': 'nosniff',
      });
      res.send(foto.dados);
    } catch (erro) {
      res.set('Cache-Control', 'no-store');
      responderErro(res, erro, 'Não foi possível carregar a foto do contato.');
    }
  }

  /** Edita texto ou legenda (só quem enviou, até 15 minutos). */
  async editar(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const nome = await this.buscarNome(usuario.uid).catch(() => null);
      const mensagem = await this.chat.editar(req.params.mensagemId, req.body?.texto, { uid: usuario.uid, nome });
      res.json({ success: true, mensagem });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível editar a mensagem.');
    }
  }

  /** Apaga para todos (só quem enviou, dentro do prazo do WhatsApp). */
  async apagar(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const mensagem = await this.chat.apagar(req.params.mensagemId, { uid: usuario.uid, nome: null });
      res.json({ success: true, mensagem });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível apagar a mensagem.');
    }
  }

  /** Encaminha para até 5 conversas do Radar; responde quais foram e quais falharam. */
  async encaminhar(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const nome = await this.buscarNome(usuario.uid).catch(() => null);
      const resultado = await this.chat.encaminhar(req.params.mensagemId, req.body?.conversas, { uid: usuario.uid, nome });
      res.json({ success: true, ...resultado });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível encaminhar a mensagem.');
    }
  }

  /** Abre conversa com um número novo (ou devolve a existente). */
  async iniciarConversa(req: Request, res: Response): Promise<void> {
    try {
      const conversa = await this.chat.iniciarConversa(req.body?.telefone, req.body?.nome);
      res.json({ success: true, conversa });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível iniciar a conversa.');
    }
  }

  /** Reage pelo número (emoji vazio tira a reação). */
  async reagir(req: Request, res: Response): Promise<void> {
    try {
      const usuario = res.locals.usuarioRadar as UsuarioRadar;
      const nome = await this.buscarNome(usuario.uid).catch(() => null);
      const mensagem = await this.chat.reagir(req.params.mensagemId, req.body?.emoji, { uid: usuario.uid, nome });
      res.json({ success: true, mensagem });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível reagir à mensagem.');
    }
  }

  async marcarLida(req: Request, res: Response): Promise<void> {
    try {
      const conversa = await this.chat.marcarComoLida(req.params.id);
      res.json({ success: true, conversa });
    } catch (erro) {
      responderErro(res, erro, 'Não foi possível marcar a conversa como lida.');
    }
  }
}
