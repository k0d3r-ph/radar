/**
 * Retrato do painel "Indicadores de Treinamento" (bolsa) em datas escolhidas, para
 * apresentações: recalcula os 5 cards como se o painel estivesse aberto em cada data.
 * Só LÊ o banco (nenhuma gravação).
 *
 * O painel não guarda histórico, então o retrato de uma data passada é uma reconstrução com
 * os dados de hoje: o relógio é simulado e os registros criados depois da data (ocorrências,
 * respostas de CSAT, avaliações de validação) são deixados de fora. Alterações feitas
 * depois em cadastros já existentes (status, responsável, datas corrigidas) não têm como
 * ser desfeitas e entram como estão hoje.
 *
 * Os cálculos reaproveitam os utilitários do painel (app/src/utils); a "cola" entre eles
 * espelha BolsaIndicadoresTreinamento.tsx, que não pode ser importado aqui (React e CSS).
 *
 * Uso na VPS (a partir de /opt/radar, depois do git pull; a imagem da API já tem tsx e pg):
 *   docker compose run --rm --no-deps -v /opt/radar:/repo:ro api \
 *     npx --no-install tsx /repo/server/scripts/retratoPainelTreinamento.ts 2026-12-08 2026-12-15
 *
 * Datas: AAAA-MM-DD (fim do dia, 23:59, ou o momento atual se for hoje) ou AAAA-MM-DDTHH:MM.
 * Conexão: DATABASE_URL ou POSTGRES_* do ambiente, como a API.
 */
process.env.TZ = 'America/Sao_Paulo';

import { createRequire } from 'node:module';
import path from 'node:path';
import type { Empresa, LancamentoPonto, Ocorrencia } from '../../app/src/types.js';
import type { TentativaValidacao } from '../src/domain/validacaoConhecimento.js';

// ---------------------------------------------------------------------------------------------
// Relógio simulado: Date.now() e new Date() sem argumentos devolvem o instante do retrato, para
// os utilitários que leem "agora" (ex.: prazo do Gol) calcularem como naquela data.
const DataReal = Date;
let instanteSimulado: number | null = null;
class DataSimulada extends DataReal {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(instanteSimulado ?? DataReal.now());
    else super(...(args as [number, number]));
  }
  static now(): number {
    return instanteSimulado ?? DataReal.now();
  }
}
globalThis.Date = DataSimulada as unknown as DateConstructor;

// `pg` vem do node_modules da pasta onde o comando roda (/app no contêiner da API, server/ no
// ambiente local) — o repositório montado na VPS não tem node_modules próprio no server/.
const requireLocal = createRequire(path.join(process.cwd(), 'package.json'));
const pg = requireLocal('pg') as typeof import('pg');

const {
  calcularValorKpiTreinamento,
  construirEventosIndicadoresTreinamento,
  formatarValorKpiTreinamento,
  gerarReferenciasSnapshotSuspensos,
  listarAvaliacoesCsatNoPeriodo,
  listarTreinadoresIndicadoresTreinamento,
} = await import('../../app/src/utils/indicadoresTreinamento.js');
const { calcularGolNoPrazo, calcularNaoRealizadosGolTreinamento } = await import('../../app/src/utils/golTreinamento.js');
const { calcularValidacaoPorCliente, minimoPreviaParcial } = await import('../../app/src/utils/validacaoConhecimentoIndicadores.js');
const { atuaComoTreinador } = await import('../../app/src/utils/perfis.js');

// ---------------------------------------------------------------------------------------------
// Configuração dos cards — mesmas metas padrão e limites de BolsaIndicadoresTreinamento.tsx.
type ChaveBolsa = 'golNoPrazo' | 'clientesSuspensos' | 'validacaoConhecimento' | 'contatosSuporteTreinamento' | 'csatTreinamento';

const CARDS: { chave: ChaveBolsa; titulo: string; periodo: string; menorEhMelhor: boolean; meta: number; min: number; max: number }[] = [
  { chave: 'golNoPrazo', titulo: 'Gol no Prazo', periodo: 'mês até a data', menorEhMelhor: false, meta: 100, min: 0, max: 100 },
  { chave: 'clientesSuspensos', titulo: 'Suspensos', periodo: 'na data', menorEhMelhor: true, meta: 5, min: 0, max: 999 },
  { chave: 'validacaoConhecimento', titulo: 'Validação do Conhecimento', periodo: 'mês até a data', menorEhMelhor: false, meta: 80, min: 0, max: 100 },
  { chave: 'contatosSuporteTreinamento', titulo: 'Contatos Suporte', periodo: 'no dia', menorEhMelhor: true, meta: 1, min: 0, max: 999 },
  { chave: 'csatTreinamento', titulo: 'CSAT', periodo: 'mês até a data', menorEhMelhor: false, meta: 4.8, min: 1, max: 5 },
];

