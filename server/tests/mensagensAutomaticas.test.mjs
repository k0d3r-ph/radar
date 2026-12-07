import assert from 'node:assert/strict';
import test from 'node:test';
import {
  descreverQuando,
  escolherMensagemAutomatica,
  lerMensagemAutomatica,
  momentoBrasilia,
  valeNoMomento,
} from '../dist/domain/mensagensAutomaticas.js';
import { MensagensAutomaticasChat } from '../dist/application/use-cases/MensagensAutomaticasChat.js';
import { calendarioDoAno, ehFeriado, feriadosNacionais, lerFeriadoProprio } from '../dist/domain/feriados.js';
import { CalendarioFeriadosChat } from '../dist/application/use-cases/CalendarioFeriadosChat.js';

// Brasília é UTC-3 o ano todo: 20:00 de Brasília = 23:00 UTC.
const brasilia = (dataHora) => Date.parse(`${dataHora}:00-03:00`);
const SEG_A_SEX = [null, ...Array(5).fill({ inicio: '08:00', fim: '18:00' }), null];
const foraExpediente = { tipo: 'fora_expediente', expediente: SEG_A_SEX };

test('momento de Brasília: data, dia da semana e minutos, mesmo perto da virada do dia em UTC', () => {
  // 07/12/2026 é segunda; 23:30 de Brasília já é terça em UTC.
  assert.deepEqual(momentoBrasilia(brasilia('2026-12-07T23:30')), { data: '2026-12-07', diaSemana: 1, minutos: 23 * 60 + 30 });
  assert.deepEqual(momentoBrasilia(brasilia('2026-12-06T00:05')), { data: '2026-12-06', diaSemana: 0, minutos: 5 });
});

test('fora do expediente: antes, depois e no fim de semana; dentro não vale', () => {
  const vale = (dataHora) => valeNoMomento(foraExpediente, momentoBrasilia(brasilia(dataHora)));
  assert.equal(vale('2026-12-07T07:59'), true);
  assert.equal(vale('2026-12-07T08:00'), false); // início incluído
  assert.equal(vale('2026-12-07T17:59'), false);
  assert.equal(vale('2026-12-07T18:00'), true); // fim excluído
  assert.equal(vale('2026-12-12T11:00'), true); // sábado sem expediente
  assert.equal(vale('2026-12-13T11:00'), true); // domingo
});

test('dias da semana com e sem horário', () => {
  const sabado = { tipo: 'dias_semana', dias: [6], horario: null };
  assert.equal(valeNoMomento(sabado, momentoBrasilia(brasilia('2026-12-12T03:00'))), true);
  assert.equal(valeNoMomento(sabado, momentoBrasilia(brasilia('2026-12-11T23:59'))), false);
  const almoco = { tipo: 'dias_semana', dias: [1, 2, 3, 4, 5], horario: { inicio: '12:00', fim: '13:00' } };
  assert.equal(valeNoMomento(almoco, momentoBrasilia(brasilia('2026-12-08T12:30'))), true);
  assert.equal(valeNoMomento(almoco, momentoBrasilia(brasilia('2026-12-08T13:00'))), false);
});

test('datas: dia avulso, período, repetição anual e período que passa da virada do ano', () => {
  const momento = (dataHora) => momentoBrasilia(brasilia(dataHora));
  const natal = { tipo: 'datas', periodos: [{ inicio: '2026-12-25', fim: '2026-12-25' }], repetirTodoAno: false, horario: null };
  assert.equal(valeNoMomento(natal, momento('2026-12-25T10:00')), true);
  assert.equal(valeNoMomento(natal, momento('2027-12-25T10:00')), false);
  assert.equal(valeNoMomento({ ...natal, repetirTodoAno: true }, momento('2027-12-25T10:00')), true);
  const recesso = { tipo: 'datas', periodos: [{ inicio: '2026-12-24', fim: '2027-01-02' }], repetirTodoAno: true, horario: null };
  assert.equal(valeNoMomento(recesso, momento('2028-12-31T10:00')), true);
  assert.equal(valeNoMomento(recesso, momento('2028-01-01T10:00')), true);
  assert.equal(valeNoMomento(recesso, momento('2028-01-03T10:00')), false);
  assert.equal(valeNoMomento(recesso, momento('2028-12-23T10:00')), false);
});

