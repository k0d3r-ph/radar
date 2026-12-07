import type { Request, Response } from 'express';
import type { CalendarioFeriadosChat } from '../../application/use-cases/CalendarioFeriadosChat.js';
import type { MensagensAutomaticasChat } from '../../application/use-cases/MensagensAutomaticasChat.js';
import { ErroChatWhatsApp } from '../../domain/whatsappChat.js';
import type { UsuarioRadar } from '../middlewares/autenticacaoRadar.js';
import type { BuscarNomeUsuario } from './ChatWhatsAppController.js';

function responderErro(res: Response, erro: unknown, padrao: string): void {
  if (erro instanceof ErroChatWhatsApp) {
    res.status(erro.status).json({ success: false, error: erro.message });
    return;
  }
  console.error(`[Mensagens automáticas] ${padrao}`, erro);
  res.status(500).json({ success: false, error: padrao });
}

/** Rotas das mensagens automáticas do chat e do calendário de feriados (ver server/WHATSAPP_CHAT.md). Master e treinador. */
export class MensagensAutomaticasController {
  constructor(
    private readonly mensagens: MensagensAutomaticasChat,
    private readonly feriados: CalendarioFeriadosChat,
    private readonly buscarNome: BuscarNomeUsuario,
  ) {}

  private async nome(res: Response): Promise<string | null> {
    const usuario = res.locals.usuarioRadar as UsuarioRadar;
    return this.buscarNome(usuario.uid).catch(() => null);
  }

  private executar(padrao: string, acao: (req: Request, res: Response) => Promise<object | void>) {
    return async (req: Request, res: Response): Promise<void> => {
      try {
        res.json({ success: true, ...((await acao(req, res)) ?? {}) });
      } catch (erro) {
        responderErro(res, erro, padrao);
      }
    };
  }

  listar = this.executar('Não foi possível carregar as mensagens automáticas.', async () => {
    const mensagens = await this.mensagens.listar();
    return { mensagens, envioBloqueado: this.mensagens.envioBloqueado, hojeFeriado: await this.mensagens.ehFeriadoAgora(mensagens) };
  });

  criar = this.executar('Não foi possível salvar a mensagem automática.', async (req, res) => ({
    mensagem: await this.mensagens.criar(req.body, await this.nome(res)),
  }));

  atualizar = this.executar('Não foi possível salvar a mensagem automática.', async (req, res) => ({
    mensagem: await this.mensagens.atualizar(req.params.id, req.body, await this.nome(res)),
  }));

  excluir = this.executar('Não foi possível excluir a mensagem automática.', async (req) => {
    await this.mensagens.excluir(req.params.id);
  });

  // ------------------------------------------------------------ calendário de feriados

  feriadosDoAno = this.executar('Não foi possível carregar os feriados.', async (req) =>
    this.feriados.doAno(req.query.ano));

  criarFeriado = this.executar('Não foi possível salvar o feriado.', async (req, res) =>
    this.feriados.criarProprio(req.body, await this.nome(res)));

  atualizarFeriado = this.executar('Não foi possível salvar o feriado.', async (req, res) =>
    this.feriados.atualizarProprio(req.params.id, req.body, await this.nome(res)));

  excluirFeriado = this.executar('Não foi possível excluir o feriado.', async (req) =>
    this.feriados.excluirProprio(req.params.id, req.query.ano));

  editarFeriadoNacional = this.executar('Não foi possível salvar o feriado.', async (req, res) =>
    this.feriados.editarNacional(req.params.codigo, req.params.ano, req.body, await this.nome(res)));

  excluirFeriadoNacional = this.executar('Não foi possível excluir o feriado.', async (req, res) =>
    this.feriados.excluirNacional(req.params.codigo, req.params.ano, req.query.todosAnos === '1', await this.nome(res)));

  restaurarFeriadoNacional = this.executar('Não foi possível restaurar o feriado.', async (req) =>
    this.feriados.restaurarNacional(req.params.codigo, req.params.ano));
}
