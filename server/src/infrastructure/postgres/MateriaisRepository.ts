import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { AlteracaoItemMaterial, RepositorioMateriais } from '../../domain/interfaces/RepositorioMateriais.js';
import { validarNovaOrdem, type ImagemMaterial, type ItemMaterial, type SecaoMaterial } from '../../domain/materiaisChat.js';

type LinhaItem = {
  id: string;
  secao_id: string;
  titulo: string;
  link: string | null;
  mime: string;
  tamanho: number;
  ordem: number;
  atualizado_em: Date;
  atualizado_por_nome: string | null;
};

const COLUNAS_ITEM = 'id, secao_id, titulo, link, mime, tamanho, ordem, atualizado_em, atualizado_por_nome';

function item(linha: LinhaItem): ItemMaterial {
  return {
    id: linha.id,
    secaoId: linha.secao_id,
    titulo: linha.titulo,
    link: linha.link ?? null,
    mime: linha.mime,
    tamanho: Number(linha.tamanho),
    ordem: Number(linha.ordem),
    atualizadoEm: new Date(linha.atualizado_em).getTime(),
    atualizadoPorNome: linha.atualizado_por_nome,
  };
}

/** Materiais do chat no PostgreSQL (migração 11). Escritas com mais de um passo usam transação. */
export class MateriaisRepository implements RepositorioMateriais {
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

  async listar(): Promise<SecaoMaterial[]> {
    const [secoes, itens] = await Promise.all([
      this.pool.query<{ id: string; nome: string; ordem: number }>('select id, nome, ordem from materiais_secoes order by ordem, criada_em, id'),
      this.pool.query<LinhaItem>(`select ${COLUNAS_ITEM} from materiais_itens order by ordem, criado_em, id`),
    ]);
    const porSecao = new Map<string, ItemMaterial[]>();
    for (const linha of itens.rows) {
      const lista = porSecao.get(linha.secao_id) ?? [];
      lista.push(item(linha));
      porSecao.set(linha.secao_id, lista);
    }
    return secoes.rows.map((s) => ({ id: s.id, nome: s.nome, ordem: Number(s.ordem), itens: porSecao.get(s.id) ?? [] }));
  }

  async imagem(itemId: string): Promise<(ImagemMaterial & { titulo: string }) | null> {
    const { rows } = await this.pool.query<{ dados: Buffer; mime: string; titulo: string }>(
      'select dados, mime, titulo from materiais_itens where id = $1', [itemId],
    );
    return rows[0] ? { dados: rows[0].dados, mime: rows[0].mime, titulo: rows[0].titulo } : null;
  }

  async criarSecao(nome: string): Promise<SecaoMaterial> {
    const { rows } = await this.pool.query<{ id: string; nome: string; ordem: number }>(
      `insert into materiais_secoes (id, nome, ordem)
       values ($1, $2, coalesce((select max(ordem) + 1 from materiais_secoes), 0))
       returning id, nome, ordem`,
      [randomUUID(), nome],
    );
    return { ...rows[0], ordem: Number(rows[0].ordem), itens: [] };
  }

  async renomearSecao(id: string, nome: string): Promise<SecaoMaterial | null> {
    const { rows } = await this.pool.query<{ id: string; nome: string; ordem: number }>(
      'update materiais_secoes set nome = $2 where id = $1 returning id, nome, ordem', [id, nome],
    );
    if (!rows[0]) return null;
    const itens = await this.pool.query<LinhaItem>(
      `select ${COLUNAS_ITEM} from materiais_itens where secao_id = $1 order by ordem, criado_em, id`, [id],
    );
    return { ...rows[0], ordem: Number(rows[0].ordem), itens: itens.rows.map(item) };
  }

  async excluirSecao(id: string): Promise<number | null> {
    return this.transacao(async (cliente) => {
      const contagem = await cliente.query<{ total: string }>('select count(*) as total from materiais_itens where secao_id = $1', [id]);
      const apagada = await cliente.query('delete from materiais_secoes where id = $1', [id]);
      return apagada.rowCount ? Number(contagem.rows[0].total) : null;
    });
  }

