import assert from 'node:assert/strict';
import test from 'node:test';
import { CAMPOS_CADASTRO, lerFiltroCadastro, pendenciasCadastro, ROTULO_CAMPO_CADASTRO } from '../src/utils/pendenciasCadastro.ts';

const completo = {
  responsavel: 'Clarice Pereira',
  csResponsavel: 'Ana CS',
  comercialResponsavel: 'Bruno',
  idCentral: '100',
  produto: 'Pro',
  tipo: 'Fast',
  valorContrato: 1500,
  contatos: [{ nome: 'Carlos', telefone: '11999990000' }],
  persona: 'Gestor de frota',
  dataEntrada: '2026-12-01',
};

test('cadastro completo não tem pendências', () => {
  assert.deepEqual(pendenciasCadastro(completo), []);
});

test('campos vazios ou só com espaços entram na ordem da lista', () => {
  const faltando = pendenciasCadastro({
    ...completo, csResponsavel: '  ', comercialResponsavel: undefined, produto: '', persona: '', dataEntrada: '',
  });
  assert.deepEqual(faltando, ['csResponsavel', 'comercialResponsavel', 'produto', 'persona', 'dataEntrada']);
  assert.equal(ROTULO_CAMPO_CADASTRO.comercialResponsavel, 'Comercial responsável');
});

test('valor do contrato zero conta como informado; ausente não', () => {
  assert.deepEqual(pendenciasCadastro({ ...completo, valorContrato: 0 }), []);
  assert.deepEqual(pendenciasCadastro({ ...completo, valorContrato: undefined }), ['valorContrato']);
  assert.deepEqual(pendenciasCadastro({ ...completo, valorContrato: null }), ['valorContrato']);
});

test('contato precisa de nome e telefone; aceita o formato antigo e a lista de telefones', () => {
  assert.deepEqual(pendenciasCadastro({ ...completo, contatos: [] }), ['contato']);
  assert.deepEqual(pendenciasCadastro({ ...completo, contatos: [{ nome: 'Carlos', telefone: '' }] }), ['contato']);
  assert.deepEqual(pendenciasCadastro({ ...completo, contatos: [{ nome: '', telefone: '11999990000' }] }), ['contato']);
  assert.deepEqual(pendenciasCadastro({ ...completo, contatos: [{ nome: 'Carlos', telefone: '', telefones: ['', '1133334444'] }] }), []);
  assert.deepEqual(pendenciasCadastro({ ...completo, contatos: undefined, contato: 'Carlos', telefone: '11999990000' }), []);
});

test('tipo vem do score quando há score; sem score vale o do cadastro', () => {
  assert.deepEqual(pendenciasCadastro({ ...completo, tipo: '' }), ['tipo']);
  assert.deepEqual(pendenciasCadastro({ ...completo, tipo: '', score: 8 }), []);
});

test('filtro salvo na sessão: valores válidos voltam; desconhecidos viram "todos"', () => {
  assert.equal(lerFiltroCadastro('incompleto'), 'incompleto');
  assert.equal(lerFiltroCadastro('csResponsavel'), 'csResponsavel');
  assert.equal(lerFiltroCadastro('campoQueNaoExiste'), '');
  assert.equal(lerFiltroCadastro(null), '');
  assert.equal(CAMPOS_CADASTRO.length, 10);
  assert.equal(CAMPOS_CADASTRO[0], 'responsavel');
});
