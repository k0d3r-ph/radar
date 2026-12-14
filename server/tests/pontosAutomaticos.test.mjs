import test from 'node:test';
import assert from 'node:assert/strict';
import { LancarPontosAutomaticos } from '../dist/application/use-cases/LancarPontosAutomaticos.js';
import { lerConfigPontuacao, montarAcoesPontuacao, pontosTreinamento, avaliarGolCliente } from '../dist/domain/pontuacaoGamificacao.js';
import { firestoreMemoria } from './helpers/firestoreMemoria.mjs';

const agora = Date.parse('2026-11-30T12:00:00-03:00');
const dia = 86_400_000;
const vigencia = Date.parse('2026-11-01T00:00:00-03:00');
const config = { pontos: { gol_no_prazo: 3, gol_fora_prazo: 1, validacao_aprovada: 2 }, vigenteDesde: { gol_no_prazo: vigencia, gol_fora_prazo: vigencia, validacao_aprovada: vigencia } };

function setup(extra = [], cfg = config) {
  const { db, data } = firestoreMemoria([
    ['configuracoes/pontuacaoGamificacao', cfg],
    ['usuarios/u1', { role: 'treinador', nome: 'Ana Souza' }],
    ['usuarios/u2', { role: 'treinador', nome: 'Bruno Lima' }],
    // No prazo: entrou 05/11, Gol 20/11.
    ['empresas/e1', { nomeEmpresa: 'Cliente A', responsavel: 'Ana', dataEntrada: '2026-11-05' }],
    ['ocorrencias/o1', { empresa: 'Cliente A', tipo: 'Gol', dataOcorrencia: Date.parse('2026-11-20T10:00:00-03:00') }],
    // Fora do prazo: entrou 01/10, Gol 15/11.
    ['empresas/e2', { nomeEmpresa: 'Cliente B', responsavel: 'Ana', dataEntrada: '2026-10-01' }],
    ['ocorrencias/o2', { empresa: 'cliente b ', tipo: 'Gol', dataOcorrencia: Date.parse('2026-11-15T10:00:00-03:00') }],
    // Gol antes da vigência: não pontua.
    ['empresas/e3', { nomeEmpresa: 'Cliente C', responsavel: 'Ana', dataEntrada: '2026-10-01' }],
    ['ocorrencias/o3', { empresa: 'Cliente C', tipo: 'Gol', dataOcorrencia: Date.parse('2026-10-20T10:00:00-03:00') }],
    // Validação: reprovada na 1ª, aprovada na 2ª e na 3ª — só a 2ª pontua, para quem aplicou.
    ['validacao_tentativas/t1', { empresaId: 'e1', empresa: 'Cliente A', treinadorId: 'u2', treinadorNome: 'Bruno Lima', status: 'concluida', aprovada: false, percentual: 60, numero: 1, concluidaEm: agora - 6 * dia }],
    ['validacao_tentativas/t2', { empresaId: 'e1', empresa: 'Cliente A', treinadorId: 'u2', treinadorNome: 'Bruno Lima', status: 'concluida', aprovada: true, percentual: 85, numero: 2, concluidaEm: agora - 3 * dia }],
    ['validacao_tentativas/t3', { empresaId: 'e1', empresa: 'Cliente A', treinadorId: 'u1', treinadorNome: 'Ana Souza', status: 'concluida', aprovada: true, percentual: 90, numero: 3, concluidaEm: agora - dia }],
    ...extra,
  ]);
  const indice = { dados: async nome => [...data].filter(([k]) => k.startsWith(`${nome}/`) && k.split('/').length === 2).map(([k, v]) => ({ ...structuredClone(v), id: k.split('/')[1] })) };
  return { db, data, job: new LancarPontosAutomaticos(db, indice) };
}
const pontosLancados = data => [...data].filter(([k]) => k.startsWith('gamificacao_pontos/')).map(([, v]) => v);

test('lança Gol no prazo, Gol fora do prazo e a 1ª validação aprovada, uma única vez', async () => {
  const { data, job } = setup();
  assert.equal(await job.execute(agora), 3);
  const lancados = pontosLancados(data);
  const porTipo = Object.fromEntries(lancados.map(l => [l.tipoAcao, l]));
  assert.equal(porTipo.gol_no_prazo.pontos, 3);
  assert.equal(porTipo.gol_no_prazo.treinadorId, 'u1');
  assert.equal(porTipo.gol_no_prazo.treinamentoEmpresa, 'Cliente A');
  assert.equal(porTipo.gol_fora_prazo.pontos, 1);
  assert.equal(porTipo.validacao_aprovada.pontos, 2);
  assert.equal(porTipo.validacao_aprovada.treinadorId, 'u2');
  assert.match(porTipo.validacao_aprovada.descricao, /85%.*tentativa 2/);
  assert.equal(await job.execute(agora + dia), 0);
  assert.equal(pontosLancados(data).length, 3);
});

test('lançamento excluído não volta a ser criado', async () => {
  const { data, job } = setup();
  await job.execute(agora);
  const chave = [...data.keys()].find(k => k.startsWith('gamificacao_pontos/'));
  data.delete(chave);
  assert.equal(await job.execute(agora + dia), 0);
  assert.equal(pontosLancados(data).length, 2);
});