/** Mesmo critério de isEmpresaInterna (app/src/services/empresas.ts, que depende do Firebase). */
function isEmpresaInterna(empresa: Pick<Empresa, 'nomeEmpresa'>): boolean {
  const nome = (empresa.nomeEmpresa || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return nome === 'systemsat';
}

// ---------------------------------------------------------------------------------------------
// Datas pedidas.
function lerReferencia(texto: string): { instante: number; rotulo: string; parcial: boolean } {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(texto.trim());
  if (!m) throw new Error(`Data inválida: "${texto}". Use AAAA-MM-DD ou AAAA-MM-DDTHH:MM.`);
  const [, a, mes, d, h, min] = m;
  const agoraReal = DataReal.now();
  let instante = h
    ? new DataReal(+a, +mes - 1, +d, +h, +min, 59, 999).getTime()
    : new DataReal(+a, +mes - 1, +d, 23, 59, 59, 999).getTime();
  const parcial = instante > agoraReal;
  if (parcial) instante = agoraReal;
  const data = new DataReal(instante);
  const rotulo = `${d}/${mes}${h || parcial ? ` ${String(data.getHours()).padStart(2, '0')}:${String(data.getMinutes()).padStart(2, '0')}` : ''}`;
  return { instante, rotulo, parcial };
}

const argumentos = process.argv.slice(2);
if (argumentos.length === 0) {
  console.error('Informe ao menos uma data. Ex.: ... retratoPainelTreinamento.ts 2026-12-08 2026-12-15');
  process.exit(1);
}
const referencias = argumentos.map(lerReferencia).sort((x, y) => x.instante - y.instante);

// ---------------------------------------------------------------------------------------------
// Leitura (somente SELECT), no mesmo formato que /api/dados entrega ao painel: { ...dados, id }.
// Mesmas variáveis e opção de SSL da API (server/src/infrastructure/postgres/conexao.ts).
const url = process.env.DATABASE_URL?.trim();
const ssl = process.env.POSTGRES_SSL === 'true'
  ? { rejectUnauthorized: process.env.POSTGRES_SSL_REJECT_UNAUTHORIZED !== 'false' }
  : undefined;
if (!url && !process.env.POSTGRES_HOST?.trim()) {
  console.error('Conexão com o banco não configurada (DATABASE_URL ou POSTGRES_HOST).');
  process.exit(1);
}
const pool = new pg.Pool(url
  ? { connectionString: url, ssl, max: 2, application_name: 'radar-retrato-painel' }
  : {
      host: process.env.POSTGRES_HOST,
      port: Number(process.env.POSTGRES_PORT) || 5432,
      database: process.env.POSTGRES_DB || 'radar',
      user: process.env.POSTGRES_USER || 'radar',
      password: process.env.POSTGRES_PASSWORD,
      ssl,
      max: 2,
      application_name: 'radar-retrato-painel',
    });

async function lerTabela<T>(tabela: string): Promise<T[]> {
  const { rows } = await pool.query<{ id: string; dados: Record<string, unknown> }>(`select id, dados from ${tabela}`);
  return rows.map((r) => ({ ...r.dados, id: r.id }) as T);
}

let empresasTodas: Empresa[], ocorrenciasTodas: Ocorrencia[], lancamentos: LancamentoPonto[];
let tentativasTodas: TentativaValidacao[], usuarios: { nome?: string; role?: string; email?: string; inativo?: boolean }[];
let metasSalvas: Record<string, number> = {};
try {
  [empresasTodas, ocorrenciasTodas, lancamentos, tentativasTodas, usuarios] = await Promise.all([
    lerTabela<Empresa>('empresas'),
    lerTabela<Ocorrencia>('ocorrencias'),
    lerTabela<LancamentoPonto>('gamificacao_pontos'),
    lerTabela<TentativaValidacao>('validacao_tentativas'),
    lerTabela<{ nome?: string; role?: string; email?: string; inativo?: boolean }>('usuarios'),
  ]);
  const { rows } = await pool.query<{ dados: { metas?: Record<string, unknown> } }>(
    `select dados from configuracoes where id = 'metasPainelTreinamento'`,
  );
  for (const [chave, valor] of Object.entries(rows[0]?.dados?.metas ?? {})) {
    if (typeof valor === 'number' && Number.isFinite(valor)) metasSalvas[chave] = valor;
  }
} finally {
  await pool.end();
}

// Mesmo filtro de treinadores da página-mãe (RelatorioIndicadoresTreinamento.tsx).
const nomesTreinadores = usuarios
  .filter((u) => atuaComoTreinador(u.role) && !u.inativo && u.nome?.trim()
    && u.nome.trim().toLowerCase() !== 'painel' && !u.email?.toLowerCase().includes('painel'))
  .map((u) => u.nome!.trim());

const cards = CARDS.map((c) => {
  const salva = metasSalvas[c.chave];
  return typeof salva === 'number' && salva >= c.min && salva <= c.max ? { ...c, meta: salva } : c;
});

// ---------------------------------------------------------------------------------------------
// Cálculo de um retrato.
function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function calcularRetrato(instante: number) {
  instanteSimulado = instante;
  const agora = new Date();

  // Visão dos dados naquele instante: tira o que ainda não existia.
  const empresas = empresasTodas.filter((e) => !isEmpresaInterna(e) && !(e.dataEntrada && e.dataEntrada > isoLocal(agora)));
  const ocorrencias = ocorrenciasTodas
    .filter((o) => (o.createdAt ?? o.dataOcorrencia ?? 0) <= instante)
    .map((o) => (o.csatRespostas
      ? { ...o, csatRespostas: o.csatRespostas.filter((r) => !(typeof r.respondidoEm === 'number' && r.respondidoEm > instante)) }
      : o));
  const tentativas = tentativasTodas.filter((t) => {
    if (typeof t.createdAt === 'number' && t.createdAt > instante) return false;
    // Concluída depois da data: naquele momento estava aberta, com uma validação parcial que
    // não dá para reconstruir — fica de fora.
    if (t.status === 'concluida') return typeof t.concluidaEm === 'number' && t.concluidaEm <= instante;
    if (t.status === 'andamento' || t.status === 'pausada') return (t.parcialAtualizadaEm ?? t.updatedAt) <= instante;
    return false;
  });

  const treinadores = listarTreinadoresIndicadoresTreinamento(nomesTreinadores, lancamentos, ocorrencias);
  const eventos = construirEventosIndicadoresTreinamento(empresas, ocorrencias, lancamentos, treinadores.map((nome) => ({ nome })));

  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
  const fimDoMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 0, 23, 59, 59, 999);
  const inicioDia = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const fimDia = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 23, 59, 59, 999);

  // Gol no Prazo: apurado pelo mês inteiro (ver naApuracaoDoGol no painel).
  const naApuracao = (d: Date) => d.getTime() >= inicioMes.getTime() && d.getTime() <= fimDoMes.getTime();
  const gol = calcularGolNoPrazo(empresas, ocorrencias).filter((r) => naApuracao(r.dataReferencia));
  const golNaoRealizados = calcularNaoRealizadosGolTreinamento(empresas, ocorrencias).filter((r) => naApuracao(r.dataReferencia)).length;
  const golNoPrazo = gol.filter((r) => r.noPrazo).length;

  const minuto = Math.floor(instante / 60000);
  const refsSuspensos = gerarReferenciasSnapshotSuspensos(new Date(minuto * 60000 + 59_999));
  const suspensos = calcularValorKpiTreinamento('clientesSuspensos', eventos, new Date(0), refsSuspensos.atual, null);

  const validacao = calcularValidacaoPorCliente(tentativas, minimoPreviaParcial(metasSalvas))
    .filter((r) => r.dataReferencia >= inicioMes.getTime() && r.dataReferencia <= instante);
  const aprovados = validacao.filter((r) => r.aprovada).length;

  const contatos = calcularValorKpiTreinamento('contatosSuporteTreinamento', eventos, inicioDia, fimDia, null);

  const csat = calcularValorKpiTreinamento('csatTreinamento', eventos, inicioMes, agora, null);
  const avaliacoesCsat = listarAvaliacoesCsatNoPeriodo(eventos, inicioMes, agora, null).length;
  const taxaCsat = calcularValorKpiTreinamento('taxaCsat', eventos, inicioMes, agora, null);

  instanteSimulado = null;
  return {
    valores: {
      golNoPrazo: gol.length ? (golNoPrazo / gol.length) * 100 : null,
      clientesSuspensos: suspensos,
      validacaoConhecimento: validacao.length ? (aprovados / validacao.length) * 100 : null,
      contatosSuporteTreinamento: contatos,
      csatTreinamento: csat,
    } as Record<ChaveBolsa, number | null>,
    detalhes: {
      golNoPrazo: `${golNoPrazo} no prazo · ${gol.filter((r) => r.atingiuGol && !r.noPrazo).length} fora do prazo (realizados) · ${golNaoRealizados} fora do prazo (não realizados)`,
      clientesSuspensos: '',
      validacaoConhecimento: `${aprovados}/${validacao.length} aprovados${validacao.some((r) => r.previa) ? ` (${validacao.filter((r) => r.previa).length} pela prévia)` : ''}`,
      contatosSuporteTreinamento: '',
      csatTreinamento: `${avaliacoesCsat} ${avaliacoesCsat === 1 ? 'avaliação' : 'avaliações'} · taxa CSAT ${taxaCsat === null ? '—' : `${Math.round(taxaCsat)}%`}`,
    } as Record<ChaveBolsa, string>,
  };
}

