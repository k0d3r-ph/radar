import type pg from 'pg';
import type { InscricaoPush } from '../../domain/notificacoesPush.js';
import type { ChavesVapid, InscricaoPushRegistro, RepositorioPush } from '../../domain/interfaces/RepositorioPush.js';

/** Tabelas `push_inscricoes` e `push_chaves_vapid` (migração 15). */
export class PushRepository implements RepositorioPush {
  constructor(private readonly pool: pg.Pool) {}

  async salvar(uid: string, inscricao: InscricaoPush, aparelho: string | null): Promise<void> {
    await this.pool.query(
      `insert into push_inscricoes (endpoint, uid, p256dh, auth, aparelho)
       values ($1, $2, $3, $4, $5)
       on conflict (endpoint) do update set
         uid = excluded.uid, p256dh = excluded.p256dh, auth = excluded.auth,
         aparelho = excluded.aparelho, atualizada_em = now()`,
      [inscricao.endpoint, uid, inscricao.p256dh, inscricao.auth, aparelho],
    );
  }

  async remover(uid: string, endpoint: string): Promise<boolean> {
    const { rowCount } = await this.pool.query('delete from push_inscricoes where endpoint = $1 and uid = $2', [endpoint, uid]);
    return (rowCount ?? 0) > 0;
  }

  async removerEndpoints(endpoints: string[]): Promise<void> {
    if (!endpoints.length) return;
    await this.pool.query('delete from push_inscricoes where endpoint = any($1::text[])', [endpoints]);
  }

  async listarPorUids(uids: string[]): Promise<InscricaoPushRegistro[]> {
    if (!uids.length) return [];
    const { rows } = await this.pool.query<{ endpoint: string; uid: string; p256dh: string; auth: string }>(
      'select endpoint, uid, p256dh, auth from push_inscricoes where uid = any($1::text[])',
      [uids],
    );
    return rows.map(r => ({ endpoint: r.endpoint, uid: r.uid, p256dh: r.p256dh, auth: r.auth }));
  }

  async contarPorUid(uid: string): Promise<number> {
    const { rows } = await this.pool.query<{ total: string }>('select count(*) as total from push_inscricoes where uid = $1', [uid]);
    return Number(rows[0]?.total ?? 0);
  }

  async marcarEnvio(endpoints: string[]): Promise<void> {
    if (!endpoints.length) return;
    await this.pool.query('update push_inscricoes set ultimo_envio_em = now() where endpoint = any($1::text[])', [endpoints]);
  }

  async obterOuCriarChaves(gerar: () => ChavesVapid): Promise<ChavesVapid> {
    const ler = async () => {
      const { rows } = await this.pool.query<{ chave_publica: string; chave_privada: string }>(
        'select chave_publica, chave_privada from push_chaves_vapid where id = 1',
      );
      return rows[0] ? { publica: rows[0].chave_publica, privada: rows[0].chave_privada } : null;
    };
    const existentes = await ler();
    if (existentes) return existentes;
    const novas = gerar();
    // API e bot podem gerar ao mesmo tempo: só a primeira gravação vale, e ambos leem a mesma.
    await this.pool.query(
      'insert into push_chaves_vapid (id, chave_publica, chave_privada) values (1, $1, $2) on conflict (id) do nothing',
      [novas.publica, novas.privada],
    );
    const gravadas = await ler();
    if (!gravadas) throw new Error('Não foi possível gravar as chaves de notificação.');
    return gravadas;
  }
}
