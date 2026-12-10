import type { Request, Response } from 'express';
import type { NotificacoesPush } from '../../application/use-cases/NotificacoesPush.js';
import { InscricaoPushInvalida } from '../../domain/notificacoesPush.js';
import type { UsuarioRadar } from '../middlewares/autenticacaoRadar.js';

/**
 * Rotas /api/push: inscrição do aparelho do próprio usuário e aviso de teste. Todas exigem
 * login (AutenticadorRadar.exigir) e só agem sobre os aparelhos do usuário autenticado.
 */
export class PushController {
  constructor(private readonly push: NotificacoesPush | null) {}

  private usuario(res: Response): UsuarioRadar {
    return res.locals.usuarioRadar as UsuarioRadar;
  }

  private async executar(res: Response, acao: (push: NotificacoesPush) => Promise<unknown>): Promise<void> {
    res.set('Cache-Control', 'no-store');
    if (!this.push) {
      res.status(503).json({ error: 'As notificações no celular não estão disponíveis neste servidor.' });
      return;
    }
    try {
      res.json(await acao(this.push));
    } catch (erro) {
      if (erro instanceof InscricaoPushInvalida) {
        res.status(400).json({ error: erro.message });
        return;
      }
      console.error('[Push] Falha na rota de notificações:', erro instanceof Error ? erro.message : 'erro desconhecido');
      res.status(503).json({ error: 'Não foi possível atualizar as notificações agora. Tente novamente.' });
    }
  }

  configuracao(_req: Request, res: Response) {
    return this.executar(res, async (push) => ({
      chavePublica: await push.chavePublica(),
      aparelhos: await push.contarAparelhos(this.usuario(res).uid),
    }));
  }

  inscrever(req: Request, res: Response) {
    return this.executar(res, async (push) => {
      await push.inscrever(this.usuario(res).uid, req.body?.inscricao, req.headers['user-agent']);
      return { sucesso: true };
    });
  }

  cancelar(req: Request, res: Response) {
    return this.executar(res, async (push) => {
      await push.cancelar(this.usuario(res).uid, req.body?.endpoint);
      return { sucesso: true };
    });
  }

  testar(_req: Request, res: Response) {
    return this.executar(res, async (push) => {
      const aparelhos = await push.enviar([this.usuario(res).uid], {
        titulo: 'Notificações do Radar ativadas',
        corpo: 'Tudo certo! É assim que os avisos do Radar vão chegar neste aparelho.',
        url: '/home',
        tag: 'radar-teste',
      });
      return { aparelhos };
    });
  }
}