// ---------------------------------------------------------------------------------------------
// Saída em Markdown, pronta para colar.
function formatar(chave: ChaveBolsa, valor: number | null): string {
  if (chave === 'golNoPrazo' || chave === 'validacaoConhecimento') return valor === null ? '—' : `${Math.round(valor)}%`;
  return formatarValorKpiTreinamento(chave, valor);
}

function formatarDelta(chave: ChaveBolsa, delta: number): string {
  const sinal = delta > 0 ? '+' : delta < 0 ? '−' : '';
  const abs = Math.abs(delta);
  if (chave === 'golNoPrazo' || chave === 'validacaoConhecimento') return `${sinal}${Math.round(abs)} p.p.`;
  if (chave === 'csatTreinamento') return `${sinal}${abs.toFixed(1).replace('.', ',')}`;
  return `${sinal}${Math.round(abs)}`;
}

function situacaoMeta(card: (typeof cards)[number], valor: number | null): string {
  if (valor === null) return 'sem dados';
  const ok = card.menorEhMelhor ? valor <= card.meta : valor >= card.meta;
  return ok ? 'dentro da meta' : 'fora da meta';
}

const retratos = referencias.map((r) => ({ ...r, ...calcularRetrato(r.instante) }));
const primeiro = retratos[0];
const ultimo = retratos[retratos.length - 1];

