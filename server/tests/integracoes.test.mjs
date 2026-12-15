import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { iniciarPostgresTeste } from './helpers/postgresTeste.mjs';
import {
  assinarWebhook, conferirAssinaturaWebhook, detectarEventos, situacaoCliente, gerarChaveIntegracao, hashChaveIntegracao,
  validarUrlWebhook, ErroIntegracao, chaveResponsavel,
} from '../dist/domain/integracoes.js';
import { IntegracoesRepository } from '../dist/infrastructure/postgres/IntegracoesRepository.js';
import { MonitorarEventosIntegracao } from '../dist/application/use-cases/MonitorarEventosIntegracao.js';
import { EntregarWebhooksIntegracao } from '../dist/application/use-cases/EntregarWebhooksIntegracao.js';
import { GerenciarChavesIntegracao, lerPedidoEdicaoChave } from '../dist/application/use-cases/GerenciarChavesIntegracao.js';
import { ApiIntegracoes } from '../dist/application/use-cases/ApiIntegracoes.js';
import { IndiceSincronizacao } from '../dist/infrastructure/postgres/IndiceSincronizacao.js';
import { registrarIntegracoes } from '../dist/infrastructure/web/integracoes.js';
import { AutenticadorRadar } from '../dist/adapters/middlewares/autenticacaoRadar.js';

const base = { suspenso: false, cancelado: false, riscoChurn: false, ongoing: false, concluido: false };

describe('regras das integrações', () => {
  test('detecta entrada e saída de suspensão, churn e ongoing', () => {
    assert.deepEqual(detectarEventos(base, { ...base, suspenso: true, riscoChurn: true }), ['cliente.suspenso', 'cliente.risco_churn']);
    assert.deepEqual(detectarEventos({ ...base, suspenso: true }, base), ['cliente.suspensao_encerrada']);
    assert.deepEqual(detectarEventos({ ...base, riscoChurn: true }, base), ['cliente.risco_churn_encerrado']);
    assert.deepEqual(detectarEventos(base, { ...base, ongoing: true }), ['cliente.ongoing']);
    assert.deepEqual(detectarEventos(base, base), []);
  });

  test('cancelamento encerra a suspensão sem evento de retorno duplicado e é definitivo', () => {
    assert.deepEqual(detectarEventos({ ...base, suspenso: true }, { ...base, cancelado: true }), ['cliente.cancelado', 'cliente.suspensao_encerrada']);
    assert.deepEqual(detectarEventos({ ...base, cancelado: true, suspenso: true }, { ...base, cancelado: true }), []);
  });

  test('esteira concluída exige finalização e follow up final, ou conclusão unilateral', () => {
    assert.equal(situacaoCliente({ dataFinalizacao: '2026-12-01' }).concluido, false);
    assert.equal(situacaoCliente({ dataFinalizacao: '2026-12-01', dataFollowUpFinal: '2026-12-10' }).concluido, true);
    assert.equal(situacaoCliente({ conclusaoUnilateralCapacitacao: true }).concluido, true);
    assert.equal(situacaoCliente({ alerta: true }).riscoChurn, true);
  });

  test('assinatura do webhook confere e expira', () => {
    const corpo = JSON.stringify({ a: 1 });
    const cab = assinarWebhook('segredo', corpo, 1000);
    assert.equal(conferirAssinaturaWebhook('segredo', corpo, cab, 1100), true);
    assert.equal(conferirAssinaturaWebhook('outro', corpo, cab, 1100), false);
    assert.equal(conferirAssinaturaWebhook('segredo', corpo + ' ', cab, 1100), false);
    assert.equal(conferirAssinaturaWebhook('segredo', corpo, cab, 2000), false);
  });

  test('chave gerada é única e guardada só como hash', () => {
    const a = gerarChaveIntegracao(), b = gerarChaveIntegracao();
    assert.notEqual(a.chave, b.chave);
    assert.match(a.chave, /^rdr_/);
    assert.equal(a.hash, hashChaveIntegracao(a.chave));
    assert.ok(a.chave.startsWith(a.prefixo));
  });

  test('URL de webhook só http(s) e sem credenciais', () => {
    assert.equal(validarUrlWebhook(''), null);
    assert.equal(validarUrlWebhook('https://cs.exemplo.com/radar'), 'https://cs.exemplo.com/radar');
    assert.throws(() => validarUrlWebhook('ftp://x'), ErroIntegracao);
    assert.throws(() => validarUrlWebhook('https://u:s@x.com'), ErroIntegracao);
  });
});