  async ordenarSecoes(ids: unknown): Promise<void> {
    await this.transacao(async (cliente) => {
      const atuais = await cliente.query<{ id: string }>('select id from materiais_secoes for update');
      const ordem = validarNovaOrdem(ids, atuais.rows.map((r) => r.id));
      await cliente.query(
        'update materiais_secoes s set ordem = n.ordem from unnest($1::text[]) with ordinality as n(id, ordem) where s.id = n.id',
        [ordem],
      );
    });
  }

  async criarItem(
    secaoId: string,
    titulo: string,
    imagem: ImagemMaterial,
    autorNome: string | null,
    link: string | null = null,
  ): Promise<ItemMaterial | null> {
    const { rows } = await this.pool.query<LinhaItem>(
      `insert into materiais_itens (id, secao_id, titulo, mime, tamanho, dados, ordem, atualizado_por_nome, link)
       select $1, s.id, $3, $4, $5, $6,
              coalesce((select max(ordem) + 1 from materiais_itens where secao_id = s.id), 0), $7, $8
         from materiais_secoes s where s.id = $2
       returning ${COLUNAS_ITEM}`,
      [randomUUID(), secaoId, titulo, imagem.mime, imagem.dados.length, imagem.dados, autorNome, link],
    );
    return rows[0] ? item(rows[0]) : null;
  }

  async alterarItem(id: string, alteracao: AlteracaoItemMaterial, autorNome: string | null): Promise<ItemMaterial | null> {
    return this.transacao(async (cliente) => {
      const atual = await cliente.query<{ secao_id: string }>('select secao_id from materiais_itens where id = $1 for update', [id]);
      if (!atual.rows[0]) return null;
      const mudaSecao = alteracao.secaoId !== undefined && alteracao.secaoId !== atual.rows[0].secao_id;
      if (mudaSecao) {
        const destino = await cliente.query('select 1 from materiais_secoes where id = $1 for update', [alteracao.secaoId]);
        if (!destino.rowCount) return null;
      }
      const { rows } = await cliente.query<LinhaItem>(
        `update materiais_itens set
           titulo = coalesce($2, titulo),
           secao_id = coalesce($3, secao_id),
           ordem = case when $3::text is null then ordem
                        else coalesce((select max(ordem) + 1 from materiais_itens where secao_id = $3), 0) end,
           mime = coalesce($4, mime),
           tamanho = coalesce($5, tamanho),
           dados = coalesce($6, dados),
           link = case when $8::boolean then $9::text else link end,
           atualizado_em = now(),
           atualizado_por_nome = $7
         where id = $1
         returning ${COLUNAS_ITEM}`,
        [
          id,
          alteracao.titulo ?? null,
          mudaSecao ? alteracao.secaoId : null,
          alteracao.imagem?.mime ?? null,
          alteracao.imagem?.dados.length ?? null,
          alteracao.imagem?.dados ?? null,
          autorNome,
          alteracao.link !== undefined,
          alteracao.link ?? null,
        ],
      );
      return rows[0] ? item(rows[0]) : null;
    });
  }

  async excluirItem(id: string): Promise<boolean> {
    const { rowCount } = await this.pool.query('delete from materiais_itens where id = $1', [id]);
    return !!rowCount;
  }

  async ordenarItens(secaoId: string, ids: unknown): Promise<boolean> {
    return this.transacao(async (cliente) => {
      const secao = await cliente.query('select 1 from materiais_secoes where id = $1 for update', [secaoId]);
      if (!secao.rowCount) return false;
      const atuais = await cliente.query<{ id: string }>('select id from materiais_itens where secao_id = $1 for update', [secaoId]);
      const ordem = validarNovaOrdem(ids, atuais.rows.map((r) => r.id));
      await cliente.query(
        'update materiais_itens i set ordem = n.ordem from unnest($1::text[]) with ordinality as n(id, ordem) where i.id = n.id',
        [ordem],
      );
      return true;
    });
  }
}
