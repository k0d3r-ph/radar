import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAXIMO_RASCUNHOS,
  VALIDADE_RASCUNHO_MS,
  atualizarRascunhos,
  chaveRascunhos,
  lerRascunhos,
  textosDosRascunhos,
} from '../src/pages/Conversas/rascunhosChat.ts';

const agora = Date.parse('2026-12-08T12:00:00-03:00');

test('rascunhos ficam separados por usuário', () => {
  assert.notEqual(chaveRascunhos('u1'), chaveRascunhos('u2'));
});

test('leitura descarta formato inválido, texto vazio e rascunho vencido', () => {
  const lidos = lerRascunhos({
    c1: { texto: 'Fala Anderson, bom dia', em: agora - 1000 },
    c2: { texto: '   ', em: agora },
    c3: { texto: 'antigo', em: agora - VALIDADE_RASCUNHO_MS - 1 },
    c4: { texto: 42, em: agora },
    c5: 'texto solto',
    c6: { texto: 'sem data' },
  }, agora);
  assert.deepEqual(lidos, { c1: { texto: 'Fala Anderson, bom dia', em: agora - 1000 } });
  for (const invalido of [null, 'x', [], 42]) assert.deepEqual(lerRascunhos(invalido, agora), {});
});

test('texto alterado ganha a data de agora; igual mantém; vazio sai', () => {
  const guardados = { c1: { texto: 'oi', em: 1 }, c2: { texto: 'mantém', em: 2 }, c3: { texto: 'apagar', em: 3 } };
  const proximos = atualizarRascunhos(guardados, { c1: 'oi, tudo bem?', c2: 'mantém', c3: '', c4: '  ', c5: 'novo' }, agora);
  assert.deepEqual(proximos, {
    c1: { texto: 'oi, tudo bem?', em: agora },
    c5: { texto: 'novo', em: agora },
    c2: { texto: 'mantém', em: 2 },
  });
  assert.deepEqual(textosDosRascunhos(proximos), { c1: 'oi, tudo bem?', c5: 'novo', c2: 'mantém' });
});

test('guarda só os rascunhos mais recentes', () => {
  const guardados = Object.fromEntries(
    Array.from({ length: MAXIMO_RASCUNHOS + 5 }, (_, i) => [`c${i}`, { texto: `t${i}`, em: i }]),
  );
  const proximos = atualizarRascunhos(guardados, textosDosRascunhos(guardados), agora);
  assert.equal(Object.keys(proximos).length, MAXIMO_RASCUNHOS);
  assert.ok(!('c0' in proximos));
  assert.ok(`c${MAXIMO_RASCUNHOS + 4}` in proximos);
});
