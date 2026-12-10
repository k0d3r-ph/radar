import webpush from 'web-push';
import type { InscricaoPush, NotificacaoPush } from '../../domain/notificacoesPush.js';
import type { ChavesVapid, EnviadorPush, ResultadoEnvioPush } from '../../domain/interfaces/RepositorioPush.js';

/** Validade do aviso no serviço de push se o aparelho estiver desligado (12 horas). */
const TTL_SEGUNDOS = 12 * 60 * 60;
const TEMPO_LIMITE_MS = 15_000;

/** Envio Web Push (padrão dos navegadores: Chrome/Android, Edge, Firefox e Safari/iPhone). */
export class EnviadorWebPush implements EnviadorPush {
  constructor(private readonly contato: string) {}

  gerarChaves(): ChavesVapid {
    const { publicKey, privateKey } = webpush.generateVAPIDKeys();
    return { publica: publicKey, privada: privateKey };
  }

  async enviar(inscricao: InscricaoPush, notificacao: NotificacaoPush, chaves: ChavesVapid): Promise<ResultadoEnvioPush> {
    try {
      await webpush.sendNotification(
        { endpoint: inscricao.endpoint, keys: { p256dh: inscricao.p256dh, auth: inscricao.auth } },
        JSON.stringify(notificacao),
        {
          vapidDetails: { subject: this.contato, publicKey: chaves.publica, privateKey: chaves.privada },
          TTL: TTL_SEGUNDOS,
          urgency: 'high',
          timeout: TEMPO_LIMITE_MS,
        },
      );
      return 'enviado';
    } catch (erro) {
      const status = (erro as { statusCode?: number }).statusCode;
      // 404/410: o aparelho cancelou a inscrição ou o navegador foi reinstalado.
      if (status === 404 || status === 410) return 'expirado';
      console.warn(`[Push] Falha ao enviar notificação (HTTP ${status ?? 'sem resposta'}).`);
      return 'falhou';
    }
  }
}