describe('integrações com PostgreSQL', () => {
  let pg, repo, gerenciar, chaveWebhook, chaveLeitura, chaveCompleta, indice;
  const enviados = [];
  let respostaEnviador = 200;
  const enviador = async (url, corpo, cabecalhos) => {
    enviados.push({ url, corpo, cabecalhos });
    if (respostaEnviador instanceof Error) throw respostaEnviador;
    return { status: respostaEnviador };
  };

  before(async () => {
    pg = await iniciarPostgresTeste();
    repo = new IntegracoesRepository(pg.pool);
    gerenciar = new GerenciarChavesIntegracao(repo, enviador);
  });
  after(async () => { indice?.encerrar(); await pg?.encerrar(); });
  beforeEach(async () => {
    await pg.limpar();
    await pg.pool.query('truncate integracao_chaves, integracao_eventos, integracao_entregas, integracao_estado_clientes, integracao_atualizacoes_recebidas cascade');
    enviados.length = 0;
    respostaEnviador = 200;
    const criador = { uid: 'master1', nome: 'Master' };
    chaveWebhook = await gerenciar.criar({ nome: 'CS webhook', escopos: ['ocorrencias:ler'], webhookUrl: 'https://cs.exemplo.com/hook', webhookEventos: ['cliente.suspenso', 'cliente.risco_churn'] }, criador);
    chaveLeitura = await gerenciar.criar({ nome: 'Só leitura', escopos: ['ocorrencias:ler'], webhookUrl: null, webhookEventos: [] }, criador);
    chaveCompleta = await gerenciar.criar({ nome: 'Sistema do CS', escopos: ['ocorrencias:ler', 'ocorrencias:atualizar'], webhookUrl: null, webhookEventos: [] }, criador);
  });

  test('primeira leitura não gera eventos; mudança gera evento só para quem assinou', async () => {
    let empresas = [
      { id: 'e1', nomeEmpresa: 'Central Um', idCentral: '100', isSuspended: false },
      { id: 'e2', nomeEmpresa: 'Central Dois', idCentral: '200', isSuspended: true },
    ];
    const monitor = new MonitorarEventosIntegracao({ dados: async () => empresas }, repo);
    assert.equal(await monitor.execute(), 0);
    assert.equal((await repo.listarEventos(0, 10)).length, 0);

    empresas = [
      { ...empresas[0], isSuspended: true, dataSuspensao: '2026-12-14' },
      { ...empresas[1], isOngoing: true },
    ];
    assert.equal(await monitor.execute(), 2);
    const eventos = await repo.listarEventos(0, 10);
    assert.deepEqual(eventos.map(e => e.tipo).sort(), ['cliente.ongoing', 'cliente.suspenso']);
    const suspenso = eventos.find(e => e.tipo === 'cliente.suspenso');
    assert.equal(suspenso.idCentral, '100');
    assert.equal(suspenso.dados.cliente.situacao.dataSuspensao, '2026-12-14');

    // Só cliente.suspenso tem assinante (chaveWebhook); ongoing não entra na fila.
    const { rows } = await pg.pool.query('select evento_id, chave_id from integracao_entregas');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].chave_id, chaveWebhook.id);

    // Nova instância (reinício do processo) não repete eventos.
    assert.equal(await new MonitorarEventosIntegracao({ dados: async () => empresas }, repo).execute(), 0);
  });

  test('entrega assinada, reenvio após falha e falha definitiva com chave revogada', async () => {
    let empresas = [{ id: 'e1', nomeEmpresa: 'Central Um', idCentral: '100' }];
    const monitor = new MonitorarEventosIntegracao({ dados: async () => empresas }, repo);
    await monitor.execute();
    empresas = [{ ...empresas[0], isSuspended: true }];
    await monitor.execute();

    const entregar = new EntregarWebhooksIntegracao(repo, enviador);
    respostaEnviador = 500;
    assert.equal(await entregar.execute(), 0);
    let [linha] = (await pg.pool.query('select status, tentativas, ultimo_status_http, proxima_tentativa_em from integracao_entregas')).rows;
    assert.equal(linha.status, 'pendente');
    assert.equal(linha.tentativas, 1);
    assert.equal(linha.ultimo_status_http, 500);
    assert.ok(new Date(linha.proxima_tentativa_em).getTime() > Date.now() + 30_000);

    // Antecipa a nova tentativa.
    await pg.pool.query('update integracao_entregas set proxima_tentativa_em = now()');
    respostaEnviador = 204;
    assert.equal(await entregar.execute(), 1);
    [linha] = (await pg.pool.query('select status, tentativas from integracao_entregas')).rows;
    assert.equal(linha.status, 'entregue');
    assert.equal(linha.tentativas, 2);

    const ultimo = enviados.at(-1);
    assert.equal(ultimo.url, 'https://cs.exemplo.com/hook');
    assert.equal(ultimo.cabecalhos['X-Radar-Evento'], 'cliente.suspenso');
    assert.equal(ultimo.cabecalhos['X-Radar-Tentativa'], '2');
    const corpo = JSON.parse(ultimo.corpo);
    assert.match(corpo.id, /^evt_\d+$/);
    assert.equal(corpo.idCentral, '100');
    assert.ok(conferirAssinaturaWebhook(chaveWebhook.webhookSegredo, ultimo.corpo, ultimo.cabecalhos['X-Radar-Assinatura'], Math.floor(Date.now() / 1000)));

    // Revogada: pendentes viram falha e nada mais é enviado.
    empresas = [{ ...empresas[0], alerta: true }];
    await monitor.execute();
    await gerenciar.revogar(chaveWebhook.id, 'Master');
    const antes = enviados.length;
    await entregar.execute();
    assert.equal(enviados.length, antes);
    const { rows } = await pg.pool.query("select status from integracao_entregas where status = 'pendente'");
    assert.equal(rows.length, 0);
    await assert.rejects(gerenciar.revogar(chaveWebhook.id, 'Master'), ErroIntegracao);
  });

  test('editar chave: permissões valem na autenticação, segredo mantido ao trocar URL e gerado ao incluir webhook', async () => {
    // Sem webhook → com webhook: gera segredo (devolvido uma vez).
    const r1 = await gerenciar.editar(chaveLeitura.id, { escopos: ['ocorrencias:ler', 'ocorrencias:atualizar'], webhookUrl: 'https://a.exemplo.com/h', webhookEventos: ['cliente.cancelado'] });
    assert.match(r1.webhookSegredo, /^whsec_/);
    const autenticada = await repo.autenticar(hashChaveIntegracao(chaveLeitura.chave));
    assert.deepEqual(autenticada.escopos.sort(), ['ocorrencias:atualizar', 'ocorrencias:ler']);

    // Trocar a URL mantém o segredo já entregue.
    const r2 = await gerenciar.editar(chaveLeitura.id, { escopos: ['ocorrencias:ler'], webhookUrl: 'https://b.exemplo.com/h', webhookEventos: ['cliente.cancelado'] });
    assert.equal(r2.webhookSegredo, null);
    const webhook = await repo.webhookDaChave(chaveLeitura.id);
    assert.equal(webhook.url, 'https://b.exemplo.com/h');
    assert.equal(webhook.segredo, r1.webhookSegredo);
    const [lista] = (await repo.listarChaves()).filter(c => c.id === chaveLeitura.id);
    assert.deepEqual(lista.escopos, ['ocorrencias:ler']);

    // Evento retirado: entrega pendente dele é encerrada; o que continua assinado segue na fila.
    let empresas = [{ id: 'e1', nomeEmpresa: 'Central Um', idCentral: '100' }];
    const monitor = new MonitorarEventosIntegracao({ dados: async () => empresas }, repo);
    await monitor.execute();
    empresas = [{ ...empresas[0], isSuspended: true, alerta: true }];
    await monitor.execute();
    await gerenciar.editar(chaveWebhook.id, { escopos: ['ocorrencias:ler'], webhookUrl: 'https://cs.exemplo.com/novo', webhookEventos: ['cliente.risco_churn'] });
    const { rows } = await pg.pool.query(`select ev.tipo, e.status from integracao_entregas e join integracao_eventos ev on ev.id = e.evento_id
      where e.chave_id = $1 order by ev.tipo`, [chaveWebhook.id]);
    assert.deepEqual(rows.map(r => `${r.tipo}:${r.status}`), ['cliente.risco_churn:pendente', 'cliente.suspenso:falhou']);

    // Revogada não é editável; validação de URL e eventos.
    await gerenciar.revogar(chaveCompleta.id, 'Master');
    await assert.rejects(gerenciar.editar(chaveCompleta.id, { escopos: ['ocorrencias:ler'], webhookUrl: null, webhookEventos: [] }), e => e.status === 404);
    assert.throws(() => lerPedidoEdicaoChave({ escopos: ['ocorrencias:ler'], webhookUrl: 'https://x.com', webhookEventos: [] }), ErroIntegracao);
    assert.throws(() => lerPedidoEdicaoChave({ escopos: [], webhookUrl: null }), ErroIntegracao);
  });

  test('ocorrências por IdCentral e atualização idempotente com aviso para o Radar', async () => {
    await pg.semear([
      ['empresas/e1', { nomeEmpresa: 'Central Um', idCentral: '100', alerta: true, updatedAt: 1 }],
      ['empresas/e2', { nomeEmpresa: 'Outra', idCentral: '200', updatedAt: 1 }],
      ['ocorrencias/o1', { empresa: 'central um ', tipo: 'Problema', descricao: 'A', responsavel: 'Ana', dataOcorrencia: 2000, updatedAt: 2000, idSeqFormatted: '#10' }],
      ['ocorrencias/o2', { empresa: 'Central Um', tipo: 'Dúvida', descricao: 'B', responsavel: 'Ana', dataOcorrencia: 3000, updatedAt: 3000 }],
      ['ocorrencias/o3', { empresa: 'Outra', tipo: 'Dúvida', descricao: 'C', responsavel: 'Ana', dataOcorrencia: 4000, updatedAt: 4000 }],
    ]);
    indice = new IndiceSincronizacao(pg.pool);
    const api = new ApiIntegracoes(pg.banco, indice, repo, () => 9_000);

    const lista = await api.ocorrenciasDaCentral('100', { desde: null, pagina: 1, limite: 100 });
    assert.deepEqual(lista.ocorrencias.map(o => o.id), ['o2', 'o1']);
    assert.equal(lista.ocorrencias[1].cliente.idCentral, '100');
    assert.equal(lista.ocorrencias[1].numero, '#10');
    assert.equal((await api.ocorrenciasDaCentral('100', { desde: 2500, pagina: 1, limite: 100 })).total, 1);
    await assert.rejects(api.ocorrenciasDaCentral('999', { desde: null, pagina: 1, limite: 100 }), e => e.status === 404);
    assert.equal((await api.clientesDaCentral('100')).clientes[0].situacao.riscoChurn, true);

    const chave = { id: chaveCompleta.id, nome: 'Sistema do CS', escopos: ['ocorrencias:ler', 'ocorrencias:atualizar'] };
    const pedido = { descricao: 'Cliente retornou.', autor: 'Bruno', idExterno: 'cs-1' };
    const r1 = await api.adicionarAtualizacao('o1', pedido, chave);
    assert.equal(r1.criada, true);
    const r2 = await api.adicionarAtualizacao('o1', pedido, chave);
    assert.equal(r2.criada, false);
    const doc = (await pg.banco.doc('ocorrencias/o1').get()).data();
    assert.equal(doc.atualizacoes.length, 1);
    assert.equal(doc.atualizacoes[0].origem, 'integracao');
    assert.equal(doc.atualizacoes[0].sistema, 'Sistema do CS');
    assert.equal(doc.atualizacoes[0].responsavel, 'Bruno');
    assert.equal(doc.updatedAt, 9_000);

    const avisos = await repo.listarAtualizacoesRecebidas(0, 20, null);
    assert.equal(avisos.atualizacoes.length, 1);
    assert.equal(avisos.atualizacoes[0].idCentral, '100');
    assert.equal(avisos.atualizacoes[0].responsavel, 'Ana');
    assert.equal((await repo.listarAtualizacoesRecebidas(null, 20, null)).atualizacoes.length, 0);

    // Master (sem filtro) vê todas; os demais, só as das ocorrências de que são responsáveis.
    await pg.semear([['ocorrencias/o4', { empresa: 'Outra', tipo: 'Dúvida', descricao: 'D', responsavel: 'Carlos  Lima', dataOcorrencia: 5000, updatedAt: 5000 }]]);
    await api.adicionarAtualizacao('o4', { descricao: 'Retorno do CS.', autor: null, idExterno: 'cs-2' }, chave);
    await api.adicionarAtualizacao('o3', { descricao: 'Outro retorno.', autor: null, idExterno: 'cs-3' }, chave);
    const ana = { responsavelChave: chaveResponsavel('  ANA ') };
    const carlos = { responsavelChave: chaveResponsavel('Carlos Lima') };
    assert.deepEqual((await repo.listarAtualizacoesRecebidas(0, 20, null)).atualizacoes.map(a => a.ocorrenciaId), ['o1', 'o4', 'o3']);
    assert.deepEqual((await repo.listarAtualizacoesRecebidas(0, 20, ana)).atualizacoes.map(a => a.ocorrenciaId), ['o1', 'o3']);
    assert.deepEqual((await repo.listarAtualizacoesRecebidas(0, 20, carlos)).atualizacoes.map(a => a.ocorrenciaId), ['o4']);
    const recentesAna = await repo.listarAtualizacoesRecentes(30, ana);
    assert.deepEqual(recentesAna.atualizacoes.map(a => a.ocorrenciaId), ['o3', 'o1']);
    assert.equal(recentesAna.ultimoId, (await repo.listarAtualizacoesRecentes(30, null)).atualizacoes[0].id);
    assert.equal((await repo.listarAtualizacoesRecentes(30, { responsavelChave: 'ninguem' })).atualizacoes.length, 0);
    await assert.rejects(api.adicionarAtualizacao('nao-existe', pedido, chave), e => e.status === 404);
  });

  test('rotas HTTP: chave, escopo, JSON e erros no formato da API', async () => {
    await pg.semear([
      ['empresas/e1', { nomeEmpresa: 'Central Um', idCentral: '100', updatedAt: 1 }],
      ['ocorrencias/o1', { empresa: 'Central Um', tipo: 'Problema', descricao: 'A', responsavel: 'Ana', dataOcorrencia: 2000, updatedAt: 2000 }],
    ]);
    indice?.encerrar();
    indice = new IndiceSincronizacao(pg.pool);
    const app = express();
    app.use(express.json());
    registrarIntegracoes(app, { banco: pg.banco, pool: pg.pool, indice, usuarios: null, autenticador: new AutenticadorRadar(null, null), tarefasAutomaticas: false });
    const servidor = app.listen(0);
    const url = `http://127.0.0.1:${servidor.address().port}/api/integracoes`;
    try {
      const doc = await (await fetch(`${url}/v1`)).json();
      assert.equal(doc.versao, 'v1');
      assert.ok(doc.endpoints.length >= 5);

      let r = await fetch(`${url}/v1/centrais/100`);
      assert.equal(r.status, 401);
      assert.equal((await r.json()).erro.codigo, 'nao_autenticado');

      r = await fetch(`${url}/v1/centrais/100`, { headers: { Authorization: 'Bearer rdr_invalida_xxxxxxxxxxxxxxxx' } });
      assert.equal(r.status, 401);

      r = await fetch(`${url}/v1/centrais/100/ocorrencias`, { headers: { 'X-Api-Key': chaveLeitura.chave } });
      assert.equal(r.status, 200);
      assert.equal((await r.json()).ocorrencias[0].id, 'o1');

      r = await fetch(`${url}/v1/ocorrencias/o1/atualizacoes`, {
        method: 'POST', headers: { Authorization: `Bearer ${chaveLeitura.chave}`, 'Content-Type': 'application/json' }, body: '{"descricao":"x"}',
      });
      assert.equal(r.status, 403);

      r = await fetch(`${url}/v1/ocorrencias/o1/atualizacoes`, {
        method: 'POST', headers: { Authorization: `Bearer ${chaveCompleta.chave}`, 'Content-Type': 'application/json' }, body: '{"descricao":',
      });
      assert.equal(r.status, 400);
      assert.equal((await r.json()).erro.codigo, 'json_invalido');

      r = await fetch(`${url}/v1/ocorrencias/o1/atualizacoes`, {
        method: 'POST', headers: { Authorization: `Bearer ${chaveCompleta.chave}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ descricao: 'Ok', idExterno: 7 }),
      });
      assert.equal(r.status, 201);
      assert.equal((await r.json()).ocorrencia.atualizacoes[0].idExterno, '7');

      r = await fetch(`${url}/v1/nada`, { headers: { Authorization: `Bearer ${chaveCompleta.chave}` } });
      assert.equal(r.status, 404);
      assert.equal((await r.json()).erro.codigo, 'rota_nao_encontrada');

      // Revogada: deixa de valer (após o cache de 30 s; aqui, um controlador novo).
      await gerenciar.revogar(chaveLeitura.id, 'Master');
      assert.equal(await repo.autenticar(hashChaveIntegracao(chaveLeitura.chave)), null);
    } finally {
      servidor.close();
    }
  });
});
