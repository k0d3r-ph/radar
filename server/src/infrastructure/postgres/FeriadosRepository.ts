import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { RepositorioFeriados } from '../../domain/interfaces/RepositorioFeriados.js';
import type { AjusteFeriadoNacional, CalendarioFeriados, FeriadoProprio } from '../../domain/feriados.js';

type DadosLinha =
  | { tipo: 'proprio'; nome: string; data: string; todoAno: boolean }
  | { tipo: 'ajuste'; codigo: string; ano: number | null; oculto: boolean; nome?: string; data?: string };

const PREFIXO_PROPRIO = 'proprio:';
const idAjuste = (codigo: string, ano: number | null) => `ajuste:${codigo}:${ano ?? 'todos'}`;

function proprio(id: string, dados: Extract<DadosLinha, { tipo: 'proprio' }>): FeriadoProprio {
  return { id, nome: dados.nome, data: dados.data, todoAno: dados.todoAno };
}

/** Calendário de feriados do chat no PostgreSQL (migração 13: `whatsapp_feriados`). */
export class FeriadosRepository implements RepositorioFeriados {
  constructor(private readonly pool: pg.Pool) {}

  async carregar(): Promise<CalendarioFeriados> {
    const { rows } = await this.pool.query<{ id: string; dados: DadosLinha }>('select id, dados from whatsapp_feriados order by id');
    const calendario: CalendarioFeriados = { proprios: [], ajustes: [] };
    for (const { id, dados } of rows) {
      if (dados.tipo === 'proprio') calendario.proprios.push(proprio(id, dados));
      else {
        const { codigo, ano, oculto, nome, data } = dados;
        calendario.ajustes.push({ codigo, ano, oculto, ...(nome ? { nome } : {}), ...(data ? { data } : {}) });
      }
    }
    return calendario;
  }

  async contarProprios(): Promise<number> {
    const { rows } = await this.pool.query<{ total: string }>(
      `select count(*) as total from whatsapp_feriados where dados ->> 'tipo' = 'proprio'`,
    );
    return Number(rows[0]?.total ?? 0);
  }

  async criarProprio(dados: Omit<FeriadoProprio, 'id'>, porNome: string | null): Promise<FeriadoProprio> {
    const id = `${PREFIXO_PROPRIO}${randomUUID()}`;
    const linha: DadosLinha = { tipo: 'proprio', ...dados };
    await this.pool.query(
      'insert into whatsapp_feriados (id, dados, atualizado_por_nome) values ($1, $2::jsonb, $3)',
      [id, JSON.stringify(linha), porNome],
    );
    return proprio(id, linha);
  }

  async atualizarProprio(id: string, dados: Omit<FeriadoProprio, 'id'>, porNome: string | null): Promise<FeriadoProprio | null> {
    if (!id.startsWith(PREFIXO_PROPRIO)) return null;
    const linha: DadosLinha = { tipo: 'proprio', ...dados };
    const { rowCount } = await this.pool.query(
      'update whatsapp_feriados set dados = $2::jsonb, atualizado_em = now(), atualizado_por_nome = $3 where id = $1',
      [id, JSON.stringify(linha), porNome],
    );
    return (rowCount ?? 0) > 0 ? proprio(id, linha) : null;
  }

  async excluirProprio(id: string): Promise<boolean> {
    if (!id.startsWith(PREFIXO_PROPRIO)) return false;
    const { rowCount } = await this.pool.query('delete from whatsapp_feriados where id = $1', [id]);
    return (rowCount ?? 0) > 0;
  }

  async salvarAjuste(ajuste: AjusteFeriadoNacional, porNome: string | null): Promise<void> {
    const linha: DadosLinha = { tipo: 'ajuste', ...ajuste };
    await this.pool.query(
      `insert into whatsapp_feriados (id, dados, atualizado_por_nome) values ($1, $2::jsonb, $3)
       on conflict (id) do update set dados = excluded.dados, atualizado_em = now(), atualizado_por_nome = excluded.atualizado_por_nome`,
      [idAjuste(ajuste.codigo, ajuste.ano), JSON.stringify(linha), porNome],
    );
  }

  async removerAjustes(codigo: string, anos: (number | null)[]): Promise<void> {
    if (!anos.length) return;
    await this.pool.query('delete from whatsapp_feriados where id = any($1::text[])', [anos.map((ano) => idAjuste(codigo, ano))]);
  }
}
