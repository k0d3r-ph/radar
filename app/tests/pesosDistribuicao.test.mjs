import assert from 'node:assert/strict';
import test from 'node:test';
import {
  diasJanelaTreinamentos,
  lerPesosDistribuicao,
  PESOS_DISTRIBUICAO_PADRAO,
  pesoDoProgresso,
  pesoDoTreinamento,
  problemaFaixasProgresso,
  problemaFaixasTreinamento,
  rotuloFaixaProgresso,
  rotuloFaixaTreinamento,
} from '../src/utils/pesosDistribuicao.ts';

test('sem configuração valem os pesos de fábrica (mesmos de antes da calibração)', () => {
  const pesos = lerPesosDistribuicao(undefined);
  assert.deepEqual(pesos, PESOS_DISTRIBUICAO_PADRAO);
  assert.equal(diasJanelaTreinamentos(pesos), 30);
  assert.equal(pesoDoTreinamento(pesos, 3), 1.5);
  assert.equal(pesoDoTreinamento(pesos, 10), 1.5);
  assert.equal(pesoDoTreinamento(pesos, 10.5), 1);
  assert.equal(pesoDoTreinamento(pesos, 30), 0.5);
  assert.equal(pesoDoTreinamento(pesos, 31), 0);
  assert.equal(pesoDoProgresso(pesos, 0), 4);
  assert.equal(pesoDoProgresso(pesos, 41), 0.5);
  assert.equal(pesoDoProgresso(pesos, 99), 0.2);
});

test('pesos calibrados mudam faixas, janela e rótulos', () => {
  const pesos = lerPesosDistribuicao({
    treinamentos: [{ ateDias: 7, peso: 2 }, { ateDias: 20, peso: 1 }, { ateDias: 45, peso: 0.25 }],
    progresso: [{ ateProgresso: 50, peso: 3 }, { ateProgresso: 90, peso: 1 }],
  });
  assert.equal(diasJanelaTreinamentos(pesos), 45);
  assert.equal(pesoDoTreinamento(pesos, 40), 0.25);
  assert.equal(pesoDoProgresso(pesos, 95), 0, 'acima da última faixa o cliente não pesa');
  assert.equal(rotuloFaixaTreinamento(pesos, 0), 'até 7 dias');
  assert.equal(rotuloFaixaTreinamento(pesos, 1), '8 a 20 dias');
  assert.equal(rotuloFaixaProgresso(pesos, 1), '51% a 90%');
});

test('faixas inválidas são recusadas com mensagem e caem no padrão ao ler', () => {
  assert.match(problemaFaixasTreinamento([]), /pelo menos uma/);
  assert.match(problemaFaixasTreinamento([{ ateDias: 10, peso: 1 }, { ateDias: 10, peso: 1 }]), /maior que o da faixa anterior/);
  assert.match(problemaFaixasTreinamento([{ ateDias: 2.5, peso: 1 }]), /inteiro/);
  assert.match(problemaFaixasTreinamento([{ ateDias: 10, peso: -1 }]), /entre 0 e 100/);
  assert.match(problemaFaixasTreinamento([{ ateDias: 10, peso: Number.NaN }]), /entre 0 e 100/);
  assert.match(problemaFaixasProgresso([{ ateProgresso: 100, peso: 1 }]), /1 a 99%/);
  assert.equal(problemaFaixasProgresso([{ ateProgresso: 99, peso: 0 }]), null);

  const lido = lerPesosDistribuicao({
    treinamentos: [{ ateDias: 'x', peso: 1 }],
    progresso: [{ ateProgresso: 60, peso: 2 }],
  });
  assert.deepEqual(lido.treinamentos, PESOS_DISTRIBUICAO_PADRAO.treinamentos);
  assert.deepEqual(lido.progresso, [{ ateProgresso: 60, peso: 2 }]);
});
