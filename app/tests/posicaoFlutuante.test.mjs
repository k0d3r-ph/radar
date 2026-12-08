import assert from 'node:assert/strict';
import test from 'node:test';
import { ancorarPosicao, lerPosicaoSalva, limitarPosicao } from '../src/utils/posicaoFlutuante.ts';

const janela = { largura: 1280, altura: 800 };
const T = 52;

test('o botão arrastado fica inteiro dentro da janela, com margem', () => {
  assert.deepEqual(limitarPosicao({ x: -40, y: -10 }, T, janela), { x: 8, y: 8 });
  assert.deepEqual(limitarPosicao({ x: 5000, y: 5000 }, T, janela), { x: 1280 - 52 - 8, y: 800 - 52 - 8 });
  assert.deepEqual(limitarPosicao({ x: 300.4, y: 200.6 }, T, janela), { x: 300, y: 201 });
  // Janela diminuiu depois de salvar: volta para dentro.
  assert.deepEqual(limitarPosicao({ x: 1200, y: 700 }, T, { largura: 600, altura: 400 }), { x: 540, y: 340 });
});

test('posição salva inválida volta ao padrão', () => {
  assert.deepEqual(lerPosicaoSalva({ x: 10, y: 20 }), { x: 10, y: 20 });
  for (const invalida of [null, 'x', { x: '10', y: 20 }, { x: Number.NaN, y: 1 }, { x: 1 }, 42]) {
    assert.equal(lerPosicaoSalva(invalida), null);
  }
});

test('o painel abre para o lado com espaço e o botão fica onde foi solto', () => {
  // Canto inferior direito (como o padrão): painel acima e para a esquerda.
  const baixoDireita = ancorarPosicao({ x: 1180, y: 700 }, T, janela);
  assert.deepEqual([baixoDireita.vertical, baixoDireita.horizontal], ['acima', 'esquerda']);
  assert.deepEqual(baixoDireita.estilo, { bottom: 800 - 752, right: 1280 - 1232 });
  assert.equal(baixoDireita.alturaPainel, 700 - 12 - 8);

  // Canto superior esquerdo: painel abaixo e para a direita, ancorado pelo topo e pela esquerda.
  const cimaEsquerda = ancorarPosicao({ x: 20, y: 30 }, T, janela);
  assert.deepEqual([cimaEsquerda.vertical, cimaEsquerda.horizontal], ['abaixo', 'direita']);
  assert.deepEqual(cimaEsquerda.estilo, { top: 30, left: 20 });
  assert.equal(cimaEsquerda.alturaPainel, 800 - 82 - 12 - 8);
  assert.equal(cimaEsquerda.larguraPainel, 1280 - 20 - 8);

  // Pouco espaço: o painel ainda tem um mínimo utilizável.
  assert.equal(ancorarPosicao({ x: 600, y: 60 }, T, { largura: 1280, altura: 200 }).alturaPainel, 160);
});
