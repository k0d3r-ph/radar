import assert from 'node:assert/strict';
import test from 'node:test';
import { TransferirOcorrencia, lerPedidoTransferencia } from '../dist/application/use-cases/TransferirOcorrencia.js';

function database(extra = []) {
  const data = new Map([
    ['ocorrencias/o1', { responsavel: 'Pedro Master', gamificacaoPontoId: 'p1', gamificacaoDescontoPontoId: 'd1', updatedAt: 10, atualizacoes: [] }],
    ['ocorrencias/o2', { responsavel: 'Pedro Master', updatedAt: 10 }],
    ['gamificacao_pontos/p1', { treinadorId: 'master1', treinadorNome: 'Pedro Master', tipoAcao: 'treinamento', pontos: 3 }],
    ['gamificacao_pontos/d1', { treinadorId: 'outro', treinadorNome: 'Outro', tipoAcao: 'desconto_suporte', pontos: -1 }],
    ['usuarios/treinador1', { nome: 'ana DA silva', role: 'treinador' }],
    ['usuarios/cs1', { nome: 'Carla', role: 'cs' }],
    ['usuarios/inativo', { nome: 'Bruno', role: 'treinador', inativo: true }],
    ['usuarios/painel', { nome: 'Painel', role: 'painel' }],
    ...extra,
  ]);
  const collection = name => ({ doc: id => ({ path: `${name}/${id}`, id }) });
  return { data, collection, runTransaction: async callback => {
    const writes = [];
    const result = await callback({
      get: async ref => ({ exists: data.has(ref.path), data: () => structuredClone(data.get(ref.path)) }),
      update: (ref, dados) => writes.push(() => data.set(ref.path, { ...data.get(ref.path), ...dados })),
    });
    writes.forEach(write => write());
    return result;
  } };
}

test('transfere ocorrência e o ponto vinculado, sem mexer no desconto do Suporte', async () => {
  const db = database();
  const r = await new TransferirOcorrencia(db).execute('o1', { destinoUid: 'treinador1', updatedAtEsperado: 10 }, 'master', 'Pedro');
  assert.equal(r.responsavel, 'Ana da Silva');
  assert.equal(r.pontosTransferidos, true);
  assert.equal(db.data.get('ocorrencias/o1').responsavel, 'Ana da Silva');
  assert.match(db.data.get('ocorrencias/o1').atualizacoes[0].descricao, /Pedro Master → Ana da Silva/);
  assert.deepEqual(
    [db.data.get('gamificacao_pontos/p1').treinadorId, db.data.get('gamificacao_pontos/p1').treinadorNome, db.data.get('gamificacao_pontos/p1').pontos],
    ['treinador1', 'Ana da Silva', 3],
  );
  assert.equal(db.data.get('gamificacao_pontos/d1').treinadorId, 'outro');
});

test('somente master transfere', async () => {
  for (const role of ['treinador', 'cs', 'suporte', 'painel', '']) {
    const db = database(), antes = structuredClone([...db.data]);
    await assert.rejects(new TransferirOcorrencia(db).execute('o1', { destinoUid: 'treinador1' }, role, 'X'), e => e.status === 403);
    assert.deepEqual([...db.data], antes);
  }
});

test('valida destino, pontos e concorrência', async () => {
  const action = (db, id, destinoUid, updatedAtEsperado) => new TransferirOcorrencia(db).execute(id, { destinoUid, updatedAtEsperado }, 'master', 'Pedro');
  await assert.rejects(action(database(), 'o1', 'inativo'), e => e.status === 400);
  await assert.rejects(action(database(), 'o1', 'painel'), e => e.status === 400);
  await assert.rejects(action(database(), 'o1', 'naoexiste'), e => e.status === 400);
  // Ponto de gamificação só vai para Treinador ou Master.
  await assert.rejects(action(database(), 'o1', 'cs1'), e => e.status === 400);
  await assert.rejects(action(database(), 'o1', 'treinador1', 9), e => e.status === 409);
  await assert.rejects(action(database(), 'naoexiste', 'treinador1'), e => e.status === 404);
  // Sem ponto vinculado, pode ir para CS.
  const db = database();
  const r = await action(db, 'o2', 'cs1', 10);
  assert.equal(r.pontosTransferidos, false);
  assert.equal(db.data.get('ocorrencias/o2').responsavel, 'Carla');
  await assert.rejects(action(db, 'o2', 'cs1'), e => e.status === 409);
  assert.throws(() => lerPedidoTransferencia({ destinoUid: 'a/b' }), e => e.status === 400);
});