test('pedido durante uma rodada roda de novo ao terminar (validação aprovada pontua na hora)', async () => {
  const { db, data } = setup();
  const ler = nome => [...data].filter(([k]) => k.startsWith(`${nome}/`) && k.split('/').length === 2).map(([k, v]) => ({ ...structuredClone(v), id: k.split('/')[1] }));
  // Segura a 1ª rodada no meio da leitura, depois de ela já ter lido as tentativas.
  let liberar;
  const portao = new Promise(r => { liberar = r; });
  let segurar = true;
  const indice = { dados: async nome => { const docs = ler(nome); if (nome === 'empresas' && segurar) { segurar = false; await portao; } return docs; } };
  const job = new LancarPontosAutomaticos(db, indice);

  const primeira = job.execute(agora);
  await new Promise(r => setImmediate(r));
  // Validação aprovada concluída enquanto a rodada está em andamento.
  data.set('validacao_tentativas/t4', { empresaId: 'e2', empresa: 'Cliente B', treinadorId: 'u1', treinadorNome: 'Ana Souza', status: 'concluida', aprovada: true, percentual: 80, numero: 1, concluidaEm: agora - dia });
  assert.equal(await job.execute(), 0);
  liberar();
  assert.equal(await primeira, 3);

  // A rodada extra (sem esperar os 5 minutos) lança a aprovação nova.
  for (let i = 0; i < 100 && pontosLancados(data).length < 4; i++) await new Promise(r => setTimeout(r, 10));
  const validacoes = pontosLancados(data).filter(l => l.tipoAcao === 'validacao_aprovada');
  assert.equal(validacoes.length, 2);
  assert.ok(validacoes.some(l => l.treinamentoEmpresa === 'Cliente B' && l.treinadorId === 'u1'));
});

test('sem valor definido ou sem vigência, a ação automática não lança nada', async () => {
  const { data, job } = setup([], { pontos: { gol_no_prazo: null, validacao_aprovada: 2 }, vigenteDesde: { gol_no_prazo: vigencia } });
  assert.equal(await job.execute(agora), 0);
  assert.equal(pontosLancados(data).length, 0);
  const vazio = setup([], {});
  assert.equal(await vazio.job.execute(agora), 0);
});

test('Gol de cliente cancelado, ongoing ou retirado do indicador não pontua', () => {
  const ocorrencias = [{ empresa: 'X', tipo: 'Gol', dataOcorrencia: agora }];
  for (const flags of [{ isCancelled: true }, { isOngoing: true }, { excluidoIndicadorGol: true }, { conclusaoUnilateralCapacitacao: true }]) {
    assert.equal(avaliarGolCliente({ nomeEmpresa: 'X', dataEntrada: '2026-11-20', ...flags }, ocorrencias), null);
  }
  assert.equal(avaliarGolCliente({ nomeEmpresa: 'X', dataEntrada: '2026-11-20' }, ocorrencias).noPrazo, true);
  // Exatamente no limite de 30 dias ainda é no prazo.
  const limite = Date.parse('2026-10-31T00:00:00-03:00');
  assert.equal(avaliarGolCliente({ nomeEmpresa: 'X', dataEntrada: '2026-10-01' }, [{ ...ocorrencias[0], dataOcorrencia: limite }]).noPrazo, true);
  assert.equal(avaliarGolCliente({ nomeEmpresa: 'X', dataEntrada: '2026-10-01' }, [{ ...ocorrencias[0], dataOcorrencia: limite + 1 }]).noPrazo, false);
});

test('configuração: valores do Master, ações personalizadas e treinamento preservando o valor já lançado', () => {
  const cfg = lerConfigPontuacao({
    pontos: { treinamento: 2, nova_doc: 'x', gol_no_prazo: null, chamado_falha: 999 },
    personalizadas: [
      { tipo: 'custom_palestra', label: 'Palestra', pontos: 4 },
      { tipo: 'custom_palestra', label: 'Duplicada', pontos: 1 },
      { tipo: 'invalido', label: 'Sem prefixo', pontos: 1 },
      { tipo: 'custom_sem_pontos', label: 'Sem pontos' },
    ],
  });
  const acoes = Object.fromEntries(montarAcoesPontuacao(cfg).map(a => [a.tipo, a]));
  assert.equal(acoes.treinamento.pontos, 2);
  assert.equal(acoes.nova_doc.pontos, 3);
  assert.equal(acoes.chamado_falha.pontos, -1);
  assert.equal(acoes.gol_no_prazo.pontos, null);
  assert.equal(acoes.custom_palestra.label, 'Palestra');
  assert.equal(acoes.custom_sem_pontos, undefined);
  assert.equal(acoes.invalido, undefined);
  assert.equal(pontosTreinamento(cfg, false), 2);
  assert.equal(pontosTreinamento(cfg, true, 1), 0);
  assert.equal(pontosTreinamento(cfg, false, 1), 1);
  assert.equal(pontosTreinamento(cfg, false, 0), 2);
});
