import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { RepositorioMensagensAutomaticas } from '../../domain/interfaces/RepositorioMensagensAutomaticas.js';
import type { DadosMensagemAutomatica, MensagemAutomatica } from '../../domain/mensagensAutomaticas.js';

type Linha = {
  id: string;
  regra: DadosMensagemAutomatica;
  criada_em: Date;
  atualizada_em: Date;
  atualizada_por_nome: string | null;
};

const COLUNAS = 'id, regra, criada_em, atualizada_em, atualizada_por_nome';

function mensagem(linha: Linha): MensagemAutomatica {
  const { nome, texto, ativa, intervaloHoras, quando } = linha.regra;
  return {
    id: linha.id, nome, texto, ativa, intervaloHoras, quando,
    criadaEm: new Date(linha.criada_em).getTime(),
    atualizadaEm: new Date(linha.atualizada_em).getTime(),
    atualizadaPorNome: linha.atualizada_por_nome,
  };
}

const regra = ({ nome, texto, ativa, intervaloHoras, quando }: DadosMensagemAutomatica) =>
  JSON.stringify({ nome, texto, ativa, intervaloHoras, quando });

/** Mensagens automáticas do chat no PostgreSQL (migração 12). */
export class MensagensAutomaticasRepository implements RepositorioMensagensAutomaticas {
  constructor(private readonly pool: pg.Pool) {}

  async listar(): Promise<MensagemAutomatica[]> {
    const { rows } = await this.pool.query<Linha>(`select ${COLUNAS} from whatsapp_mensagens_automaticas order by criada_em, id`);
    return rows.map(mensagem);
  }

  async criar(dados: DadosMensagemAutomatica, porNome: string | null): Promise<MensagemAutomatica> {
    const { rows } = await this.pool.query<Linha>(
      `insert into whatsapp_mensagens_automaticas (id, regra, atualizada_por_nome) values ($1, $2::jsonb, $3) returning ${COLUNAS}`,
      [randomUUID(), regra(dados), porNome],
    );
    return mensagem(rows[0]);
  }

  async atualizar(id: string, dados: DadosMensagemAutomatica, porNome: string | null): Promise<MensagemAutomatica | null> {
    const { rows } = await this.pool.query<Linha>(
      `update whatsapp_mensagens_automaticas set regra = $2::jsonb, atualizada_em = now(), atualizada_por_nome = $3
        where id = $1 returning ${COLUNAS}`,
      [id, regra(dados), porNome],
    );
    return rows[0] ? mensagem(rows[0]) : null;
  }

  async excluir(id: string): Promise<boolean> {
    const { rowCount } = await this.pool.query('delete from whatsapp_mensagens_automaticas where id = $1', [id]);
    return (rowCount ?? 0) > 0;
  }

  async reservarEnvio(conversaId: string, mensagemId: string, agora: number, naoAntesDe: number): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `insert into whatsapp_envios_automaticos (conversa_id, mensagem_automatica_id, enviado_em)
       values ($1, $2, to_timestamp($3 / 1000.0))
       on conflict (conversa_id, mensagem_automatica_id) do update set enviado_em = excluded.enviado_em
        where whatsapp_envios_automaticos.enviado_em < to_timestamp($4 / 1000.0)`,
      [conversaId, mensagemId, agora, naoAntesDe],
    );
    return (rowCount ?? 0) > 0;
  }

  async liberarEnvio(conversaId: string, mensagemId: string, agora: number): Promise<void> {
    await this.pool.query(
      `delete from whatsapp_envios_automaticos
        where conversa_id = $1 and mensagem_automatica_id = $2 and enviado_em = to_timestamp($3 / 1000.0)`,
      [conversaId, mensagemId, agora],
    );
  }

  async ultimaMensagemDaEquipe(conversaId: string): Promise<number | null> {
    const { rows } = await this.pool.query<{ ultima: Date | null }>(
      // Usa o índice (conversa_id, enviada_em desc): lê só as mais recentes da conversa.
      `select enviada_em as ultima from whatsapp_mensagens
        where conversa_id = $1 and de_mim order by enviada_em desc limit 1`,
      [conversaId],
    );
    return rows[0]?.ultima ? new Date(rows[0].ultima).getTime() : null;
  }
}
