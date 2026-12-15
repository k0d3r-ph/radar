import type pg from 'pg';
import type {
  AtualizacaoRecebida, ChaveAutenticada, ChaveIntegracao, EntregaPendente, EntregaResumo, EventoIntegracao,
  FiltroAvisos, NovaAtualizacaoRecebida, NovaChaveIntegracao, NovoEventoIntegracao, RepositorioIntegracoes,
} from '../../domain/interfaces/RepositorioIntegracoes.js';
import {
  chaveResponsavel, ehEscopoIntegracao, ehEventoIntegracao, lerSituacaoGravada,
  type SituacaoCliente, type TipoEventoIntegracao,
} from '../../domain/integracoes.js';

const ms = (v: Date | string | null | undefined): number | null => (v ? new Date(v).getTime() : null);

type LinhaEvento = { id: string; tipo: string; empresa_id: string | null; id_central: string | null; dados: Record<string, unknown>; criado_em: Date };

function evento(l: LinhaEvento): EventoIntegracao {
  return {
    id: Number(l.id),
    tipo: l.tipo as TipoEventoIntegracao,
    empresaId: l.empresa_id,
    idCentral: l.id_central,
    dados: l.dados ?? {},
    criadoEm: new Date(l.criado_em).getTime(),
  };
}

/** Tabelas da migração 15. Gravações com mais de um passo usam transação. */
export class IntegracoesRepository implements RepositorioIntegracoes {
  constructor(private readonly pool: pg.Pool) {}

  private async transacao<T>(fn: (cliente: pg.PoolClient) => Promise<T>): Promise<T> {
    const cliente = await this.pool.connect();
    try {
      await cliente.query('begin');
      const resultado = await fn(cliente);
      await cliente.query('commit');
      return resultado;
    } catch (erro) {
      await cliente.query('rollback').catch(() => undefined);
      throw erro;
    } finally {
      cliente.release();
    }
  }

  async listarChaves(): Promise<ChaveIntegracao[]> {
    const { rows } = await this.pool.query(`
      select c.id, c.nome, c.prefixo, c.escopos, c.webhook_url, c.webhook_eventos, c.criada_em, c.criada_por_nome,
             c.revogada_em, c.revogada_por_nome, c.ultimo_uso_em,
             coalesce(e.pendentes, 0) as pendentes, coalesce(e.falhas, 0) as falhas, e.ultima_entrega_em,
             (select ultimo_erro from integracao_entregas x
               where x.chave_id = c.id and x.ultimo_erro is not null
               order by x.atualizado_em desc limit 1) as ultimo_erro
        from integracao_chaves c
        left join (
          select chave_id,
                 count(*) filter (where status = 'pendente') as pendentes,
                 count(*) filter (where status = 'falhou') as falhas,
                 max(entregue_em) as ultima_entrega_em
            from integracao_entregas group by chave_id
        ) e on e.chave_id = c.id
       order by c.revogada_em is not null, c.criada_em desc`);
    return rows.map(l => ({
      id: l.id,
      nome: l.nome,
      prefixo: l.prefixo,
      escopos: (l.escopos as string[]).filter(ehEscopoIntegracao),
      webhookUrl: l.webhook_url,
      webhookEventos: (l.webhook_eventos as string[]).filter(ehEventoIntegracao),
      criadaEm: ms(l.criada_em)!,
      criadaPorNome: l.criada_por_nome,
      revogadaEm: ms(l.revogada_em),
      revogadaPorNome: l.revogada_por_nome,
      ultimoUsoEm: ms(l.ultimo_uso_em),
      entregas: {
        pendentes: Number(l.pendentes),
        falhas: Number(l.falhas),
        ultimaEntregaEm: ms(l.ultima_entrega_em),
        ultimoErro: l.ultimo_erro,
      },
    }));
  }