test('prioridade: feriado ganha de dia da semana, que ganha de fora do expediente', () => {
  const regras = [
    { id: 'fora', ativa: true, criadaEm: 1, quando: foraExpediente },
    { id: 'sabado', ativa: true, criadaEm: 2, quando: { tipo: 'dias_semana', dias: [6], horario: null } },
    { id: 'feriado', ativa: true, criadaEm: 3, quando: { tipo: 'datas', periodos: [{ inicio: '2026-12-26', fim: '2026-12-26' }], repetirTodoAno: false, horario: null } },
  ];
  assert.equal(escolherMensagemAutomatica(regras, brasilia('2026-12-26T10:00')).id, 'feriado'); // sábado e feriado
  assert.equal(escolherMensagemAutomatica(regras, brasilia('2026-12-12T10:00')).id, 'sabado');
  assert.equal(escolherMensagemAutomatica(regras, brasilia('2026-12-07T20:00')).id, 'fora');
  assert.equal(escolherMensagemAutomatica(regras, brasilia('2026-12-07T10:00')), null); // dentro do expediente
  assert.equal(escolherMensagemAutomatica(regras.map((r) => ({ ...r, ativa: false })), brasilia('2026-12-26T10:00')), null);
});

test('validação: erros por campo e normalização', () => {
  const valido = { nome: '  Fora   do expediente ', texto: 'Olá! Voltamos às 8h.\n\n', ativa: true, intervaloHoras: 12, quando: foraExpediente };
  const { dados, erros } = lerMensagemAutomatica(valido);
  assert.deepEqual(erros, {});
  assert.equal(dados.nome, 'Fora do expediente');
  assert.equal(dados.texto, 'Olá! Voltamos às 8h.');
  assert.deepEqual(dados.quando.expediente[0], null);

  const invalido = lerMensagemAutomatica({ nome: '', texto: ' ', intervaloHoras: 0, quando: { tipo: 'dias_semana', dias: [] } });
  assert.equal(invalido.dados, null);
  assert.deepEqual(Object.keys(invalido.erros).sort(), ['intervaloHoras', 'nome', 'quando', 'texto']);

  const semExpediente = lerMensagemAutomatica({ ...valido, quando: { tipo: 'fora_expediente', expediente: Array(7).fill(null) } });
  assert.match(semExpediente.erros.quando, /pelo menos um dia/);
  const horaInvertida = lerMensagemAutomatica({ ...valido, quando: { tipo: 'dias_semana', dias: [1], horario: { inicio: '18:00', fim: '08:00' } } });
  assert.match(horaInvertida.erros.quando, /início precisa ser antes do fim/);
  const dataInvalida = lerMensagemAutomatica({ ...valido, quando: { tipo: 'datas', periodos: [{ inicio: '2026-02-30' }], repetirTodoAno: false, horario: null } });
  assert.match(dataInvalida.erros.quando, /data válida/);
  const dataSemFim = lerMensagemAutomatica({ ...valido, quando: { tipo: 'datas', periodos: [{ inicio: '2026-12-25' }], repetirTodoAno: true, horario: null } });
  assert.deepEqual(dataSemFim.dados.quando.periodos, [{ inicio: '2026-12-25', fim: '2026-12-25' }]);
});

