import type pg from 'pg';
import { NotificacoesPush } from '../../application/use-cases/NotificacoesPush.js';
import { PushRepository } from '../postgres/PushRepository.js';
import { EnviadorWebPush } from './EnviadorWebPush.js';
import { config } from '../config/env.js';

/** Monta o serviço de notificações push (API e bot usam o mesmo banco e as mesmas chaves). */
export function criarNotificacoesPush(pool: pg.Pool | null): NotificacoesPush | null {
  if (!pool) return null;
  const chavesFixas = config.vapidChavePublica && config.vapidChavePrivada
    ? { publica: config.vapidChavePublica, privada: config.vapidChavePrivada }
    : null;
  return new NotificacoesPush(new PushRepository(pool), new EnviadorWebPush(config.vapidContato), chavesFixas);
}