  async criarChave(c: NovaChaveIntegracao): Promise<void> {
    await this.pool.query(
      `insert into integracao_chaves (id, nome, prefixo, hash, escopos, webhook_url, webhook_segredo, webhook_eventos, criada_por_uid, criada_por_nome)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [c.id, c.nome, c.prefixo, c.hash, c.escopos, c.webhookUrl, c.webhookSegredo, c.webhookEventos, c.criadaPorUid, c.criadaPorNome],
    );
  }

  async atualizarChave(id: string, d: {
    escopos: string[]; webhookUrl: string | null; webhookEventos: string[]; novoSegredo: string;
  }): Promise<{ segredoGerado: string | null } | null> {
    return this.transacao(async cliente => {
      const { rows } = await cliente.query<{ gerado: boolean }>(
        `update integracao_chaves c
            set escopos = $2, webhook_url = $3, webhook_eventos = $4,
                webhook_segredo = case when $3::text is not null and c.webhook_segredo is null then $5 else c.webhook_segredo end
           from (select id, webhook_segredo as segredo_anterior from integracao_chaves where id = $1 for update) a
          where c.id = a.id and c.revogada_em is null
          returning ($3::text is not null and a.segredo_anterior is null) as gerado`,
        [id, d.escopos, d.webhookUrl, d.webhookEventos, d.novoSegredo],
      );
      if (!rows[0]) return null;
      // Sem webhook, ou evento que deixou de ser assinado: o que estava na fila não é mais enviado.
      await cliente.query(
        `update integracao_entregas e
            set status = 'falhou', ultimo_erro = 'Evento retirado do webhook ao editar a chave.', atualizado_em = now()
           from integracao_eventos ev
          where e.evento_id = ev.id and e.chave_id = $1 and e.status = 'pendente'
            and ($2::text is null or not (ev.tipo = any($3::text[])))`,
        [id, d.webhookUrl, d.webhookEventos],
      );
      return { segredoGerado: rows[0].gerado ? d.novoSegredo : null };
    });
  }

  async revogarChave(id: string, porNome: string): Promise<boolean> {
    const r = await this.pool.query(
      'update integracao_chaves set revogada_em = now(), revogada_por_nome = $2 where id = $1 and revogada_em is null',
      [id, porNome],
    );
    if (!r.rowCount) return false;
    // Entregas pendentes dessa chave não serão mais enviadas.
    await this.pool.query(
      `update integracao_entregas set status = 'falhou', ultimo_erro = 'Chave revogada.', atualizado_em = now()
        where chave_id = $1 and status = 'pendente'`,
      [id],
    );
    return true;
  }

  async autenticar(hash: string): Promise<ChaveAutenticada | null> {
    const { rows } = await this.pool.query(
      'select id, nome, escopos from integracao_chaves where hash = $1 and revogada_em is null',
      [hash],
    );
    const l = rows[0];
    return l ? { id: l.id, nome: l.nome, escopos: (l.escopos as string[]).filter(ehEscopoIntegracao) } : null;
  }

  async registrarUso(id: string): Promise<void> {
    await this.pool.query('update integracao_chaves set ultimo_uso_em = now() where id = $1', [id]);
  }

  async webhookDaChave(id: string): Promise<{ url: string; segredo: string; nome: string } | null> {
    const { rows } = await this.pool.query(
      `select nome, webhook_url, webhook_segredo from integracao_chaves
        where id = $1 and revogada_em is null and webhook_url is not null and webhook_segredo is not null`,
      [id],
    );
    const l = rows[0];
    return l ? { url: l.webhook_url, segredo: l.webhook_segredo, nome: l.nome } : null;
  }

  async listarEntregas(chaveId: string, limite: number): Promise<EntregaResumo[]> {
    const { rows } = await this.pool.query(
      `select e.evento_id, ev.tipo, ev.id_central, e.status, e.tentativas, e.ultimo_status_http, e.ultimo_erro, e.entregue_em, ev.criado_em
         from integracao_entregas e join integracao_eventos ev on ev.id = e.evento_id
        where e.chave_id = $1 order by e.evento_id desc limit $2`,
      [chaveId, limite],
    );
    return rows.map(l => ({
      eventoId: Number(l.evento_id),
      tipo: l.tipo,
      idCentral: l.id_central,
      status: l.status,
      tentativas: Number(l.tentativas),
      ultimoStatusHttp: l.ultimo_status_http,
      ultimoErro: l.ultimo_erro,
      entregueEm: ms(l.entregue_em),
      criadoEm: ms(l.criado_em)!,
    }));
  }

  async lerSituacoes(): Promise<Map<string, SituacaoCliente>> {
    const { rows } = await this.pool.query<{ empresa_id: string; estado: unknown }>('select empresa_id, estado from integracao_estado_clientes');
    const mapa = new Map<string, SituacaoCliente>();
    for (const l of rows) {
      const situacao = lerSituacaoGravada(l.estado);
      if (situacao) mapa.set(l.empresa_id, situacao);
    }
    return mapa;
  }

  async registrarSituacao(empresaId: string, situacao: SituacaoCliente, eventos: NovoEventoIntegracao[]): Promise<void> {
    await this.transacao(async cliente => {
      await cliente.query(
        `insert into integracao_estado_clientes (empresa_id, estado) values ($1, $2)
         on conflict (empresa_id) do update set estado = excluded.estado, atualizado_em = now()`,
        [empresaId, situacao],
      );
      for (const e of eventos) {
        const { rows } = await cliente.query<{ id: string }>(
          'insert into integracao_eventos (tipo, empresa_id, id_central, dados) values ($1, $2, $3, $4) returning id',
          [e.tipo, e.empresaId, e.idCentral, e.dados],
        );
        await cliente.query(
          `insert into integracao_entregas (evento_id, chave_id)
           select $1, id from integracao_chaves
            where revogada_em is null and webhook_url is not null and webhook_segredo is not null and $2 = any(webhook_eventos)`,
          [rows[0].id, e.tipo],
        );
      }
    });
  }

  async semearSituacoes(situacoes: [string, SituacaoCliente][]): Promise<void> {
    if (!situacoes.length) return;
    await this.pool.query(
      `insert into integracao_estado_clientes (empresa_id, estado)
       select * from unnest($1::text[], $2::jsonb[])
       on conflict (empresa_id) do nothing`,
      [situacoes.map(([id]) => id), situacoes.map(([, s]) => JSON.stringify(s))],
    );
  }

  async removerSituacoes(empresaIds: string[]): Promise<void> {
    if (!empresaIds.length) return;
    await this.pool.query('delete from integracao_estado_clientes where empresa_id = any($1::text[])', [empresaIds]);
  }

  async listarEventos(depoisDe: number, limite: number): Promise<EventoIntegracao[]> {
    const { rows } = await this.pool.query<LinhaEvento>(
      'select id, tipo, empresa_id, id_central, dados, criado_em from integracao_eventos where id > $1 order by id limit $2',
      [depoisDe, limite],
    );
    return rows.map(evento);
  }

  async reservarEntregas(limite: number, reservaMs: number): Promise<EntregaPendente[]> {
    const { rows } = await this.pool.query(`
      with alvo as (
        select evento_id, chave_id from integracao_entregas
         where status = 'pendente' and proxima_tentativa_em <= now()
         order by proxima_tentativa_em
         limit $1
         for update skip locked
      ), reservadas as (
        update integracao_entregas e
           set proxima_tentativa_em = now() + make_interval(secs => $2::double precision / 1000), atualizado_em = now()
          from alvo
         where e.evento_id = alvo.evento_id and e.chave_id = alvo.chave_id
        returning e.evento_id, e.chave_id, e.tentativas
      )
      select r.evento_id, r.chave_id, r.tentativas, c.webhook_url, c.webhook_segredo, c.revogada_em,
             ev.id, ev.tipo, ev.empresa_id, ev.id_central, ev.dados, ev.criado_em
        from reservadas r
        join integracao_chaves c on c.id = r.chave_id
        join integracao_eventos ev on ev.id = r.evento_id
       order by r.evento_id`, [limite, reservaMs]);
    return rows.map(l => ({
      eventoId: Number(l.evento_id),
      chaveId: l.chave_id,
      tentativas: Number(l.tentativas),
      url: l.webhook_url ?? '',
      segredo: l.webhook_segredo ?? '',
      chaveInativa: !!l.revogada_em || !l.webhook_url || !l.webhook_segredo,
      evento: evento(l),
    }));
  }

  async concluirEntrega(eventoId: number, chaveId: string, statusHttp: number | null): Promise<void> {
    await this.pool.query(
      `update integracao_entregas
          set status = 'entregue', tentativas = tentativas + 1, ultimo_status_http = $3, ultimo_erro = null,
              entregue_em = now(), atualizado_em = now()
        where evento_id = $1 and chave_id = $2`,
      [eventoId, chaveId, statusHttp],
    );
  }

  async reagendarEntrega(eventoId: number, chaveId: string, statusHttp: number | null, erro: string, proximaEm: number | null): Promise<void> {
    await this.pool.query(
      `update integracao_entregas
          set status = case when $5::bigint is null then 'falhou' else 'pendente' end,
              tentativas = tentativas + 1, ultimo_status_http = $3, ultimo_erro = $4,
              proxima_tentativa_em = coalesce(to_timestamp($5::bigint / 1000.0), proxima_tentativa_em), atualizado_em = now()
        where evento_id = $1 and chave_id = $2`,
      [eventoId, chaveId, statusHttp, erro.slice(0, 500), proximaEm],
    );
  }

  async limparAntigos(antesDe: number): Promise<number> {
    const limite = new Date(antesDe);
    const eventos = await this.pool.query('delete from integracao_eventos where criado_em < $1', [limite]);
    const recebidas = await this.pool.query('delete from integracao_atualizacoes_recebidas where recebida_em < $1', [limite]);
    return (eventos.rowCount ?? 0) + (recebidas.rowCount ?? 0);
  }

  async registrarAtualizacaoRecebida(a: NovaAtualizacaoRecebida): Promise<number> {
    const { rows } = await this.pool.query<{ id: string }>(
      `insert into integracao_atualizacoes_recebidas
         (ocorrencia_id, numero, empresa, id_central, descricao, autor, chave_id, sistema, responsavel, responsavel_chave)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
      [a.ocorrenciaId, a.numero, a.empresa, a.idCentral, a.descricao, a.autor, a.chaveId, a.sistema,
        a.responsavel?.trim() || null, chaveResponsavel(a.responsavel) || null],
    );
    return Number(rows[0].id);
  }