test('resumo do "quando" para a lista', () => {
  assert.equal(descreverQuando(foraExpediente), 'atendimento Seg a Sex 08:00 às 18:00; Dom e Sáb sem atendimento');
  assert.equal(descreverQuando({ tipo: 'dias_semana', dias: [0, 6], horario: null }), 'Dom, Sáb, o dia todo');
  assert.equal(
    descreverQuando({ tipo: 'datas', periodos: [{ inicio: '2026-12-25', fim: '2026-12-25' }, { inicio: '2026-12-31', fim: '2027-01-01' }], repetirTodoAno: true, horario: null }),
    '25/12, 31/12 a 01/01 (todo ano), o dia todo',
  );
});

// ---------------------------------------------------------------- envio

function montar({ agora = brasilia('2026-12-07T20:00'), bloqueado = false, falharEnvio = false, ultimaDaEquipe = null, feriados } = {}) {
  const regras = [];
  const envios = new Map();
  const enviadas = [];
  let leituras = 0;
  const repositorio = {
    async listar() { leituras++; return regras.map((r) => ({ ...r })); },
    async criar(dados, porNome) { const r = { ...dados, id: `m${regras.length + 1}`, criadaEm: regras.length, atualizadaEm: 0, atualizadaPorNome: porNome }; regras.push(r); return r; },
    async atualizar(id, dados) { const r = regras.find((x) => x.id === id); if (!r) return null; Object.assign(r, dados); return r; },
    async excluir(id) { const i = regras.findIndex((x) => x.id === id); if (i < 0) return false; regras.splice(i, 1); return true; },
    async reservarEnvio(conversaId, mensagemId, momento, naoAntesDe) {
      const chave = `${conversaId}|${mensagemId}`;
      if (envios.has(chave) && envios.get(chave) >= naoAntesDe) return false;
      envios.set(chave, momento);
      return true;
    },
    async liberarEnvio(conversaId, mensagemId, momento) {
      const chave = `${conversaId}|${mensagemId}`;
      if (envios.get(chave) === momento) envios.delete(chave);
    },
    async ultimaMensagemDaEquipe() { return ultimaDaEquipe; },
  };
  const relogio = { agora };
  const enviador = {
    async enviarAutomatica(conversaId, texto, nome) {
      if (falharEnvio) throw new Error('WhatsApp desconectado');
      enviadas.push({ conversaId, texto, nome });
    },
  };
  const servico = new MensagensAutomaticasChat(repositorio, enviador, { envioBloqueado: bloqueado, relogio: () => relogio.agora, feriados });
  return { servico, enviadas, envios, relogio, leituras: () => leituras };
}

const regraFora = { nome: 'Fora do expediente', texto: 'Estamos fora do expediente.', ativa: true, intervaloHoras: 12, quando: foraExpediente };
const conversa = { id: '5586999999999@c.us' };

test('envia uma vez por intervalo e por contato; depois do intervalo envia de novo', async () => {
  const { servico, enviadas, relogio } = montar();
  await servico.criar(regraFora, 'Pedro');
  assert.equal(await servico.aoReceber(conversa, { deMim: false }), 'enviada');
  assert.equal(await servico.aoReceber(conversa, { deMim: false }), 'ja_enviada');
  assert.equal(await servico.aoReceber({ id: 'outro@c.us' }, { deMim: false }), 'enviada');
  relogio.agora += 13 * 3_600_000; // dia seguinte, 09:00: dentro do expediente
  assert.equal(await servico.aoReceber(conversa, { deMim: false }), 'sem_regra');
  relogio.agora += 12 * 3_600_000; // 21:00
  assert.equal(await servico.aoReceber(conversa, { deMim: false }), 'enviada');
  assert.deepEqual(enviadas.map((e) => e.conversaId), [conversa.id, 'outro@c.us', conversa.id]);
  assert.equal(enviadas[0].texto, 'Estamos fora do expediente.');
  assert.equal(enviadas[0].nome, 'Fora do expediente');
});

