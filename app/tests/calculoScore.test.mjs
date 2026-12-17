import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { SourceTextModule } from 'node:vm';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../src/utils/score.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = new SourceTextModule(code);
await module.link(() => {
  throw new Error('score.ts não deve importar módulos em tempo de execução');
});
await module.evaluate();
const {
  CRITERIOS_APRENDIZADO,
  calcularPontuacaoScore: calcular,
  descreverMudancasScore,
  descreverRespostasScore,
  perguntasScoreSemResposta,
  respostasScoreParaFormulario,
  resumirAprendizado,
} = module.namespace;

const notas = (...valores) => Object.fromEntries(
  CRITERIOS_APRENDIZADO.map(({ chave }, i) => [chave, valores[i]]).filter(([, v]) => v !== undefined),
);
const boas = { entraComputador: 'Sim', compartilhaTela: 'Sim', faltouDoisDias: 'Não', clienteReclamante: 'Não' };
const com = (aprendizado, extras = {}) => ({ ...boas, aprendizado, ...extras });

test('a percepção completa vale 6, as perguntas valem 4 e o máximo é 10', () => {
  assert.equal(calcular(com(notas(2, 2, 2, 2, 2))).score, 10);
  assert.equal(calcular(com({})).score, 4);
  assert.equal(resumirAprendizado(notas(2, 2, 2, 2, 2)).pontosScore, 6);
});

test('cada ponto marcado vale 0,6, sem resíduo de ponto flutuante', () => {
  const valores = [0, 0.6, 1.2, 1.8, 2.4, 3, 3.6, 4.2, 4.8, 5.4, 6];
  valores.forEach((esperado, nota) => {
    const lista = [0, 1, 2, 3, 4].map(i => Math.max(0, Math.min(2, nota - i * 2)));
    assert.equal(resumirAprendizado(notas(...lista)).pontosScore, esperado);
  });
  assert.equal(calcular(com(notas(1, 2, 1, 1, 1))).score, 7.6);
});

test('com as quatro respostas boas, Fast começa em 4 de 10 na percepção', () => {
  assert.equal(calcular(com(notas(2, 1))).tipo, 'Safety');
  assert.equal(calcular(com(notas(2, 2))).tipo, 'Fast');
  // Exatamente no limite de 6.
  const limite = calcular(com(notas(1, 1, 1, 1, 1), { compartilhaTela: 'Não' }));
  assert.deepEqual([limite.score, limite.tipo], [6, 'Fast']);
});

test('critério em branco conta como 0 e aparece como sem avaliação', () => {
  assert.equal(calcular(com(notas(2))).score, calcular(com(notas(2, 0, 0, 0, 0))).score);
  assert.equal(resumirAprendizado(notas(2)).semAvaliacao, 4);
  assert.equal(resumirAprendizado(notas(2, 0, 0, 0, 0)).semAvaliacao, 0);
  assert.equal(resumirAprendizado(undefined).nota, 0);
});

test('mantém as retiradas de ponto das perguntas', () => {
  assert.equal(calcular(com({}, { clienteReclamante: 'Sim' })).score, 0);
  assert.equal(calcular(com({}, { faltouDoisDias: 'Sim' })).score, 2);
});

test('"Não" seguido: a 1ª vez só cancela o bônus, a 2ª desconta 1 e "Sim" zera', () => {
  const nao = com({}, { entraComputador: 'Não' });
  const primeira = calcular(nao);
  assert.equal(primeira.score, 3);
  const segunda = calcular(nao, primeira.contadores);
  assert.equal(segunda.score, 2);
  assert.equal(calcular(nao, segunda.contadores).score, 2);
  assert.equal(calcular(com({}), segunda.contadores).contadores.entraComputador, 0);
});

test('reabre cálculo antigo só com as perguntas que continuam', () => {
  const antigas = { ...boas, fazPerguntas: 'Sim', recordaTemas: 'Não', estruturaNecessaria: 'Sim', clienteSumido: 'Não' };
  assert.deepEqual(respostasScoreParaFormulario(antigas), com({}));
  assert.deepEqual(perguntasScoreSemResposta(respostasScoreParaFormulario(null)), [
    'entraComputador', 'compartilhaTela', 'faltouDoisDias', 'clienteReclamante',
  ]);
});

test('descreve as respostas e o que mudou para a ocorrência de Mudança de score', () => {
  const novo = com(notas(2), { clienteReclamante: 'Sim' });
  assert.deepEqual(descreverMudancasScore({ ...boas, clienteSumido: 'Sim' }, novo), [
    '- Participação: de "Não avaliado" para "2/2"',
    '- Cliente reclama do sistema: de "Cliente não reclama do sistema" para "Cliente reclama do sistema"',
  ]);
  const linhas = descreverRespostasScore(novo);
  assert.equal(linhas[0], '- Percepção do aprendizado: 2/10');
  assert.equal(linhas.length, 10);
});