  async listarAtualizacoesRecebidas(depoisDe: number | null, limite: number, filtro: FiltroAvisos): Promise<{ ultimoId: number; atualizacoes: AtualizacaoRecebida[] }> {
    const ultimoId = await this.ultimoIdRecebida();
    if (depoisDe === null) return { ultimoId, atualizacoes: [] };
    const { rows } = filtro
      ? await this.pool.query(`${SELECT_RECEBIDAS} where id > $1 and responsavel_chave = $3 order by id limit $2`, [depoisDe, limite, filtro.responsavelChave])
      : await this.pool.query(`${SELECT_RECEBIDAS} where id > $1 order by id limit $2`, [depoisDe, limite]);
    return { ultimoId, atualizacoes: rows.map(linhaRecebida) };
  }

  async listarAtualizacoesRecentes(limite: number, filtro: FiltroAvisos): Promise<{ ultimoId: number; atualizacoes: AtualizacaoRecebida[] }> {
    const ultimoId = await this.ultimoIdRecebida();
    const { rows } = filtro
      ? await this.pool.query(`${SELECT_RECEBIDAS} where responsavel_chave = $2 order by id desc limit $1`, [limite, filtro.responsavelChave])
      : await this.pool.query(`${SELECT_RECEBIDAS} order by id desc limit $1`, [limite]);
    return { ultimoId, atualizacoes: rows.map(linhaRecebida) };
  }

  private async ultimoIdRecebida(): Promise<number> {
    const { rows } = await this.pool.query<{ id: string | null }>('select max(id) as id from integracao_atualizacoes_recebidas');
    return Number(rows[0]?.id ?? 0);
  }
}

const SELECT_RECEBIDAS = `select id, ocorrencia_id, numero, empresa, id_central, descricao, autor, sistema, responsavel, recebida_em
  from integracao_atualizacoes_recebidas`;

function linhaRecebida(l: Record<string, unknown>): AtualizacaoRecebida {
  return {
    id: Number(l.id),
    ocorrenciaId: String(l.ocorrencia_id),
    numero: (l.numero as string | null) ?? null,
    empresa: (l.empresa as string | null) ?? null,
    idCentral: (l.id_central as string | null) ?? null,
    descricao: String(l.descricao),
    autor: (l.autor as string | null) ?? null,
    sistema: (l.sistema as string | null) ?? null,
    responsavel: (l.responsavel as string | null) ?? null,
    recebidaEm: ms(l.recebida_em as Date)!,
  };
}
