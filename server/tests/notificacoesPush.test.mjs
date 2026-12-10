// Notificações push: regras de quais eventos avisam, validação da inscrição, envio (com
// limpeza de aparelhos expirados), tabelas no PostgreSQL e o gancho em /api/dados.
import assert from 'node:assert/strict';
import test, { after, before, describe } from 'node:test';
import { iniciarPostgresTeste } from './helpers/postgresTeste.mjs';
import {
  avisoMensagemChat, avisosDeTarefas, descreverAparelho, validarInscricaoPush, InscricaoPushInvalida,
} from '../dist/domain/notificacoesPush.js';
import { NotificacoesPush } from '../dist/application/use-cases/NotificacoesPush.js';
import { PushRepository } from '../dist/infrastructure/postgres/PushRepository.js';
import { AcessarDadosNavegador } from '../dist/application/use-cases/AcessarDadosNavegador.js';
import { PushController } from '../dist/adapters/controllers/PushController.js';

const inscricao = (n = 1) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/aparelho-${n}`,
  keys: { p256dh: 'BOr1Gm5mQ_chave-publica', auth: 'segredo_auth' },
});

describe('regras de aviso', () => {
  test('tarefa nova criada por outra pessoa avisa o responsável', () => {
    const avisos = avisosDeTarefas([{
      colecao: 'checklist_tarefas', id: 't1', antes: undefined,
      depois: { treinadorId: 'u2', descricao: 'Ligar para o cliente', empresa: 'Cliente A', criadoPorNome: 'Ana', concluida: false },
    }], 'u1', 'Ana');
    assert.equal(avisos.length, 1);
    assert.deepEqual(avisos[0].uids, ['u2']);
    assert.equal(avisos[0].notificacao.titulo, 'Nova tarefa para você');
    assert.match(avisos[0].notificacao.corpo, /Cliente A · Ligar para o cliente/);
    assert.match(avisos[0].notificacao.corpo, /Por Ana/);
    assert.equal(avisos[0].notificacao.url, '/home?tarefas=abrir');
    assert.equal(avisos[0].notificacao.tag, 'tarefa-t1');
  });

  test('tarefa para si mesmo, concluída, excluída ou só editada não avisa', () => {
    const base = { treinadorId: 'u2', descricao: 'X', concluida: false };
    const alteracoes = [
      { colecao: 'checklist_tarefas', id: 'a', antes: undefined, depois: { ...base, treinadorId: 'u1' } },
      { colecao: 'checklist_tarefas', id: 'b', antes: undefined, depois: { ...base, concluida: true } },
      { colecao: 'checklist_tarefas', id: 'c', antes: undefined, depois: { ...base, excluida: true } },
      { colecao: 'checklist_tarefas', id: 'd', antes: base, depois: { ...base, descricao: 'Y' } },
      { colecao: 'checklist_tarefas', id: 'e', antes: base, depois: undefined },
      { colecao: 'ocorrencias', id: 'f', antes: undefined, depois: base },
    ];
    assert.deepEqual(avisosDeTarefas(alteracoes, 'u1', 'Ana'), []);
  });

  test('tarefa repassada avisa o novo responsável com o nome de quem repassou', () => {
    const [aviso] = avisosDeTarefas([{
      colecao: 'checklist_tarefas', id: 't9',
      antes: { treinadorId: 'u3', descricao: 'Revisar', criadoPorNome: 'Bia' },
      depois: { treinadorId: 'u2', descricao: 'Revisar', criadoPorNome: 'Bia' },
    }], 'u1', 'Carlos');
    assert.equal(aviso.notificacao.titulo, 'Tarefa repassada para você');
    assert.match(aviso.notificacao.corpo, /Por Carlos/);
  });

  test('mensagem do WhatsApp usa o nome do contato do cliente e a empresa, e não aparece com o Radar visível', () => {
    const aviso = avisoMensagemChat(['u1', 'u2'], {
      id: '5586999@c.us', telefone: '5586999', nomeContato: 'Zé', nomePersonalizado: null, ultimaMensagemPrevia: null,
      vinculos: [{ nomeEmpresa: 'Transportes X', contatoNome: 'José Silva', ongoing: true }], usuarioRadar: null,
    }, { tipo: 'texto', texto: '  Bom dia,\n preciso de ajuda ' });
    assert.deepEqual(aviso.uids, ['u1', 'u2']);
    assert.equal(aviso.notificacao.titulo, 'Nova mensagem de José Silva');
    assert.equal(aviso.notificacao.corpo, 'Transportes X (Ongoing)\nBom dia, preciso de ajuda');
    assert.equal(aviso.notificacao.url, '/conversas?conversa=5586999%40c.us');
    assert.equal(aviso.notificacao.pularSeVisivel, true);
  });

  test('áudio sem texto vira rótulo do tipo', () => {
    const aviso = avisoMensagemChat(['u1'], {
      id: 'x@lid', telefone: null, nomeContato: null, nomePersonalizado: null, ultimaMensagemPrevia: null, vinculos: [], usuarioRadar: null,
    }, { tipo: 'audio', texto: '' });
    assert.equal(aviso.notificacao.titulo, 'Nova mensagem de Contato sem telefone');
    assert.equal(aviso.notificacao.corpo, '🎤 Áudio');
  });

  test('inscrição só aceita endpoint HTTPS e chaves base64url', () => {
    assert.deepEqual(validarInscricaoPush(inscricao()), {
      endpoint: inscricao().endpoint, p256dh: 'BOr1Gm5mQ_chave-publica', auth: 'segredo_auth',
    });
    for (const invalida of [
      null, {}, { ...inscricao(), endpoint: 'http://fcm.googleapis.com/x' },
      { ...inscricao(), endpoint: 'https://user:senha@exemplo.com/x' }, { ...inscricao(), endpoint: 'nada' },
      { ...inscricao(), keys: { p256dh: 'com espaço', auth: 'x' } }, { ...inscricao(), keys: { p256dh: 'x' } },
    ]) {
      assert.throws(() => validarInscricaoPush(invalida), InscricaoPushInvalida);
    }
  });

  test('descrição do aparelho', () => {
    assert.equal(descreverAparelho('Mozilla/5.0 (Linux; Android 14) AppleWebKit Chrome/131.0 Mobile Safari/537.36'), 'Chrome no Android');
    assert.equal(descreverAparelho('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Version/17.4 Mobile/15E148 Safari/604.1'), 'Safari no iPhone/iPad');
    assert.equal(descreverAparelho(undefined), null);
  });
});

describe('envio', () => {
  function repositorioFalso(inscricoes) {
    const removidos = [];
    const marcados = [];
    return {
      removidos, marcados,
      listarPorUids: async (uids) => inscricoes.filter(i => uids.includes(i.uid)),
      removerEndpoints: async (eps) => { removidos.push(...eps); },
      marcarEnvio: async (eps) => { marcados.push(...eps); },
      obterOuCriarChaves: async (gerar) => gerar(),
    };
  }

  test('envia a todos os aparelhos dos usuários, uma vez cada, e apaga os expirados', async () => {
    const repo = repositorioFalso([
      { uid: 'u1', endpoint: 'https://p/1', p256dh: 'a', auth: 'b' },
      { uid: 'u1', endpoint: 'https://p/2', p256dh: 'a', auth: 'b' },
      { uid: 'u2', endpoint: 'https://p/3', p256dh: 'a', auth: 'b' },
      { uid: 'u3', endpoint: 'https://p/4', p256dh: 'a', auth: 'b' },
    ]);
    const enviados = [];
    const enviador = {
      gerarChaves: () => ({ publica: 'pub', privada: 'priv' }),
      enviar: async (i, notificacao, chaves) => {
        enviados.push(i.endpoint);
        assert.equal(chaves.publica, 'pub');
        assert.equal(notificacao.titulo, 'Oi');
        return i.endpoint === 'https://p/2' ? 'expirado' : i.endpoint === 'https://p/3' ? 'falhou' : 'enviado';
      },
    };
    const push = new NotificacoesPush(repo, enviador);
    const total = await push.enviar(['u1', 'u2', 'u1'], { titulo: 'Oi', corpo: '', url: '/home', tag: 't' });
    assert.equal(total, 1);
    assert.deepEqual(enviados.sort(), ['https://p/1', 'https://p/2', 'https://p/3']);
    assert.deepEqual(repo.removidos, ['https://p/2']);
    assert.deepEqual(repo.marcados, ['https://p/1']);
  });

  test('sem aparelhos inscritos não gera chaves nem chama o serviço', async () => {
    const repo = repositorioFalso([]);
    repo.obterOuCriarChaves = async () => { throw new Error('não deveria ler as chaves'); };
    const push = new NotificacoesPush(repo, { gerarChaves: () => assert.fail(), enviar: () => assert.fail() });
    assert.equal(await push.enviar(['u1'], { titulo: 'x', corpo: '', url: '/', tag: 't' }), 0);
  });

  test('disparar nunca propaga erro', async () => {
    const repo = repositorioFalso([]);
    repo.listarPorUids = async () => { throw new Error('banco fora'); };
    const push = new NotificacoesPush(repo, { gerarChaves: () => ({}), enviar: async () => 'enviado' });
    const avisos = [];
    const original = console.warn;
    console.warn = (...args) => avisos.push(args.join(' '));
    try {
      push.disparar([{ uids: ['u1'], notificacao: { titulo: 'x', corpo: '', url: '/', tag: 't' } }]);
      await new Promise(r => setTimeout(r, 10));
    } finally { console.warn = original; }
    assert.equal(avisos.length, 1);
  });

  test('rotas: 503 sem serviço e 400 para inscrição inválida', async () => {
    const resposta = () => {
      const r = { statusCode: 200, corpo: null, locals: { usuarioRadar: { uid: 'u1', role: 'treinador' } } };
      r.set = () => r; r.status = (s) => { r.statusCode = s; return r; }; r.json = (c) => { r.corpo = c; return r; };
      return r;
    };
    const semServico = resposta();
    await new PushController(null).configuracao({}, semServico);
    assert.equal(semServico.statusCode, 503);

    const push = new NotificacoesPush(repositorioFalso([]), { gerarChaves: () => ({}), enviar: async () => 'enviado' });
    const invalida = resposta();
    await new PushController(push).inscrever({ body: { inscricao: { endpoint: 'http://x' } }, headers: {} }, invalida);
    assert.equal(invalida.statusCode, 400);
    assert.equal(invalida.corpo.error, 'Inscrição de notificação inválida.');
  });
});

describe('PostgreSQL', () => {
  let pg;
  before(async () => { pg = await iniciarPostgresTeste(); });
  after(async () => { await pg?.encerrar(); });

  test('aparelho troca de dono ao ser reinscrito; cada um só remove o próprio', async () => {
    const repo = new PushRepository(pg.pool);
    const insc = validarInscricaoPush(inscricao(7));
    await repo.salvar('u1', insc, 'Chrome no Android');
    assert.equal(await repo.contarPorUid('u1'), 1);
    await repo.salvar('u2', insc, 'Chrome no Android');
    assert.equal(await repo.contarPorUid('u1'), 0);
    assert.deepEqual((await repo.listarPorUids(['u2'])).map(i => i.uid), ['u2']);
    assert.equal(await repo.remover('u1', insc.endpoint), false);
    assert.equal(await repo.remover('u2', insc.endpoint), true);
    assert.equal(await repo.contarPorUid('u2'), 0);
  });

  test('chaves VAPID são geradas uma vez e reaproveitadas mesmo com geração simultânea', async () => {
    const repo = new PushRepository(pg.pool);
    let n = 0;
    const gerar = () => ({ publica: `pub${++n}`, privada: `priv${n}` });
    const [a, b] = await Promise.all([repo.obterOuCriarChaves(gerar), repo.obterOuCriarChaves(gerar)]);
    assert.deepEqual(a, b);
    assert.deepEqual(await repo.obterOuCriarChaves(gerar), a);
  });

  test('gravação de tarefa pelo /api/dados chama o observador só depois de confirmada', async () => {
    await pg.semear([
      ['usuarios/master1', { role: 'master', nome: 'Master' }],
      ['usuarios/treinador1', { role: 'treinador', nome: 'Treinador' }],
    ]);
    const recebidos = [];
    const api = new AcessarDadosNavegador(pg.banco, (ctx, alteracoes) => {
      recebidos.push(...avisosDeTarefas(alteracoes, ctx.uid, ctx.cadastro?.nome ?? null));
    });
    const ctx = { uid: 'master1', cadastro: { role: 'master', nome: 'Master' } };
    await api.gravar(ctx, { escritas: [{
      tipo: 'set', caminho: 'checklist_tarefas/nova1',
      dados: { treinadorId: 'treinador1', treinadorNome: 'Treinador', descricao: 'Enviar proposta', concluida: false, criadoPorId: 'master1', criadoPorNome: 'Master', createdAt: 1 },
    }] });
    assert.equal(recebidos.length, 1);
    assert.deepEqual(recebidos[0].uids, ['treinador1']);

    // Gravação recusada (sem permissão) não avisa ninguém.
    await assert.rejects(api.gravar({ uid: 'x', cadastro: undefined }, { escritas: [{
      tipo: 'set', caminho: 'checklist_tarefas/nova2', dados: { treinadorId: 'treinador1', descricao: 'X', concluida: false },
    }] }));
    assert.equal(recebidos.length, 1);
  });
});