test('não envia se a equipe respondeu há menos de 30 minutos, nem para mensagem do próprio número', async () => {
  const agora = brasilia('2026-12-07T20:00');
  const recente = montar({ agora, ultimaDaEquipe: agora - 10 * 60_000 });
  await recente.servico.criar(regraFora, null);
  assert.equal(await recente.servico.aoReceber(conversa, { deMim: false }), 'equipe_respondeu');
  assert.equal(await recente.servico.aoReceber(conversa, { deMim: true }), 'sem_regra');
  const antiga = montar({ agora, ultimaDaEquipe: agora - 31 * 60_000 });
  await antiga.servico.criar(regraFora, null);
  assert.equal(await antiga.servico.aoReceber(conversa, { deMim: false }), 'enviada');
});

test('envio bloqueado pelo ambiente não envia; falha libera a reserva para a próxima mensagem', async () => {
  const bloqueado = montar({ bloqueado: true });
  await bloqueado.servico.criar(regraFora, null);
  assert.equal(await bloqueado.servico.aoReceber(conversa, { deMim: false }), 'bloqueado');
  assert.equal(bloqueado.enviadas.length, 0);

  const falha = montar({ falharEnvio: true });
  await falha.servico.criar(regraFora, null);
  assert.equal(await falha.servico.aoReceber(conversa, { deMim: false }), 'falhou');
  assert.equal(falha.envios.size, 0);
});

test('cadastro valida no servidor, relê a lista só depois de alterações e avisa quando já foi excluída', async () => {
  const { servico, leituras } = montar();
  await assert.rejects(servico.criar({ ...regraFora, nome: '' }, null), (e) => e.status === 400 && /nome/.test(e.message));
  const criada = await servico.criar(regraFora, null);
  await servico.listar();
  await servico.listar();
  assert.equal(leituras(), 1);
  await servico.atualizar(criada.id, { ...regraFora, ativa: false }, null);
  assert.equal((await servico.listar())[0].ativa, false);
  assert.equal(leituras(), 2);
  assert.equal(await servico.aoReceber(conversa, { deMim: false }), 'sem_regra');
  await servico.excluir(criada.id);
  await assert.rejects(servico.excluir(criada.id), (e) => e.status === 404);
  await assert.rejects(servico.atualizar(criada.id, regraFora, null), (e) => e.status === 404);
});

// ---------------------------------------------------------------- feriados

test('feriados nacionais: fixos e móveis pela Páscoa; Consciência Negra só a partir de 2024', () => {
  const de2026 = Object.fromEntries(feriadosNacionais(2026).map((f) => [f.codigo, f.data]));
  assert.equal(de2026['carnaval-terca'], '2026-02-17'); // Páscoa de 2026: 05/04
  assert.equal(de2026['sexta-santa'], '2026-04-03');
  assert.equal(de2026['corpus-christi'], '2026-06-04');
  assert.equal(de2026['natal'], '2026-12-25');
  assert.equal(de2026['consciencia-negra'], '2026-11-20');
  assert.ok(!feriadosNacionais(2023).some((f) => f.codigo === 'consciencia-negra'));
  const datas = feriadosNacionais(2026).map((f) => f.data);
  assert.deepEqual(datas, [...datas].sort(), 'em ordem de data');
});

