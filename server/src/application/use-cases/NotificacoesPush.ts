import {
  descreverAparelho, validarInscricaoPush,
  type AvisoPush, type NotificacaoPush,
} from '../../domain/notificacoesPush.js';
import type { ChavesVapid, EnviadorPush, RepositorioPush } from '../../domain/interfaces/RepositorioPush.js';

/** Envio simultâneo máximo: cada aviso costuma ir para poucos aparelhos. */
const ENVIOS_SIMULTANEOS = 10;

/**
 * Notificações push: inscrição dos aparelhos e envio dos avisos. Usado pela API (rotas de
 * inscrição e avisos de tarefas) e pelo bot (plantão do WhatsApp). Falhas de envio nunca
 * propagam para quem disparou o evento: o aviso é um extra, não pode travar a gravação.
 */
export class NotificacoesPush {
  private chaves: Promise<ChavesVapid> | null = null;

  constructor(
    private readonly repositorio: RepositorioPush,
    private readonly enviador: EnviadorPush,
    /** Chaves das variáveis de ambiente; sem elas, usa (ou gera) as do banco. */
    private readonly chavesFixas: ChavesVapid | null = null,
  ) {}

  obterChaves(): Promise<ChavesVapid> {
    if (this.chavesFixas) return Promise.resolve(this.chavesFixas);
    if (!this.chaves) {
      this.chaves = this.repositorio.obterOuCriarChaves(() => this.enviador.gerarChaves()).catch((erro) => {
        this.chaves = null;
        throw erro;
      });
    }
    return this.chaves;
  }

  async chavePublica(): Promise<string> {
    return (await this.obterChaves()).publica;
  }

  /** Valida e grava a inscrição do aparelho para o usuário. Lança InscricaoPushInvalida. */
  async inscrever(uid: string, entrada: unknown, userAgent: string | undefined): Promise<void> {
    const inscricao = validarInscricaoPush(entrada);
    await this.repositorio.salvar(uid, inscricao, descreverAparelho(userAgent));
  }

  async cancelar(uid: string, endpoint: unknown): Promise<void> {
    if (typeof endpoint !== 'string' || !endpoint) return;
    await this.repositorio.remover(uid, endpoint);
  }

  contarAparelhos(uid: string): Promise<number> {
    return this.repositorio.contarPorUid(uid);
  }

  /** Envia a todos os aparelhos dos usuários. Retorna quantos aparelhos receberam. */
  async enviar(uids: string[], notificacao: NotificacaoPush): Promise<number> {
    const unicos = [...new Set(uids.filter(Boolean))];
    if (!unicos.length) return 0;
    const inscricoes = await this.repositorio.listarPorUids(unicos);
    if (!inscricoes.length) return 0;
    const chaves = await this.obterChaves();

    const enviados: string[] = [];
    const expirados: string[] = [];
    for (let i = 0; i < inscricoes.length; i += ENVIOS_SIMULTANEOS) {
      const lote = inscricoes.slice(i, i + ENVIOS_SIMULTANEOS);
      const resultados = await Promise.all(lote.map(inscricao => this.enviador.enviar(inscricao, notificacao, chaves)));
      resultados.forEach((resultado, j) => {
        if (resultado === 'enviado') enviados.push(lote[j].endpoint);
        else if (resultado === 'expirado') expirados.push(lote[j].endpoint);
      });
    }
    await Promise.all([this.repositorio.removerEndpoints(expirados), this.repositorio.marcarEnvio(enviados)]);
    return enviados.length;
  }

  /** Dispara avisos sem esperar nem propagar erro (uso após gravações e eventos do chat). */
  disparar(avisos: AvisoPush[]): void {
    for (const { uids, notificacao } of avisos) {
      this.enviar(uids, notificacao).catch((erro) => {
        console.warn('[Push] Não foi possível enviar o aviso:', erro instanceof Error ? erro.message : 'erro desconhecido');
      });
    }
  }
}
