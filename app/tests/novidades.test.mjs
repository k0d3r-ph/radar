import assert from 'node:assert/strict';
import test from 'node:test';
import { NOVIDADES } from '../src/novidades/catalogo.ts';
import {
  agruparPorDia,
  idMaisRecente,
  maiorMarca,
  novidadesDoPerfil,
  novidadesNaoVistas,
  rotuloDataNovidade,
} from '../src/novidades/regras.ts';

const lista = [
  { id: '2026-12-04-02', data: '2026-12-04', area: 'Conversas', tipo: 'novidade', titulo: 'B', descricao: '', perfis: ['master', 'treinador'] },
  { id: '2026-12-04-01', data: '2026-12-04', area: 'Home', tipo: 'melhoria', titulo: 'A', descricao: '' },
  { id: '2026-11-10-01', data: '2026-11-10', area: 'Home', tipo: 'correcao', titulo: 'Antiga', descricao: '' },
];

test('catálogo: ids únicos no formato AAAA-MM-DD-NN, do dia certo e do mais novo para o mais antigo', () => {
  const ids = NOVIDADES.map((n) => n.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const n of NOVIDADES) {
    assert.match(n.id, /^\d{4}-\d{2}-\d{2}-\d{2}$/);
    assert.ok(n.id.startsWith(n.data), n.id);
    assert.ok(n.titulo.trim() && n.descricao.trim() && n.area.trim(), n.id);
    assert.ok(['novidade', 'melhoria', 'correcao'].includes(n.tipo), n.id);
  }
  assert.deepEqual(ids, [...ids].sort().reverse(), 'novas entradas vão no topo da lista');
});

test('perfil vê só as novidades das telas que acessa', () => {
  assert.deepEqual(novidadesDoPerfil(lista, 'suporte').map((n) => n.titulo), ['A', 'Antiga']);
  assert.deepEqual(novidadesDoPerfil(lista, 'treinador').map((n) => n.titulo), ['B', 'A', 'Antiga']);
  assert.ok(novidadesDoPerfil(NOVIDADES, 'painel').every((n) => !n.perfis || n.perfis.includes('painel')));
});

test('pop-up: depois da última vista; no primeiro acesso, só os últimos 7 dias', () => {
  const agora = new Date('2026-12-04T15:00:00-03:00');
  assert.deepEqual(novidadesNaoVistas(lista, '2026-12-04-01', agora).map((n) => n.titulo), ['B']);
  assert.deepEqual(novidadesNaoVistas(lista, '2026-12-04-02', agora), []);
  assert.deepEqual(novidadesNaoVistas(lista, null, agora).map((n) => n.titulo), ['B', 'A']);
  assert.deepEqual(novidadesNaoVistas(lista, '2026-01-01-01', agora).map((n) => n.titulo), ['B', 'A', 'Antiga']);
});

test('marca e agrupamento', () => {
  assert.equal(idMaisRecente(lista), '2026-12-04-02');
  assert.equal(idMaisRecente([]), null);
  assert.equal(maiorMarca('2026-12-01-01', '2026-12-04-01'), '2026-12-04-01');
  assert.equal(maiorMarca(null, '2026-12-04-01'), '2026-12-04-01');
  assert.equal(maiorMarca('', undefined), null);
  assert.deepEqual(agruparPorDia(lista).map((g) => [g.data, g.itens.length]), [['2026-12-04', 2], ['2026-11-10', 1]]);
  assert.equal(rotuloDataNovidade('2026-12-03'), '03 de dezembro de 2026');
});