test('calendário da equipe: próprios (todo ano ou não), edição e exclusão dos nacionais', () => {
  const calendario = {
    proprios: [
      { id: 'proprio:1', nome: 'Aniversário da cidade', data: '2025-08-16', todoAno: true },
      { id: 'proprio:2', nome: 'Recesso', data: '2026-12-24', todoAno: false },
      { id: 'proprio:3', nome: 'Dia bissexto', data: '2024-02-29', todoAno: true },
    ],
    ajustes: [
      { codigo: 'carnaval-segunda', ano: null, oculto: true },
      { codigo: 'finados', ano: 2026, oculto: true },
      { codigo: 'natal', ano: 2026, oculto: false, nome: 'Natal (empresa)', data: '2026-12-26' },
    ],
  };
  const { feriados, ocultos } = calendarioDoAno(calendario, 2026);
  const porNome = Object.fromEntries(feriados.map((f) => [f.nome, f]));
  assert.equal(porNome['Aniversário da cidade'].data, '2026-08-16');
  assert.equal(porNome['Recesso'].data, '2026-12-24');
  assert.equal(porNome['Dia bissexto'], undefined, '29/02 não existe em 2026');
  assert.equal(porNome['Natal (empresa)'].data, '2026-12-26');
  assert.equal(porNome['Natal (empresa)'].alterado, true);
  assert.deepEqual(ocultos.map((o) => [o.codigo, o.todosAnos]), [['carnaval-segunda', true], ['finados', false]]);
  assert.equal(ehFeriado(calendario, '2026-12-25'), false, 'Natal foi movido para 26/12 em 2026');
  assert.equal(ehFeriado(calendario, '2027-12-25'), true, 'em 2027 volta ao normal');
  assert.equal(ehFeriado(calendario, '2027-11-02'), true, 'Finados só saiu em 2026');
  assert.equal(ehFeriado(calendario, '2024-08-16'), false, 'todo ano começa no ano informado');
  assert.equal(ehFeriado(calendario, '2028-02-29'), true);
  assert.equal(lerFeriadoProprio({ nome: ' ', data: '2026-02-30' }).erros.data, 'Informe uma data válida.');
});

test('fora do expediente com feriados: no feriado sai o dia todo; sem a opção, vale o expediente', () => {
  const comFeriados = { ...foraExpediente, feriadosSemAtendimento: true };
  const momento = momentoBrasilia(brasilia('2026-12-25T10:00')); // sexta, dentro do horário
  assert.equal(valeNoMomento(comFeriados, momento, true), true);
  assert.equal(valeNoMomento(foraExpediente, momento, true), false, 'regra antiga, sem a opção');
  assert.equal(valeNoMomento(comFeriados, momento, false), false);
  assert.equal(descreverQuando(comFeriados), 'atendimento Seg a Sex 08:00 às 18:00; Dom, Sáb e feriados sem atendimento');
  assert.equal(lerMensagemAutomatica({ ...regraFora, quando: comFeriados }).dados.quando.feriadosSemAtendimento, true);
  assert.equal(lerMensagemAutomatica(regraFora).dados.quando.feriadosSemAtendimento, false);
});

test('envio no feriado consulta o calendário só quando alguma regra usa os feriados', async () => {
  const consultas = [];
  const feriados = { async ehFeriado(data) { consultas.push(data); return data === '2026-12-25'; } };
  const { servico, enviadas } = montar({ agora: brasilia('2026-12-25T10:00'), feriados });
  await servico.criar(regraFora, 'Pedro');
  assert.equal(await servico.aoReceber(conversa, { deMim: false }), 'sem_regra', 'dentro do horário e regra sem a opção');
  assert.deepEqual(consultas, [], 'nenhuma regra usa feriados: não consulta');
  const [regra] = await servico.listar();
  await servico.atualizar(regra.id, { ...regraFora, quando: { ...foraExpediente, feriadosSemAtendimento: true } }, 'Pedro');
  assert.equal(await servico.aoReceber(conversa, { deMim: false }), 'enviada');
  assert.deepEqual(consultas, ['2026-12-25']);
  assert.equal(enviadas.length, 1);
  assert.equal(await servico.ehFeriadoAgora(), true);
});

test('falha no calendário não impede o expediente normal', async () => {
  const feriados = { async ehFeriado() { throw new Error('banco fora'); } };
  const { servico } = montar({ agora: brasilia('2026-12-25T10:00'), feriados });
  await servico.criar({ ...regraFora, quando: { ...foraExpediente, feriadosSemAtendimento: true } }, 'Pedro');
  assert.equal(await servico.aoReceber(conversa, { deMim: false }), 'sem_regra');
});