const linhas: string[] = [];
linhas.push('# Indicadores de Treinamento — retrato do painel');
linhas.push('');
linhas.push(`| Indicador | Período | Meta | ${retratos.map((r) => r.rotulo).join(' | ')}${retratos.length > 1 ? ' | Variação' : ''} |`);
linhas.push(`|---|---|---|${retratos.map(() => '---|').join('')}${retratos.length > 1 ? '---|' : ''}`);
for (const card of cards) {
  const meta = `${card.menorEhMelhor ? '≤' : '≥'} ${formatar(card.chave, card.meta)}`;
  const colunas = retratos.map((r) => `${formatar(card.chave, r.valores[card.chave])} (${situacaoMeta(card, r.valores[card.chave])})`);
  let variacao = '';
  if (retratos.length > 1) {
    const a = primeiro.valores[card.chave];
    const b = ultimo.valores[card.chave];
    if (a === null || b === null) variacao = '—';
    else if (b === a) variacao = 'estável';
    else variacao = `${formatarDelta(card.chave, b - a)} (${(card.menorEhMelhor ? b < a : b > a) ? 'melhor' : 'pior'})`;
  }
  linhas.push(`| ${card.titulo} | ${card.periodo} | ${meta} | ${colunas.join(' | ')}${retratos.length > 1 ? ` | ${variacao}` : ''} |`);
}
linhas.push('');
linhas.push('## Detalhes');
for (const r of retratos) {
  linhas.push('');
  linhas.push(`**${r.rotulo}${r.parcial ? ' (dia em andamento)' : ''}**`);
  for (const card of cards) {
    if (r.detalhes[card.chave]) linhas.push(`- ${card.titulo}: ${r.detalhes[card.chave]}`);
  }
}
linhas.push('');
linhas.push('## Como ler');
linhas.push('- "Mês até a data": Gol no Prazo, Validação e CSAT acumulam desde o dia 1 do mês até a data do retrato.');
linhas.push('- Contatos Suporte é o total do próprio dia (só dúvidas de clientes em treinamento, dentro do expediente).');
linhas.push('- Datas passadas foram recalculadas com os dados atuais: registros criados depois ficaram de fora, mas correções feitas depois em cadastros já existentes entram como estão hoje.');
if (ultimo.parcial) linhas.push(`- ${ultimo.rotulo}: o dia ainda não terminou; Contatos Suporte e os acumulados do mês podem mudar até o fim do dia.`);

console.log(linhas.join('\n'));