test('calendário de feriados: cadastro, ajustes dos nacionais, restaurar e cache', async () => {
  const linhas = new Map();
  let leituras = 0;
  let seq = 0;
  const idAjuste = (codigo, ano) => `ajuste:${codigo}:${ano ?? 'todos'}`;
  const repositorio = {
    async carregar() {
      leituras++;
      const valores = [...linhas.values()];
      return { proprios: valores.filter((v) => v.tipo === 'proprio').map(({ tipo, ...f }) => f), ajustes: valores.filter((v) => v.tipo === 'ajuste').map(({ tipo, ...a }) => a) };
    },
    async contarProprios() { return [...linhas.values()].filter((v) => v.tipo === 'proprio').length; },
    async criarProprio(dados) { const id = `proprio:${++seq}`; linhas.set(id, { tipo: 'proprio', id, ...dados }); return { id, ...dados }; },
    async atualizarProprio(id, dados) { if (!linhas.has(id)) return null; linhas.set(id, { tipo: 'proprio', id, ...dados }); return { id, ...dados }; },
    async excluirProprio(id) { return linhas.delete(id); },
    async salvarAjuste(ajuste) { linhas.set(idAjuste(ajuste.codigo, ajuste.ano), { tipo: 'ajuste', ...ajuste }); },
    async removerAjustes(codigo, anos) { for (const ano of anos) linhas.delete(idAjuste(codigo, ano)); },
  };
  const calendario = new CalendarioFeriadosChat(repositorio);

  const inicial = await calendario.doAno(2026);
  assert.equal(inicial.feriados.length, feriadosNacionais(2026).length);
  await calendario.ehFeriado('2026-12-25');
  assert.equal(leituras, 1, 'consultas seguidas usam o cache');

  const comProprio = await calendario.criarProprio({ nome: 'Aniversário da cidade', data: '2026-08-16', todoAno: true }, 'Pedro');
  assert.ok(comProprio.feriados.some((f) => f.nome === 'Aniversário da cidade' && f.origem === 'proprio'));
  assert.equal(await calendario.ehFeriado('2027-08-16'), true);
  await assert.rejects(calendario.criarProprio({ nome: '', data: '2026-08-16' }, 'Pedro'), /Informe o nome/);

  const semFinados = await calendario.excluirNacional('finados', 2026, false, 'Pedro');
  assert.ok(semFinados.ocultos.some((o) => o.codigo === 'finados' && !o.todosAnos));
  assert.equal(await calendario.ehFeriado('2026-11-02'), false);
  assert.equal(await calendario.ehFeriado('2027-11-02'), true);
  await calendario.excluirNacional('finados', 2026, true, 'Pedro');
  assert.equal(await calendario.ehFeriado('2027-11-02'), false, 'excluído em todos os anos');
  const restaurado = await calendario.restaurarNacional('finados', 2026);
  assert.ok(restaurado.feriados.some((f) => f.codigo === 'finados'));
  assert.equal(await calendario.ehFeriado('2027-11-02'), true, 'restaurar desfaz também a exclusão de todos os anos');

  const movido = await calendario.editarNacional('natal', 2026, { nome: 'Natal', data: '2026-12-26' }, 'Pedro');
  assert.equal(movido.feriados.find((f) => f.codigo === 'natal').data, '2026-12-26');
  await assert.rejects(calendario.editarNacional('natal', 2026, { nome: 'Natal', data: '2027-01-02' }, 'Pedro'), /precisa ser de 2026/);
  await calendario.editarNacional('natal', 2026, { nome: 'Natal', data: '2026-12-25' }, 'Pedro');
  assert.ok(![...linhas.keys()].includes('ajuste:natal:2026'), 'voltar ao original remove o ajuste');
  await assert.rejects(calendario.excluirNacional('inexistente', 2026, false, 'Pedro'), /não encontrado/);
  await assert.rejects(calendario.doAno('abc'), /Ano inválido/);
  await assert.rejects(calendario.atualizarProprio('proprio:999', { nome: 'X', data: '2026-01-02' }, 'Pedro'), /excluído por outra pessoa/);
});
