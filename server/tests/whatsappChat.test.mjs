import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test, { after, before, beforeEach } from 'node:test';
import {
  assinarMensagem,
  chaveTelefone,
  classificarTipoMensagem,
  ehConversaIndividual,
  IndiceTelefonesClientes,
  previaMensagem,
  extensaoMidia,
  nomeArquivoSeguro,
  normalizarAck,
  proximoAck,
  statusInicialMidia,
  telefoneDoIdConversa,
  validarAnexoEnvio,
  normalizarTelefoneNovaConversa,
  validarDestinosEncaminhar,
  validarEmojiReacao,
  validarTextoEnvio,
  tipoImagemFotoPerfil,
  VALIDADE_FOTO_PERFIL_MS,
  verificarAcaoDoAutor,
} from '../dist/domain/whatsappChat.js';
import { citacaoDaMensagem, converterReacao } from '../dist/infrastructure/whatsapp/WhatsAppWebClient.js';
import { ArmazenamentoMidiaDisco } from '../dist/infrastructure/whatsapp/ArmazenamentoMidiaDisco.js';
import { ChatWhatsApp } from '../dist/application/use-cases/ChatWhatsApp.js';
import { ChatWhatsAppController } from '../dist/adapters/controllers/ChatWhatsAppController.js';
import { WhatsAppChatRepository } from '../dist/infrastructure/postgres/WhatsAppChatRepository.js';
import { WhatsAppController } from '../dist/adapters/controllers/WhatsAppController.js';
import { iniciarPostgresTeste } from './helpers/postgresTeste.mjs';

// ---------------------------------------------------------------- regras puras

test('telefones equivalentes com e sem 55, com e sem o nono dígito, geram a mesma chave', () => {
  const esperada = chaveTelefone('5586981020204');
  for (const variante of ['(86) 9 8102-0204', '86981020204', '558681020204', '8681020204', '086981020204']) {
    assert.equal(chaveTelefone(variante), esperada, variante);
  }
  assert.notEqual(chaveTelefone('5511981020204'), esperada, 'DDD diferente não casa');
  assert.equal(chaveTelefone(''), null);
  assert.equal(chaveTelefone('123'), null);
  assert.equal(chaveTelefone('+351 912 345 678'), '+351912345678');
});

test('só conversas individuais entram; grupos, status e canais ficam de fora', () => {
  assert.equal(ehConversaIndividual('558681020204@c.us'), true);
  assert.equal(ehConversaIndividual('123456789@lid'), true);
  assert.equal(ehConversaIndividual('120363000000@g.us'), false);
  assert.equal(ehConversaIndividual('status@broadcast'), false);
  assert.equal(ehConversaIndividual('120363000000@newsletter'), false);
  assert.equal(ehConversaIndividual(undefined), false);
  assert.equal(telefoneDoIdConversa('558681020204@c.us'), '558681020204');
  assert.equal(telefoneDoIdConversa('123@lid'), null);
});

test('tipos de sistema são ignorados e mídias ganham rótulo na prévia', () => {
  assert.equal(classificarTipoMensagem('chat'), 'texto');
  assert.equal(classificarTipoMensagem('ptt'), 'audio');
  assert.equal(classificarTipoMensagem('e2e_notification'), null);
  assert.equal(classificarTipoMensagem('reaction'), null);
  assert.equal(classificarTipoMensagem('poll_creation'), 'outro');
  assert.equal(previaMensagem('imagem', ''), '📷 Imagem');
  assert.equal(previaMensagem('imagem', 'nota fiscal'), '📷 Imagem: nota fiscal');
  assert.equal(previaMensagem('texto', '  oi\n\ntudo bem? '), 'oi tudo bem?');
});

test('índice liga o telefone ao contato do cliente, priorizando contatos com nome', () => {
  const indice = new IndiceTelefonesClientes([
    { id: 'e1', nomeEmpresa: 'Gama', telefone: '86 98102-0204', contatos: [{ nome: 'João', telefone: '86981020204', telefones: ['86981020204', '86999990000'] }] },
    { id: 'e2', nomeEmpresa: 'Delta', contatos: [{ nome: 'Ana', telefone: '1133334444' }] },
  ]);
  assert.deepEqual(indice.vinculos('558681020204'), [
    { empresaId: 'e1', nomeEmpresa: 'Gama', contatoNome: 'João' },
    { empresaId: 'e1', nomeEmpresa: 'Gama', contatoNome: null },
  ]);
  assert.equal(indice.vinculos('5586999990000')[0].contatoNome, 'João');
  assert.equal(indice.vinculos('551133334444')[0].nomeEmpresa, 'Delta');
  assert.deepEqual(indice.vinculos('5586900000000'), []);
  assert.deepEqual(indice.vinculos(null), []);
});

test('vínculo de cliente em Ongoing vem marcado; os demais não levam o campo', () => {
  const indice = new IndiceTelefonesClientes([
    { id: 'e1', nomeEmpresa: 'Gama', isOngoing: true, contatos: [{ nome: 'João', telefone: '86981020204' }] },
    { id: 'e2', nomeEmpresa: 'Delta', isOngoing: false, contatos: [{ nome: 'Ana', telefone: '1133334444' }] },
  ]);
  assert.deepEqual(indice.vinculos('5586981020204'), [{ empresaId: 'e1', nomeEmpresa: 'Gama', contatoNome: 'João', ongoing: true }]);
  assert.deepEqual(indice.vinculos('551133334444'), [{ empresaId: 'e2', nomeEmpresa: 'Delta', contatoNome: 'Ana' }]);
});

test('texto vazio ou longo demais é recusado antes de chegar ao WhatsApp', () => {
  assert.throws(() => validarTextoEnvio('   '), /Digite a mensagem/);
  assert.throws(() => validarTextoEnvio(undefined), /Digite a mensagem/);
  assert.throws(() => validarTextoEnvio('x'.repeat(4097)), /4096/);
  assert.equal(validarTextoEnvio('Olá!\n'), 'Olá!');
});

test('mensagens do Radar saem com o nome em negrito e o texto na linha de baixo; sem nome, sem assinatura', () => {
  assert.equal(assinarMensagem('Pedro Henrique', 'Olá! Bom dia!'), '*Pedro Henrique:*\nOlá! Bom dia!');
  assert.equal(assinarMensagem('Pedro Henrique', 'linha 1\nlinha 2'), '*Pedro Henrique:*\nlinha 1\nlinha 2');
  assert.equal(assinarMensagem('Pedro Henrique', ''), '*Pedro Henrique:*');
  assert.equal(assinarMensagem(' Ana *Lu*\n ', 'oi'), '*Ana Lu:*\noi', 'asterisco e quebra de linha não quebram o negrito');
  assert.equal(assinarMensagem(null, 'oi'), 'oi');
  assert.equal(assinarMensagem('  ', 'oi'), 'oi');
});

test('status de entrega só avança; a falha só vale antes de a mensagem sair do aparelho', () => {
  assert.equal(normalizarAck(null), null);
  assert.equal(normalizarAck(undefined), null);
  assert.equal(normalizarAck(7), null);
  assert.equal(normalizarAck('3'), 3);
  assert.equal(proximoAck(null, 1), 1);
  assert.equal(proximoAck(1, 3), 3);
  assert.equal(proximoAck(3, 2), 3, 'entregue atrasado não desfaz o lido');
  assert.equal(proximoAck(2, null), 2);
  assert.equal(proximoAck(0, -1), -1);
  assert.equal(proximoAck(2, -1), 2, 'falha atrasada não apaga a entrega');
  assert.equal(proximoAck(-1, 1), 1, 'reenvio que deu certo substitui a falha');
});

test('anexo: limite de 16 MB, prefixo data: aceito, nome sem caminho e modo de envio pelo tipo', () => {
  const png = validarAnexoEnvio({ base64: 'data:image/png;base64,iVBORw0KGgo=', nome: '../../print tela.png' });
  assert.equal(png.mime, 'image/png');
  assert.equal(png.modo, 'imagem');
  assert.equal(png.nome, 'print tela.png');
  assert.equal(png.tamanho, 8);
  assert.equal(validarAnexoEnvio({ base64: 'AAAA', mime: 'video/mp4', nome: 'v.mp4' }).modo, 'video');
  assert.equal(validarAnexoEnvio({ base64: 'AAAA', mime: 'audio/ogg; codecs=opus', nome: 'a.ogg' }).modo, 'documento');
  assert.equal(validarAnexoEnvio({ base64: 'AAAA', mime: 'application/pdf', nome: 'nota.pdf' }).modo, 'documento');
  assert.equal(validarAnexoEnvio({ base64: 'AAAA', mime: 'audio/webm;codecs=opus', nome: 'gravacao.webm', voz: true }).modo, 'voz');
  assert.throws(() => validarAnexoEnvio({ base64: 'AAAA', mime: 'image/png', nome: 'x.png', voz: true }), (e) => e.status === 400);
  assert.equal(validarAnexoEnvio({ base64: 'AAAA', mime: 'application/pdf', nome: '' }).nome, 'arquivo.pdf');
  assert.throws(() => validarAnexoEnvio({ base64: '' }), (e) => e.status === 400);
  assert.throws(() => validarAnexoEnvio({ base64: 'não é base64!' }), (e) => e.status === 400);
  const grande = 'A'.repeat(Math.ceil((16 * 1024 * 1024 + 3) / 3) * 4);
  assert.throws(() => validarAnexoEnvio({ base64: grande, mime: 'application/pdf' }), (e) => e.status === 413);
});

test('arquivo recebido: grande demais fica só no celular; extensão e nome são seguros', () => {
  assert.equal(statusInicialMidia(null), null);
  assert.equal(statusInicialMidia({ mime: 'image/jpeg', nome: null, tamanho: 1000 }), 'pendente');
  assert.equal(statusInicialMidia({ mime: 'video/mp4', nome: null, tamanho: 30 * 1024 * 1024 }), 'grande');
  assert.equal(statusInicialMidia({ mime: 'video/mp4', nome: null, tamanho: null }), 'pendente');
  assert.equal(extensaoMidia('audio/ogg; codecs=opus', null), 'ogg');
  assert.equal(extensaoMidia('application/x-desconhecido', 'planilha.ODS'), 'ods');
  assert.equal(extensaoMidia(null, '../../etc/passwd'), 'bin');
  assert.equal(nomeArquivoSeguro('C:\\pasta\\rel<at>ório.pdf', 'x'), 'relatório.pdf');
  assert.equal(nomeArquivoSeguro('', 'arquivo.bin'), 'arquivo.bin');
});

test('armazenamento em disco só aceita nomes que ele mesmo gerou', async () => {
  const pasta = await fs.mkdtemp(path.join(os.tmpdir(), 'radar-midia-'));
  try {
    const armazenamento = new ArmazenamentoMidiaDisco(pasta);
    const arquivo = await armazenamento.salvar('true_123@lid_ABC', Buffer.from('conteudo'), 'pdf');
    assert.match(arquivo, /^[a-f0-9]{2}\/[a-f0-9]{40}\.pdf$/);
    assert.equal((await armazenamento.ler(arquivo)).toString(), 'conteudo');
    await assert.rejects(armazenamento.ler('../segredo.txt'), /inválido/);
    await assert.rejects(armazenamento.remover('ab/../../x.pdf'), /inválido/);
    await armazenamento.remover(arquivo);
    assert.equal(await armazenamento.ler(arquivo), null);
  } finally {
    await fs.rm(pasta, { recursive: true, force: true });
  }
});

test('com o bloqueio ligado, a rota de envio automático recusa sem tocar no WhatsApp', async () => {
  let chamado = false;
  const controller = new WhatsAppController({ execute: async () => { chamado = true; return true; } }, {}, { execute: () => ({ status: 'connected' }) }, true);
  const res = { status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await controller.send({ body: { to: '86981020204', message: 'oi' } }, res);
  assert.equal(res.code, 403);
  assert.equal(chamado, false);
});

// ---------------------------------------------------------------- caso de uso (repositório real)

let pg;
let repositorio;
let pastaMidia;
before(async () => {
  pg = await iniciarPostgresTeste();
  repositorio = new WhatsAppChatRepository(pg.pool);
  pastaMidia = await fs.mkdtemp(path.join(os.tmpdir(), 'radar-chat-midia-'));
});
after(async () => {
  await pg?.encerrar();
  if (pastaMidia) await fs.rm(pastaMidia, { recursive: true, force: true });
});
beforeEach(async () => { await pg.pool.query('truncate whatsapp_envios_automaticos, whatsapp_reacoes, whatsapp_mensagens, whatsapp_conversas, whatsapp_plantonistas'); });

const CLIENTE = '558681020204@c.us';
const PESSOAL = '558699998888@c.us';
let sequencia = 0;
function mensagem(extras = {}) {
  sequencia += 1;
  return {
    id: `msg-${sequencia}`, conversaId: CLIENTE, telefone: telefoneDoIdConversa(extras.conversaId ?? CLIENTE),
    nomeContato: 'João', deMim: false, tipo: 'texto', texto: `mensagem ${sequencia}`, enviadaEm: 1_700_000_000_000 + sequencia * 1000,
    ...extras,
  };
}

function whatsappFalso() {
  const falso = {
    conectado: true,
    enviados: [],
    recentes: [],
    historico: new Map(),
    onMensagem(cb) { falso.receber = cb; },
    onConectado(cb) { falso.aoConectar = cb; },
    onConfirmacao(cb) { falso.confirmar = cb; },
    onEdicao(cb) { falso.editar = cb; },
    onApagada(cb) { falso.apagar = cb; },
    onReacao(cb) { falso.reagirEvento = cb; },
    reacoes: [],
    async reagir(id, emoji) { falso.reacoes.push({ id, emoji }); },
    /** Números com WhatsApp: telefone -> id da conversa. */
    numeros: new Map(),
    async resolverNumero(telefone) {
      const conversaId = falso.numeros.get(telefone);
      return conversaId ? { conversaId, telefone } : null;
    },
    estaConectado: () => falso.conectado,
    async enviarTexto(conversaId, texto, opcoes = {}) {
      falso.enviados.push({ conversaId, texto, ...(opcoes.citadaId ? { citadaId: opcoes.citadaId } : {}) });
      return mensagem({ conversaId, deMim: true, texto, nomeContato: null, enviadaEm: Date.now() });
    },
    editados: [],
    apagados: [],
    encaminhados: [],
    /** Conversas para as quais o WhatsApp recusa encaminhar. */
    falhaEncaminhar: new Set(),
    /** Simula o WhatsApp recusando editar ou apagar (prazo vencido no aparelho). */
    recusar: false,
    async editarMensagem(id, texto) {
      if (falso.recusar) throw Object.assign(new Error('O WhatsApp não permitiu editar.'), { status: 400 });
      falso.editados.push({ id, texto });
    },
    async apagarParaTodos(id) {
      if (falso.recusar) throw Object.assign(new Error('O WhatsApp não permitiu apagar.'), { status: 400 });
      falso.apagados.push(id);
    },
    async encaminhar(id, conversaId) {
      if (falso.falhaEncaminhar.has(conversaId)) throw new Error('O WhatsApp não encontrou a conversa.');
      falso.encaminhados.push({ id, conversaId });
    },
    /** Arquivos que o WhatsApp entrega por id de mensagem (ausente: não entrega). */
    arquivos: new Map(),
    downloads: 0,
    async baixarMidia(id) {
      falso.downloads += 1;
      return falso.arquivos.get(id) ?? null;
    },
    async enviarMidia(conversaId, anexo, legenda) {
      falso.enviados.push({ conversaId, texto: legenda, arquivo: anexo.nome, modo: anexo.modo });
      return mensagem({
        conversaId, deMim: true, texto: legenda, nomeContato: null, tipo: anexo.modo === 'voz' ? 'audio' : anexo.modo,
        midia: { mime: anexo.mime, nome: anexo.nome, tamanho: anexo.tamanho },
      });
    },
    /** Fotos de perfil por conversa (ausente: sem foto); `falhaFoto` simula erro na consulta. */
    fotos: new Map(),
    consultasFoto: 0,
    falhaFoto: false,
    async baixarFotoPerfil(conversaId) {
      falso.consultasFoto += 1;
      await new Promise((r) => setTimeout(r, 5));
      if (falso.falhaFoto) throw new Error('Tempo limite ao consultar a foto no WhatsApp.');
      return falso.fotos.get(conversaId) ?? null;
    },
    async listarConversasRecentes() { return falso.recentes; },
    async buscarMensagens(id) { return falso.historico.get(id) ?? []; },
  };
  return falso;
}

const indiceFixo = { obter: async () => new IndiceTelefonesClientes([{ id: 'e1', nomeEmpresa: 'Gama', contatos: [{ nome: 'João', telefone: '86981020204' }] }]) };

function criarChat(somenteClientes = false) {
  const whatsapp = whatsappFalso();
  const armazenamento = new ArmazenamentoMidiaDisco(pastaMidia);
  const chat = new ChatWhatsApp(repositorio, whatsapp, indiceFixo, armazenamento, { somenteClientes, intervaloFotosMs: 0 });
  const eventos = [];
  chat.aoMudar((e) => eventos.push(e));
  return { chat, whatsapp, eventos, armazenamento };
}

test('mensagem recebida é gravada uma vez, conta como não lida e avisa a tela com o cliente vinculado', async () => {
  const { chat, eventos } = criarChat();
  const recebida = mensagem();
  assert.equal(await chat.registrar(recebida, { contarNaoLida: true }), 'nova');
  assert.equal(await chat.registrar(recebida, { contarNaoLida: true }), 'existente');
  assert.equal(eventos.length, 1, 'reenvio do mesmo id não avisa de novo');
  assert.equal(eventos[0].conversa.naoLidas, 1);
  assert.equal(eventos[0].conversa.vinculos[0].nomeEmpresa, 'Gama');
  const [conversa] = await chat.listarConversas();
  assert.equal(conversa.ultimaMensagemPrevia, recebida.texto);
  assert.equal((await chat.listarMensagens(CLIENTE)).length, 1);
});

test('modo "só clientes" não grava conversas particulares nem as expõe', async () => {
  const { chat, eventos } = criarChat(true);
  assert.equal(await chat.registrar(mensagem({ conversaId: PESSOAL }), { contarNaoLida: true }), 'ignorada');
  assert.equal(await chat.registrar(mensagem(), { contarNaoLida: true }), 'nova');
  const { rows } = await pg.pool.query('select id from whatsapp_conversas');
  assert.deepEqual(rows.map((r) => r.id), [CLIENTE]);
  assert.equal(eventos.length, 1);
  await assert.rejects(chat.listarMensagens(PESSOAL), /não encontrada/);
});

test('envio pelo Radar registra quem enviou, zera as não lidas e não duplica com o evento do WhatsApp', async () => {
  const { chat, whatsapp } = criarChat();
  await chat.registrar(mensagem(), { contarNaoLida: true });
  const enviada = await chat.enviar(CLIENTE, 'Confirmado para amanhã às 9h', { uid: 'u1', nome: 'Pedro' });
  // Sai com a assinatura de quem enviou, como no WhatsCRM.
  assert.deepEqual(whatsapp.enviados, [{ conversaId: CLIENTE, texto: '*Pedro:*\nConfirmado para amanhã às 9h' }]);
  assert.equal(enviada.enviadoPorNome, 'Pedro');
  // O mesmo envio chega depois pelo evento message_create, sem autor: não sobrescreve nem duplica.
  await chat.registrar({ ...enviada, telefone: '558681020204', nomeContato: null }, { contarNaoLida: true });
  const mensagens = await chat.listarMensagens(CLIENTE);
  assert.equal(mensagens.length, 2);
  assert.equal(mensagens[1].enviadoPorUid, 'u1');
  assert.equal((await chat.listarConversas())[0].naoLidas, 0);
});

test('o autor é completado quando o evento do WhatsApp chega antes da resposta do envio', async () => {
  const saida = mensagem({ deMim: true, nomeContato: null });
  await repositorio.registrarMensagem(saida, { contarNaoLida: true });
  const resultado = await repositorio.registrarMensagem(saida, { contarNaoLida: false, autor: { uid: 'u2', nome: 'Ana' } });
  assert.equal(resultado.nova, false);
  assert.equal(resultado.mensagem.enviadoPorNome, 'Ana');
});

test('envio recusa texto vazio, conversa inexistente e WhatsApp desconectado', async () => {
  const { chat, whatsapp } = criarChat();
  await chat.registrar(mensagem(), { contarNaoLida: true });
  await assert.rejects(chat.enviar(CLIENTE, ' ', { uid: 'u1', nome: null }), (e) => e.status === 400);
  await assert.rejects(chat.enviar('5500000000000@c.us', 'oi', { uid: 'u1', nome: null }), (e) => e.status === 404);
  whatsapp.conectado = false;
  await assert.rejects(chat.enviar(CLIENTE, 'oi', { uid: 'u1', nome: null }), (e) => e.status === 503);
  assert.equal(whatsapp.enviados.length, 0);
});

test('marcar como lida zera o contador e avisa as telas', async () => {
  const { chat, eventos } = criarChat();
  await chat.registrar(mensagem(), { contarNaoLida: true });
  await chat.registrar(mensagem(), { contarNaoLida: true });
  const conversa = await chat.marcarComoLida(CLIENTE);
  assert.equal(conversa.naoLidas, 0);
  assert.equal(eventos.at(-1).tipo, 'conversa');
});

test('paginação volta no tempo sem perder mensagens do mesmo segundo', async () => {
  const mesmoSegundo = 1_800_000_000_000;
  for (let i = 0; i < 60; i++) {
    await repositorio.registrarMensagem(mensagem({ id: `p-${String(i).padStart(2, '0')}`, enviadaEm: mesmoSegundo }), { contarNaoLida: false });
  }
  const primeira = await repositorio.listarMensagens(CLIENTE, 50);
  assert.equal(primeira.length, 50);
  const segunda = await repositorio.listarMensagens(CLIENTE, 50, { enviadaEm: primeira[0].enviadaEm, id: primeira[0].id });
  assert.equal(segunda.length, 10);
  const ids = new Set([...primeira, ...segunda].map((m) => m.id));
  assert.equal(ids.size, 60);
});

test('recuperação após queda grava o que faltou sem duplicar e só então usa as não lidas do WhatsApp', async () => {
  const { chat, whatsapp } = criarChat();
  const antiga = mensagem();
  await chat.registrar(antiga, { contarNaoLida: true });
  await chat.marcarComoLida(CLIENTE);

  // Nada novo: a conversa lida no Radar continua lida, mesmo que o celular indique não lidas.
  whatsapp.recentes = [{ conversaId: CLIENTE, naoLidas: 3 }, { conversaId: '120363@g.us', naoLidas: 9 }];
  whatsapp.historico.set(CLIENTE, [antiga]);
  assert.equal(await chat.recuperarRecentes(), 0);
  assert.equal((await chat.listarConversas())[0].naoLidas, 0);

  // Chegou mensagem enquanto o processo estava fora.
  const perdida = mensagem();
  whatsapp.historico.set(CLIENTE, [antiga, perdida]);
  whatsapp.recentes = [{ conversaId: CLIENTE, naoLidas: 1 }];
  assert.equal(await chat.recuperarRecentes(), 1);
  const [conversa] = await chat.listarConversas();
  assert.equal(conversa.naoLidas, 1);
  assert.equal(conversa.ultimaMensagemPrevia, perdida.texto);
  assert.equal((await chat.listarMensagens(CLIENTE)).length, 2);
});

test('recuperação lê as conversas do WhatsApp pelo telefone e pelo @lid do mesmo contato como uma só', async () => {
  const { chat, whatsapp } = criarChat();
  const LID = '11240013303831@lid';
  // O cliente converte as duas conversas do WhatsApp para o id do Radar (o @lid).
  const antigaPeloTelefone = mensagem({ conversaId: LID, telefone: '5586981020204' });
  const novaPeloLid = mensagem({ conversaId: LID, telefone: '5586981020204' });
  whatsapp.historico.set(CLIENTE, [antigaPeloTelefone]);
  whatsapp.historico.set(LID, [novaPeloLid]);
  whatsapp.recentes = [{ conversaId: LID, naoLidas: 1, idsWhatsApp: [LID, CLIENTE] }];

  assert.equal(await chat.recuperarRecentes(), 1);
  const conversas = await chat.listarConversas();
  assert.deepEqual(conversas.map((c) => c.id), [LID]);
  assert.equal(conversas[0].naoLidas, 1);
  assert.equal((await chat.listarMensagens(LID)).length, 2);
});

test('mensagem antiga trazida pela recuperação não troca a prévia da mais recente', async () => {
  const recente = mensagem({ enviadaEm: 2_000_000_000_000 });
  await repositorio.registrarMensagem(recente, { contarNaoLida: false });
  await repositorio.registrarMensagem(mensagem({ enviadaEm: 1_000_000_000_000 }), { contarNaoLida: false });
  const conversa = await repositorio.obterConversa(CLIENTE);
  assert.equal(conversa.ultimaMensagemPrevia, recente.texto);
  assert.equal(conversa.ultimaMensagemEm, recente.enviadaEm);
});

// ---------------------------------------------------------------- arquivos (imagem, áudio, documento)

test('arquivo recebido é baixado em fila, guardado e servido para a tela; a tela é avisada quando fica pronto', async () => {
  const { chat, whatsapp, eventos } = criarChat();
  const recebida = mensagem({ tipo: 'imagem', texto: 'print do erro', midia: { mime: 'image/jpeg', nome: null, tamanho: 4 } });
  whatsapp.arquivos.set(recebida.id, { dados: Buffer.from('JPEG'), mime: 'image/jpeg', nome: null });
  assert.equal(await chat.registrar(recebida, { contarNaoLida: true }), 'nova');
  assert.equal(eventos[0].mensagem.midia.status, 'pendente');
  await chat.aguardarDownloads();

  const [gravada] = await chat.listarMensagens(CLIENTE);
  assert.deepEqual(gravada.midia, { status: 'disponivel', mime: 'image/jpeg', nome: null, tamanho: 4 });
  assert.equal(eventos.at(-1).mensagem.midia.status, 'disponivel', 'a tela troca "recebendo" pela imagem');
  const arquivo = await chat.obterArquivo(recebida.id);
  assert.equal(arquivo.dados.toString(), 'JPEG');
  assert.equal(arquivo.mime, 'image/jpeg');
  // Reenvio do mesmo id não baixa de novo.
  await chat.registrar(recebida, { contarNaoLida: true });
  await chat.aguardarDownloads();
  assert.equal(whatsapp.downloads, 1);
});

test('arquivo que o WhatsApp não entregou fica indisponível e é buscado de novo quando alguém abre', async () => {
  const { chat, whatsapp } = criarChat();
  const recebida = mensagem({ tipo: 'documento', texto: '', midia: { mime: 'application/pdf', nome: 'nota.pdf', tamanho: null } });
  await chat.registrar(recebida, { contarNaoLida: true });
  await chat.aguardarDownloads();
  assert.equal((await chat.listarMensagens(CLIENTE))[0].midia.status, 'indisponivel');

  whatsapp.arquivos.set(recebida.id, { dados: Buffer.from('%PDF'), mime: 'application/pdf', nome: 'nota.pdf' });
  const arquivo = await chat.obterArquivo(recebida.id);
  assert.equal(arquivo.dados.toString(), '%PDF');
  assert.equal(arquivo.nome, 'nota.pdf');

  // Sem conexão e sem arquivo guardado, a tela recebe um erro que explica o motivo.
  const outra = mensagem({ tipo: 'audio', texto: '', midia: { mime: 'audio/ogg', nome: null, tamanho: null } });
  whatsapp.conectado = false;
  await chat.registrar(outra, { contarNaoLida: true });
  await chat.aguardarDownloads();
  await assert.rejects(chat.obterArquivo(outra.id), (e) => e.status === 503);
});

test('recuperação só baixa sozinha a mídia recente; a antiga espera alguém abrir', async () => {
  const { chat, whatsapp } = criarChat();
  const agora = Date.now();
  const antiga = mensagem({ tipo: 'imagem', texto: '', enviadaEm: agora - 10 * 24 * 60 * 60 * 1000, midia: { mime: 'image/jpeg', nome: null, tamanho: 4 } });
  const recente = mensagem({ tipo: 'imagem', texto: '', enviadaEm: agora - 60_000, midia: { mime: 'image/jpeg', nome: null, tamanho: 4 } });
  whatsapp.arquivos.set(antiga.id, { dados: Buffer.from('OLD!'), mime: 'image/jpeg', nome: null });
  whatsapp.arquivos.set(recente.id, { dados: Buffer.from('NEW!'), mime: 'image/jpeg', nome: null });
  whatsapp.historico.set(CLIENTE, [antiga, recente]);
  whatsapp.recentes = [{ conversaId: CLIENTE, naoLidas: 0 }];

  assert.equal(await chat.recuperarRecentes(), 1);
  await chat.aguardarDownloads();
  assert.equal(whatsapp.downloads, 1, 'só a recente entra na fila');
  const status = Object.fromEntries((await chat.listarMensagens(CLIENTE)).map((m) => [m.id, m.midia.status]));
  assert.deepEqual(status, { [antiga.id]: 'pendente', [recente.id]: 'disponivel' });

  // Aberta na tela, a antiga é buscada; dois pedidos ao mesmo tempo baixam uma vez só.
  const [a, b] = await Promise.all([chat.obterArquivo(antiga.id), chat.obterArquivo(antiga.id)]);
  assert.equal(a.dados.toString(), 'OLD!');
  assert.equal(b.dados.toString(), 'OLD!');
  assert.equal(whatsapp.downloads, 2);
});

test('arquivo acima do limite não é baixado e a tela explica que está só no celular', async () => {
  const { chat, whatsapp } = criarChat();
  const video = mensagem({ tipo: 'video', texto: '', midia: { mime: 'video/mp4', nome: null, tamanho: 40 * 1024 * 1024 } });
  await chat.registrar(video, { contarNaoLida: true });
  await chat.aguardarDownloads();
  assert.equal(whatsapp.downloads, 0);
  assert.equal((await chat.listarMensagens(CLIENTE))[0].midia.status, 'grande');
  await assert.rejects(chat.obterArquivo(video.id), (e) => e.status === 410 && /celular/.test(e.message));
});

test('modo "só clientes": arquivo de conversa particular não é servido', async () => {
  const { chat } = criarChat(true);
  const particular = mensagem({ conversaId: PESSOAL, tipo: 'imagem', midia: { mime: 'image/jpeg', nome: null, tamanho: 4 } });
  assert.equal(await chat.registrar(particular, { contarNaoLida: true }), 'ignorada');
  await assert.rejects(chat.obterArquivo(particular.id), (e) => e.status === 404);
});

test('envio de arquivo pelo Radar sai com a legenda assinada e guarda a cópia sem baixar de novo', async () => {
  const { chat, whatsapp, eventos } = criarChat();
  await chat.registrar(mensagem(), { contarNaoLida: true });
  const enviada = await chat.enviarMidia(
    CLIENTE, { base64: Buffer.from('%PDF-1.7').toString('base64'), mime: 'application/pdf', nome: 'proposta.pdf' },
    'Segue a proposta', { uid: 'u1', nome: 'Pedro Henrique' },
  );
  assert.deepEqual(whatsapp.enviados.at(-1), {
    conversaId: CLIENTE, texto: '*Pedro Henrique:*\nSegue a proposta', arquivo: 'proposta.pdf', modo: 'documento',
  });
  assert.equal(enviada.enviadoPorNome, 'Pedro Henrique');
  assert.deepEqual(enviada.midia, { status: 'disponivel', mime: 'application/pdf', nome: 'proposta.pdf', tamanho: 8 });
  assert.equal(eventos.at(-1).mensagem.midia.status, 'disponivel');
  assert.equal((await chat.obterArquivo(enviada.id)).dados.toString(), '%PDF-1.7');
  await chat.aguardarDownloads();
  assert.equal(whatsapp.downloads, 0);

  // Sem legenda, a assinatura vai sozinha; WhatsApp desconectado recusa sem enviar.
  await chat.enviarMidia(CLIENTE, { base64: 'iVBORw0KGgo=', mime: 'image/png', nome: 'print.png' }, '', { uid: 'u1', nome: 'Pedro Henrique' });
  assert.equal(whatsapp.enviados.at(-1).texto, '*Pedro Henrique:*');
  assert.equal(whatsapp.enviados.at(-1).modo, 'imagem');
  whatsapp.conectado = false;
  const total = whatsapp.enviados.length;
  await assert.rejects(
    chat.enviarMidia(CLIENTE, { base64: 'iVBORw0KGgo=', mime: 'image/png', nome: 'p.png' }, '', { uid: 'u1', nome: null }),
    (e) => e.status === 503,
  );
  assert.equal(whatsapp.enviados.length, total);
});

test('entregue e lida avançam o status, avisam a tela e aparecem na lista com o autor', async () => {
  const { chat, eventos } = criarChat();
  await chat.registrar(mensagem(), { contarNaoLida: true });
  const enviada = await chat.enviar(CLIENTE, 'Bom dia!', { uid: 'u1', nome: 'Pedro Henrique' });
  // O WhatsApp devolve a mensagem recém-enviada ainda como "enviada" (✓).
  await repositorio.atualizarAck(enviada.id, 1);

  const entregue = await chat.registrarConfirmacao({ mensagemId: enviada.id, ack: 2 });
  assert.equal(entregue.ack, 2);
  assert.equal(eventos.at(-1).mensagem.ack, 2);
  assert.equal(eventos.at(-1).conversa.ultimaMensagemAck, 2);

  await chat.registrarConfirmacao({ mensagemId: enviada.id, ack: 3 });
  const total = eventos.length;
  assert.equal(await chat.registrarConfirmacao({ mensagemId: enviada.id, ack: 2 }), null, 'entregue atrasado não desfaz o lido');
  assert.equal(eventos.length, total, 'sem mudança, a tela não é avisada');

  const [conversa] = await chat.listarConversas();
  assert.equal(conversa.ultimaMensagemAck, 3);
  assert.equal(conversa.ultimaMensagemPorNome, 'Pedro Henrique');
  assert.equal((await chat.listarMensagens(CLIENTE)).at(-1).ack, 3);
});

test('confirmação de mensagem ainda não gravada é tentada de novo; a recuperação traz o status atual', async () => {
  const { chat } = criarChat();
  const saida = mensagem({ deMim: true, nomeContato: null, ack: 1 });
  // A confirmação chega antes da mensagem: grava assim que ela aparece.
  const confirmacao = chat.registrarConfirmacao({ mensagemId: saida.id, ack: 2 }, 50);
  await chat.registrar(saida, { contarNaoLida: false });
  assert.equal((await confirmacao).ack, 2);
  // Lida enquanto o bot estava fora: a recuperação traz a mensagem já com o status novo.
  await chat.registrar({ ...saida, ack: 3 }, { contarNaoLida: false });
  assert.equal((await chat.listarMensagens(CLIENTE)).at(-1).ack, 3);
  await chat.registrar({ ...saida, ack: 1 }, { contarNaoLida: false });
  assert.equal((await chat.listarMensagens(CLIENTE)).at(-1).ack, 3, 'status antigo da recuperação não volta atrás');
  assert.equal(await chat.registrarConfirmacao({ mensagemId: 'nao-existe', ack: 2 }, 0), null);
});

test('mensagem antiga trazida depois não troca o autor nem o status da prévia', async () => {
  const { chat } = criarChat();
  const recente = await chat.enviar(
    (await chat.registrar(mensagem(), { contarNaoLida: false }), CLIENTE), 'mais recente', { uid: 'u1', nome: 'Ana' },
  );
  await repositorio.atualizarAck(recente.id, 3);
  await chat.registrar(mensagem({ deMim: true, nomeContato: null, ack: 1, enviadaEm: 1_000_000_000_000 }), { contarNaoLida: false });
  const [conversa] = await chat.listarConversas();
  assert.equal(conversa.ultimaMensagemPorNome, 'Ana');
  assert.equal(conversa.ultimaMensagemAck, 3);
});

test('arquivos com mais de 90 dias são apagados do disco e a mensagem continua no histórico', async () => {
  const { chat, whatsapp, armazenamento } = criarChat();
  const agora = Date.now();
  const antiga = mensagem({ tipo: 'imagem', texto: 'antiga', enviadaEm: agora - 91 * 86_400_000, midia: { mime: 'image/png', nome: null, tamanho: 3 } });
  const recente = mensagem({ tipo: 'imagem', texto: 'recente', enviadaEm: agora - 10 * 86_400_000, midia: { mime: 'image/png', nome: null, tamanho: 3 } });
  for (const m of [antiga, recente]) {
    whatsapp.arquivos.set(m.id, { dados: Buffer.from('PNG'), mime: 'image/png', nome: null });
    await chat.registrar(m, { contarNaoLida: false });
  }
  await chat.aguardarDownloads();
  const arquivoAntigo = (await repositorio.obterMidia(antiga.id)).arquivo;

  assert.equal(await chat.apagarMidiasVencidas(agora), 1);
  assert.equal(await armazenamento.ler(arquivoAntigo), null, 'arquivo some do disco');
  const mensagens = await chat.listarMensagens(CLIENTE);
  assert.deepEqual(mensagens.map((m) => [m.texto, m.midia.status]), [['antiga', 'expirada'], ['recente', 'disponivel']]);
  await assert.rejects(chat.obterArquivo(antiga.id), (e) => e.status === 410 && /90 dias/.test(e.message));
  assert.equal(await chat.apagarMidiasVencidas(agora), 0, 'não apaga de novo');
});

// ---------------------------------------------------------------- responder, editar, apagar e encaminhar

test('editar e apagar: só o autor pelo Radar, dentro do prazo do WhatsApp', () => {
  const agora = 1_800_000_000_000;
  const base = { deMim: true, tipo: 'texto', enviadaEm: agora - 60_000, enviadoPorUid: 'u1', apagadaEm: null };
  assert.doesNotThrow(() => verificarAcaoDoAutor(base, 'u1', 'editar', agora));
  assert.doesNotThrow(() => verificarAcaoDoAutor(base, 'u1', 'apagar', agora));
  const falha = (m, uid, acao) => {
    try { verificarAcaoDoAutor(m, uid, acao, agora); return null; } catch (e) { return e.status; }
  };
  assert.equal(falha(base, 'u2', 'editar'), 403, 'outra pessoa, mesmo master, não edita');
  assert.equal(falha(base, 'u2', 'apagar'), 403);
  assert.equal(falha({ ...base, enviadoPorUid: null }, 'u1', 'apagar'), 403, 'enviada pelo celular não tem autor no Radar');
  assert.equal(falha({ ...base, deMim: false }, 'u1', 'editar'), 403, 'mensagem do contato');
  assert.equal(falha({ ...base, enviadaEm: agora - 16 * 60_000 }, 'u1', 'editar'), 400, 'edição só até 15 minutos');
  assert.doesNotThrow(() => verificarAcaoDoAutor({ ...base, enviadaEm: agora - 16 * 60_000 }, 'u1', 'apagar', agora));
  assert.equal(falha({ ...base, enviadaEm: agora - 61 * 3_600_000 }, 'u1', 'apagar'), 400, 'apagar para todos até ~60 horas');
  assert.equal(falha({ ...base, tipo: 'audio' }, 'u1', 'editar'), 400, 'áudio não tem texto para editar');
  assert.equal(falha({ ...base, apagadaEm: agora }, 'u1', 'apagar'), 400);

  assert.deepEqual(validarDestinosEncaminhar(['a@c.us', ' a@c.us ', 'b@lid']), ['a@c.us', 'b@lid']);
  assert.throws(() => validarDestinosEncaminhar([]), (e) => e.status === 400);
  assert.throws(() => validarDestinosEncaminhar('a@c.us'), (e) => e.status === 400);
  assert.throws(() => validarDestinosEncaminhar(['1', '2', '3', '4', '5', '6']), (e) => e.status === 400);
});

test('citação do WhatsApp Web: texto ou legenda, sem a miniatura, e quem foi citado', () => {
  const contato = ['558681020204@c.us', '11240013303831@lid'];
  assert.equal(citacaoDaMensagem({}, contato), null);
  assert.deepEqual(
    citacaoDaMensagem({ quotedMsg: { type: 'chat', body: 'Qual o valor?' }, quotedStanzaID: 'ABC', quotedParticipant: { _serialized: '558681020204@c.us' } }, contato),
    { id: null, idCurto: 'ABC', tipo: 'texto', texto: 'Qual o valor?', deMim: false },
  );
  assert.deepEqual(
    citacaoDaMensagem({ quotedMsg: { type: 'image', body: '/9j/4AAQSkZJRg', caption: 'print' }, quotedStanzaID: 'XYZ', quotedParticipant: '5586999990000@c.us' }, contato),
    { id: null, idCurto: 'XYZ', tipo: 'imagem', texto: 'print', deMim: true },
    'a miniatura em base64 não vira texto; quem não é o contato é o próprio número',
  );
  assert.equal(citacaoDaMensagem({ quotedMsg: { type: 'chat', body: 'x' } }, contato).deMim, null);
});

test('responder citando: a resposta guarda a citada; a citação do contato é ligada à mensagem gravada', async () => {
  const { chat, whatsapp } = criarChat();
  const pergunta = mensagem({ texto: 'Como emito a nota?' });
  await chat.registrar(pergunta, { contarNaoLida: true });

  const resposta = await chat.enviar(CLIENTE, 'Pelo menu Fiscal.', { uid: 'u1', nome: 'Pedro Henrique' }, pergunta.id);
  assert.equal(whatsapp.enviados.at(-1).citadaId, pergunta.id);
  assert.deepEqual(resposta.citada, { id: pergunta.id, tipo: 'texto', texto: 'Como emito a nota?', deMim: false });

  // Ids reais terminam com "_<final>", e o WhatsApp só informa esse final na citação.
  const citadaReal = mensagem({ id: 'true_558681020204@c.us_3EB0AAA', deMim: true, nomeContato: null, texto: 'oi' });
  await chat.registrar(citadaReal, { contarNaoLida: false });
  const replica = mensagem({ texto: 'certo', citacao: { id: null, idCurto: '3EB0AAA', tipo: 'texto', texto: 'oi', deMim: null } });
  await chat.registrar(replica, { contarNaoLida: false });
  const gravada = (await chat.listarMensagens(CLIENTE)).find((m) => m.id === replica.id);
  assert.deepEqual(gravada.citada, { id: citadaReal.id, tipo: 'texto', texto: 'oi', deMim: true }, 'quem foi citado vem da mensagem gravada');

  // Citada que não está gravada: mostra o que o WhatsApp informou, sem id.
  const semCitada = mensagem({ texto: 'e isso?', citacao: { id: null, idCurto: 'NAOEXISTE', tipo: 'imagem', texto: 'foto antiga', deMim: false } });
  await chat.registrar(semCitada, { contarNaoLida: false });
  assert.deepEqual((await chat.listarMensagens(CLIENTE)).find((m) => m.id === semCitada.id).citada,
    { id: null, tipo: 'imagem', texto: 'foto antiga', deMim: false });

  // Citada de outra conversa é recusada antes de chegar ao WhatsApp.
  await chat.registrar(mensagem({ conversaId: PESSOAL, id: 'pessoal-1' }), { contarNaoLida: false });
  const total = whatsapp.enviados.length;
  await assert.rejects(chat.enviar(CLIENTE, 'oi', { uid: 'u1', nome: null }, 'pessoal-1'), (e) => e.status === 400);
  assert.equal(whatsapp.enviados.length, total);
});

test('editar: só quem enviou, sai assinado, atualiza bolha e prévia; edição do contato também aparece', async () => {
  const { chat, whatsapp, eventos } = criarChat();
  await chat.registrar(mensagem(), { contarNaoLida: false });
  const enviada = await chat.enviar(CLIENTE, 'Reunião às 14h', { uid: 'u1', nome: 'Pedro Henrique' });

  await assert.rejects(chat.editar(enviada.id, 'Reunião às 15h', { uid: 'u2', nome: 'Ana' }), (e) => e.status === 403);
  assert.equal(whatsapp.editados.length, 0);

  const editada = await chat.editar(enviada.id, 'Reunião às 15h', { uid: 'u1', nome: 'Pedro Henrique' });
  assert.deepEqual(whatsapp.editados, [{ id: enviada.id, texto: '*Pedro Henrique:*\nReunião às 15h' }]);
  assert.equal(editada.texto, '*Pedro Henrique:*\nReunião às 15h');
  assert.ok(editada.editadaEm);
  assert.equal(eventos.at(-1).mensagem.texto, editada.texto);
  assert.equal(eventos.at(-1).conversa.ultimaMensagemPrevia, '*Pedro Henrique:* Reunião às 15h');

  // O evento do WhatsApp com o mesmo texto não avisa a tela de novo.
  const total = eventos.length;
  assert.equal(await chat.registrarEdicao({ mensagemId: enviada.id, texto: editada.texto, editadaEm: Date.now() }), null);
  assert.equal(eventos.length, total);

  // Recusa do WhatsApp (prazo no aparelho) não muda nada no Radar.
  whatsapp.recusar = true;
  await assert.rejects(chat.editar(enviada.id, 'outra', { uid: 'u1', nome: 'Pedro Henrique' }));
  assert.equal((await chat.listarMensagens(CLIENTE)).at(-1).texto, editada.texto);
  whatsapp.recusar = false;

  // O contato editou a mensagem dele.
  const doContato = mensagem({ texto: 'meu email é a@x.com', enviadaEm: Date.now() + 1000 });
  await chat.registrar(doContato, { contarNaoLida: false });
  const corrigida = await chat.registrarEdicao({ mensagemId: doContato.id, texto: 'meu email é b@x.com', editadaEm: Date.now() });
  assert.equal(corrigida.texto, 'meu email é b@x.com');
  assert.equal((await chat.listarConversas())[0].ultimaMensagemPrevia, 'meu email é b@x.com');

  // Editada enquanto o bot estava fora: a recuperação traz o texto novo.
  await chat.registrar({ ...doContato, texto: 'meu email é c@x.com', editadaEm: Date.now() + 5000 }, { contarNaoLida: false });
  assert.equal((await chat.listarMensagens(CLIENTE)).at(-1).texto, 'meu email é c@x.com');
});

test('apagar para todos: só o autor; o texto continua para a equipe com a marca e a prévia avisa', async () => {
  const { chat, whatsapp, eventos } = criarChat();
  await chat.registrar(mensagem(), { contarNaoLida: false });
  const enviada = await chat.enviar(CLIENTE, 'Senha provisória 1234', { uid: 'u1', nome: 'Pedro Henrique' });

  await assert.rejects(chat.apagar(enviada.id, { uid: 'u2', nome: null }), (e) => e.status === 403);
  whatsapp.recusar = true;
  await assert.rejects(chat.apagar(enviada.id, { uid: 'u1', nome: null }));
  assert.equal((await chat.listarMensagens(CLIENTE)).at(-1).apagadaEm, null, 'recusa do WhatsApp não marca como apagada');
  whatsapp.recusar = false;

  const apagada = await chat.apagar(enviada.id, { uid: 'u1', nome: null });
  assert.deepEqual(whatsapp.apagados, [enviada.id]);
  assert.ok(apagada.apagadaEm);
  assert.equal(apagada.texto, '*Pedro Henrique:*\nSenha provisória 1234');
  assert.equal(eventos.at(-1).conversa.ultimaMensagemPrevia, '🚫 Mensagem apagada');
  await assert.rejects(chat.apagar(enviada.id, { uid: 'u1', nome: null }), (e) => e.status === 400);
  await assert.rejects(chat.encaminhar(enviada.id, [CLIENTE], { uid: 'u1', nome: null }), (e) => e.status === 400);

  // O contato apagou a dele: o evento marca uma vez só e o texto fica.
  const doContato = mensagem({ texto: 'mandei errado', enviadaEm: Date.now() + 1000 });
  await chat.registrar(doContato, { contarNaoLida: false });
  assert.ok((await chat.registrarApagada(doContato.id)).apagadaEm);
  assert.equal(await chat.registrarApagada(doContato.id), null);
  assert.equal((await chat.listarMensagens(CLIENTE)).at(-1).texto, 'mandei errado');

  // Apagada enquanto o bot estava fora: a recuperação marca, mas nunca cria mensagem.
  const outra = mensagem({ texto: 'oi', enviadaEm: Date.now() + 2000 });
  await chat.registrar(outra, { contarNaoLida: false });
  assert.equal(await chat.registrar({ ...outra, tipo: 'outro', texto: '', apagada: true }, { contarNaoLida: false, avisar: false }), 'existente');
  assert.ok((await chat.listarMensagens(CLIENTE)).at(-1).apagadaEm);
  assert.equal(await chat.registrar(mensagem({ apagada: true, tipo: 'outro', texto: '' }), { contarNaoLida: false }), 'ignorada');
  assert.equal((await chat.listarMensagens(CLIENTE)).length, 4);
});

test('encaminhar: vai para cada conversa escolhida, registra quem encaminhou e informa as falhas', async () => {
  const { chat, whatsapp } = criarChat();
  const original = mensagem({ texto: 'Segue o boleto' });
  await chat.registrar(original, { contarNaoLida: false });
  await chat.registrar(mensagem({ conversaId: PESSOAL }), { contarNaoLida: false });

  await assert.rejects(chat.encaminhar(original.id, ['nao-existe@c.us'], { uid: 'u1', nome: 'Ana' }), (e) => e.status === 404);
  assert.equal(whatsapp.encaminhados.length, 0, 'destino inválido não encaminha para nenhum');

  whatsapp.falhaEncaminhar.add(CLIENTE);
  const resultado = await chat.encaminhar(original.id, [PESSOAL, CLIENTE], { uid: 'u1', nome: 'Ana' });
  assert.deepEqual(resultado.encaminhadas, [PESSOAL]);
  assert.deepEqual(resultado.falhas.map((f) => f.conversaId), [CLIENTE]);

  // A mensagem encaminhada chega pelo evento do WhatsApp e ganha o autor de quem encaminhou.
  const chegada = mensagem({ conversaId: PESSOAL, deMim: true, nomeContato: null, texto: 'Segue o boleto', encaminhada: true, enviadaEm: Date.now() });
  await chat.registrarEmTempoReal(chegada);
  const gravada = (await chat.listarMensagens(PESSOAL)).at(-1);
  assert.equal(gravada.encaminhada, true);
  assert.equal(gravada.enviadoPorNome, 'Ana');
  assert.equal(gravada.enviadoPorUid, 'u1');

  // Encaminhada pelo celular (sem pedido do Radar) fica sem autor.
  const peloCelular = mensagem({ conversaId: PESSOAL, deMim: true, nomeContato: null, encaminhada: true, enviadaEm: Date.now() + 1 });
  await chat.registrarEmTempoReal(peloCelular);
  assert.equal((await chat.listarMensagens(PESSOAL)).at(-1).enviadoPorNome, null);
});

// ---------------------------------------------------------------- reações e nova conversa

test('reação: um emoji só (com tom de pele) ou vazio para tirar; texto é recusado', () => {
  assert.equal(validarEmojiReacao('👍'), '👍');
  assert.equal(validarEmojiReacao('👍🏽'), '👍🏽');
  assert.equal(validarEmojiReacao('❤️'), '❤️');
  assert.equal(validarEmojiReacao(''), '');
  for (const invalido of ['ok', '👍👍', 'a👍', undefined, 3]) {
    assert.throws(() => validarEmojiReacao(invalido), (e) => e.status === 400, String(invalido));
  }
  // Evento do WhatsApp: horário em segundos ou milissegundos; do número vira "eu".
  assert.deepEqual(
    converterReacao({ msgId: { _serialized: 'm1' }, id: { fromMe: true }, senderId: 'x@c.us', reaction: '🙏', timestamp: 1_700_000_000 }),
    { mensagemId: 'm1', autor: 'eu', emoji: '🙏', reagidaEm: 1_700_000_000_000 },
  );
  assert.deepEqual(
    converterReacao({ msgId: { _serialized: 'm1' }, id: { fromMe: false }, senderId: '558681020204@c.us', reaction: '', timestamp: 1_700_000_000_500 }),
    { mensagemId: 'm1', autor: '558681020204@c.us', emoji: '', reagidaEm: 1_700_000_000_500 },
  );
  assert.equal(converterReacao({ reaction: '👍' }), null);
});

test('reagir: guarda quem reagiu, qualquer um troca ou tira, e eventos atrasados não voltam a reação', async () => {
  const { chat, whatsapp, eventos } = criarChat();
  const pergunta = mensagem({ texto: 'Recebeu o boleto?' });
  await chat.registrar(pergunta, { contarNaoLida: false });

  const reagida = await chat.reagir(pergunta.id, '👍', { uid: 'u1', nome: 'Ana' });
  assert.deepEqual(whatsapp.reacoes, [{ id: pergunta.id, emoji: '👍' }]);
  assert.deepEqual(reagida.reacoes.map((r) => [r.emoji, r.deMim, r.porNome]), [['👍', true, 'Ana']]);
  assert.deepEqual(eventos.at(-1).mensagem.reacoes.map((r) => r.emoji), ['👍']);

  // O evento do próprio WhatsApp chega depois, sem autor: não muda nada nem avisa de novo.
  const total = eventos.length;
  assert.equal(await chat.registrarReacao({ mensagemId: pergunta.id, autor: 'eu', emoji: '👍', reagidaEm: Date.now() }), null);
  assert.equal(eventos.length, total);

  // Outra pessoa da equipe troca a reação do número (uma só por mensagem).
  await chat.reagir(pergunta.id, '❤️', { uid: 'u2', nome: 'Bruno' });
  // O contato também reage.
  await chat.registrarReacao({ mensagemId: pergunta.id, autor: '558681020204@c.us', emoji: '😂', reagidaEm: Date.now() + 1 });
  let [gravada] = await chat.listarMensagens(CLIENTE);
  assert.deepEqual(gravada.reacoes.map((r) => [r.emoji, r.deMim, r.porNome]), [['❤️', true, 'Bruno'], ['😂', false, null]]);

  // Evento atrasado (anterior à troca) não traz o 👍 de volta.
  await chat.registrarReacao({ mensagemId: pergunta.id, autor: 'eu', emoji: '👍', reagidaEm: 1_000 });
  // Trocada pelo celular: perde o autor do Radar.
  await chat.registrarReacao({ mensagemId: pergunta.id, autor: 'eu', emoji: '🙏', reagidaEm: Date.now() + 10 });
  [gravada] = await chat.listarMensagens(CLIENTE);
  assert.deepEqual(gravada.reacoes.find((r) => r.deMim), { emoji: '🙏', deMim: true, porNome: null, reagidaEm: gravada.reacoes.find((r) => r.deMim).reagidaEm });

  // Tirar a reação.
  await new Promise((r) => setTimeout(r, 15));
  const sem = await chat.reagir(pergunta.id, '', { uid: 'u1', nome: 'Ana' });
  assert.deepEqual(sem.reacoes.map((r) => r.emoji), ['😂']);

  // Reação a mensagem não gravada é ignorada; mensagem apagada não recebe reação.
  assert.equal(await chat.registrarReacao({ mensagemId: 'nao-existe', autor: 'eu', emoji: '👍', reagidaEm: Date.now() }), null);
  await chat.registrarApagada(pergunta.id);
  await assert.rejects(chat.reagir(pergunta.id, '👍', { uid: 'u1', nome: 'Ana' }), (e) => e.status === 400);
  await assert.rejects(chat.reagir(pergunta.id, 'legal', { uid: 'u1', nome: 'Ana' }), (e) => e.status === 400);
});

test('nova conversa: confere o número no WhatsApp, cria uma vez só e permite enviar', async () => {
  assert.equal(normalizarTelefoneNovaConversa('(86) 98102-0204'), '5586981020204');
  assert.equal(normalizarTelefoneNovaConversa('+55 86 8102-0204'), '558681020204');
  assert.equal(normalizarTelefoneNovaConversa('1 415 555 2671'), '14155552671');
  for (const invalido of ['123', '', '55 86 123', null]) {
    assert.throws(() => normalizarTelefoneNovaConversa(invalido), (e) => e.status === 400, String(invalido));
  }

  const { chat, whatsapp, eventos } = criarChat();
  await assert.rejects(chat.iniciarConversa('86 99999-0000', null), (e) => e.status === 404, 'número sem WhatsApp');

  const NOVO = '5586977776666@c.us';
  whatsapp.numeros.set('5586977776666', NOVO);
  const conversa = await chat.iniciarConversa('(86) 97777-6666', 'Carla');
  assert.equal(conversa.id, NOVO);
  assert.equal(conversa.nomeContato, 'Carla');
  assert.equal(eventos.at(-1).tipo, 'conversa');
  assert.equal((await chat.iniciarConversa('86977776666', null)).id, NOVO, 'a segunda vez devolve a mesma');
  assert.equal((await chat.listarConversas()).filter((c) => c.id === NOVO).length, 1);

  await chat.enviar(NOVO, 'Olá, Carla!', { uid: 'u1', nome: 'Ana' });
  assert.equal(whatsapp.enviados.at(-1).conversaId, NOVO);

  whatsapp.conectado = false;
  await assert.rejects(chat.iniciarConversa('86977776666', null), (e) => e.status === 503);

  // Modo "só clientes": número fora do cadastro é recusado antes de consultar o WhatsApp.
  const restrito = criarChat(true);
  restrito.whatsapp.numeros.set('5586977776666', NOVO);
  await assert.rejects(restrito.chat.iniciarConversa('86977776666', null), (e) => e.status === 403);
  restrito.whatsapp.numeros.set('5586981020204', CLIENTE);
  assert.equal((await restrito.chat.iniciarConversa('86 98102-0204', null)).vinculos[0].nomeEmpresa, 'Gama');
});

// ---------------------------------------------------------------- fotos de perfil

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)]);

test('foto de perfil: só JPEG, PNG ou WebP de até 2 MB', () => {
  assert.equal(tipoImagemFotoPerfil(JPEG), 'image/jpeg');
  assert.equal(tipoImagemFotoPerfil(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(10)])), 'image/png');
  assert.equal(tipoImagemFotoPerfil(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(4)])), 'image/webp');
  assert.equal(tipoImagemFotoPerfil(Buffer.from('<html>nao e imagem</html>')), null);
  assert.equal(tipoImagemFotoPerfil(Buffer.concat([JPEG, Buffer.alloc(2 * 1024 * 1024)])), null);
});

test('foto de perfil: consulta uma vez, guarda por 24 h e serve a guardada quando desconecta', async () => {
  const { chat, whatsapp } = criarChat();
  await chat.registrar(mensagem(), { contarNaoLida: false });
  whatsapp.fotos.set(CLIENTE, JPEG);

  // Pedidos ao mesmo tempo (lista e cabeçalho) viram uma consulta só.
  const [a, b] = await Promise.all([chat.obterFotoPerfil(CLIENTE), chat.obterFotoPerfil(CLIENTE)]);
  assert.equal(whatsapp.consultasFoto, 1);
  assert.deepEqual([a.foto.mime, a.conferida, b.foto.dados.equals(JPEG)], ['image/jpeg', true, true]);

  // Dentro das 24 h, nem pergunta ao WhatsApp.
  assert.ok((await chat.obterFotoPerfil(CLIENTE)).foto);
  assert.equal(whatsapp.consultasFoto, 1);

  // Vencida e desconectado: serve a guardada, sem marcar como conferida (a tela não guarda em cache).
  const depois = Date.now() + VALIDADE_FOTO_PERFIL_MS + 1000;
  whatsapp.conectado = false;
  const offline = await chat.obterFotoPerfil(CLIENTE, depois);
  assert.deepEqual([!!offline.foto, offline.conferida, whatsapp.consultasFoto], [true, false, 1]);

  // Vencida e com falha na consulta: idem, e tenta de novo depois.
  whatsapp.conectado = true;
  whatsapp.falhaFoto = true;
  const falhou = await chat.obterFotoPerfil(CLIENTE, depois);
  assert.deepEqual([!!falhou.foto, falhou.conferida, whatsapp.consultasFoto], [true, false, 2]);

  // O contato tirou a foto: passa a "sem foto" por 24 h.
  whatsapp.falhaFoto = false;
  whatsapp.fotos.delete(CLIENTE);
  assert.deepEqual(await chat.obterFotoPerfil(CLIENTE, depois), { foto: null, conferida: true });
  assert.deepEqual(await chat.obterFotoPerfil(CLIENTE), { foto: null, conferida: true });
  assert.equal(whatsapp.consultasFoto, 3);

  // Conteúdo que não é imagem não é servido.
  whatsapp.fotos.set(CLIENTE, Buffer.from('<html></html>'));
  assert.equal((await chat.obterFotoPerfil(CLIENTE, depois + VALIDADE_FOTO_PERFIL_MS)).foto, null);
});

test('foto de perfil: conversa inexistente ou fora do modo "só clientes" não é consultada', async () => {
  const { chat, whatsapp } = criarChat(true);
  await assert.rejects(chat.obterFotoPerfil(PESSOAL), (e) => e.status === 404);
  await assert.rejects(chat.obterFotoPerfil('nao-existe@c.us'), (e) => e.status === 404);
  assert.equal(whatsapp.consultasFoto, 0);
});

// ---------------------------------------------------------------- excluir conversa

test('excluir conversa: some do Radar com mensagens e arquivos; a recuperação não traz de volta e mensagem nova reaparece', async () => {
  const { chat, whatsapp, eventos, armazenamento } = criarChat();
  const antiga = mensagem({ tipo: 'imagem', texto: 'print', midia: { mime: 'image/jpeg', nome: null, tamanho: 4 } });
  whatsapp.arquivos.set(antiga.id, { dados: Buffer.from('JPEG'), mime: 'image/jpeg', nome: null });
  await chat.registrar(antiga, { contarNaoLida: true });
  await chat.aguardarDownloads();
  const { rows: [{ midia_arquivo: arquivo }] } = await pg.pool.query('select midia_arquivo from whatsapp_mensagens where id = $1', [antiga.id]);
  assert.ok(await armazenamento.ler(arquivo));
  await chat.reagir(antiga.id, '👍', { uid: 'u1', nome: 'Ana' });

  await chat.excluirConversa(CLIENTE);
  assert.deepEqual(eventos.at(-1), { tipo: 'conversa-excluida', conversaId: CLIENTE });
  assert.equal((await chat.listarConversas()).length, 0);
  await assert.rejects(chat.listarMensagens(CLIENTE), (e) => e.status === 404);
  assert.equal(await armazenamento.ler(arquivo), null, 'o arquivo sai do disco');
  const { rows: restantes } = await pg.pool.query('select (select count(*) from whatsapp_mensagens)::int m, (select count(*) from whatsapp_reacoes)::int r');
  assert.deepEqual(restantes[0], { m: 0, r: 0 });
  await assert.rejects(chat.excluirConversa(CLIENTE), (e) => e.status === 404, 'excluir de novo');

  // A recuperação após queda traz mensagens de antes da exclusão: ficam de fora.
  assert.equal(await chat.registrar(antiga, { contarNaoLida: false, avisar: false }), 'ignorada');
  assert.equal(await chat.registrar(mensagem(), { contarNaoLida: false, avisar: false }), 'ignorada');
  assert.equal((await chat.listarConversas()).length, 0);

  // O contato escreve de novo: a conversa volta só com a mensagem nova.
  const nova = mensagem({ texto: 'Oi, voltei', enviadaEm: Date.now() + 1000 });
  assert.equal(await chat.registrar(nova, { contarNaoLida: true }), 'nova');
  const [conversa] = await chat.listarConversas();
  assert.deepEqual([conversa.id, conversa.naoLidas, conversa.ultimaMensagemPrevia], [CLIENTE, 1, 'Oi, voltei']);
  assert.deepEqual((await chat.listarMensagens(CLIENTE)).map((m) => m.id), [nova.id]);

  // "Nova conversa" com o número de uma excluída também a traz de volta, vazia.
  await chat.excluirConversa(CLIENTE);
  whatsapp.numeros.set('558681020204', CLIENTE);
  assert.equal((await chat.iniciarConversa('+55 86 8102-0204', null)).id, CLIENTE);
  assert.deepEqual(await chat.listarMensagens(CLIENTE), []);
});

test('excluir conversa: no modo "só clientes", conversa particular não é encontrada', async () => {
  const { chat } = criarChat(true);
  await assert.rejects(chat.excluirConversa(PESSOAL), (e) => e.status === 404);
});

// ---------------------------------------------------------------- plantão

test('plantão: só mensagem nova do contato, em tempo real, avisa quem está de plantão', async () => {
  const { chat, eventos } = criarChat();
  const avisos = [];
  chat.aoNotificar((n) => avisos.push(n));
  const esperar = () => new Promise((r) => setTimeout(r, 30));

  // Sem ninguém de plantão, ninguém é avisado.
  await chat.registrarEmTempoReal(mensagem());
  await esperar();
  assert.equal(avisos.length, 0);

  assert.deepEqual(await chat.definirPlantonista('u1', true, { uid: 'u9', nome: 'Ana' }), ['u1']);
  assert.deepEqual(await chat.definirPlantonista('u2', true, { uid: 'u9', nome: 'Ana' }), ['u1', 'u2']);
  assert.deepEqual(await chat.definirPlantonista('u2', true, { uid: 'u9', nome: 'Ana' }), ['u1', 'u2'], 'repetir não duplica');
  assert.deepEqual(eventos.at(-1), { tipo: 'plantao', plantonistas: ['u1', 'u2'] });

  const recebida = mensagem({ texto: 'Preciso de ajuda' });
  await chat.registrarEmTempoReal(recebida);
  await esperar();
  assert.equal(avisos.length, 1);
  assert.deepEqual(avisos[0].uids, ['u1', 'u2']);
  assert.equal(avisos[0].mensagem.texto, 'Preciso de ajuda');
  assert.equal(avisos[0].conversa.vinculos[0].nomeEmpresa, 'Gama');

  // Reenvio, mensagem do próprio número e recuperação após queda não avisam.
  await chat.registrarEmTempoReal(recebida);
  await chat.registrarEmTempoReal(mensagem({ deMim: true, texto: 'resposta pelo celular' }));
  await chat.registrar(mensagem(), { contarNaoLida: false, avisar: false });
  await esperar();
  assert.equal(avisos.length, 1);

  await chat.definirPlantonista('u1', false, { uid: 'u9', nome: 'Ana' });
  assert.deepEqual(await chat.listarPlantonistas(), ['u2']);
});

test('plantão: a rota só aceita master ou treinador e exige ativo verdadeiro ou falso', async () => {
  const { chat } = criarChat();
  const perfis = { m1: 'master', t1: 'treinador', c1: 'cs' };
  const controller = new ChatWhatsAppController(chat, async () => 'Ana', async (uid) => perfis[uid] ?? null);
  const chamar = async (uid, corpo) => {
    const res = { codigo: 200, corpo: null, status(c) { this.codigo = c; return this; }, json(b) { this.corpo = b; return this; }, locals: { usuarioRadar: { uid: 'm1', role: 'master' } } };
    await controller.definirPlantao({ params: { uid }, body: corpo }, res);
    return res;
  };
  assert.deepEqual((await chamar('t1', { ativo: true })).corpo, { success: true, plantonistas: ['t1'] });
  assert.equal((await chamar('c1', { ativo: true })).codigo, 400, 'perfil sem acesso ao chat');
  assert.equal((await chamar('inexistente', { ativo: true })).codigo, 400);
  assert.equal((await chamar('t1', { ativo: 'sim' })).codigo, 400);
  // Tirar do plantão vale mesmo para quem mudou de perfil ou saiu.
  assert.deepEqual((await chamar('t1', { ativo: false })).corpo, { success: true, plantonistas: [] });
});

test('renomear contato: nome da equipe não é trocado pelo do WhatsApp; vazio volta ao original', async () => {
  const { chat, eventos } = criarChat();
  await chat.registrar(mensagem({ conversaId: PESSOAL, telefone: '558699998888', nomeContato: 'Zé' }), { contarNaoLida: true });
  const renomeada = await chat.renomearConversa(PESSOAL, '  Maria   (Systemsat) ');
  assert.equal(renomeada.nomePersonalizado, 'Maria (Systemsat)');
  assert.equal(renomeada.nomeContato, 'Zé');
  assert.equal(eventos.at(-1).tipo, 'conversa', 'as outras telas recebem o nome novo');
  // Mensagem nova atualiza o nome do WhatsApp, mas não o dado pela equipe.
  await chat.registrar(mensagem({ conversaId: PESSOAL, telefone: '558699998888', nomeContato: 'Zé Novo' }), { contarNaoLida: true });
  const [conversa] = (await chat.listarConversas()).filter((c) => c.id === PESSOAL);
  assert.equal(conversa.nomePersonalizado, 'Maria (Systemsat)');
  assert.equal((await chat.renomearConversa(PESSOAL, '')).nomePersonalizado, null);
  await assert.rejects(chat.renomearConversa(PESSOAL, 'x'.repeat(61)), { status: 400 });
  await assert.rejects(chat.renomearConversa(PESSOAL, 42), { status: 400 });
  await assert.rejects(chat.renomearConversa('5500000000000@c.us', 'Ana'), { status: 404 });
});

test('renomear contato: no modo "só clientes", conversa particular não é encontrada', async () => {
  // A conversa existe (gravada antes de ligar o modo), mas não é de cliente.
  await criarChat().chat.registrar(mensagem({ conversaId: PESSOAL }), { contarNaoLida: true });
  const { chat } = criarChat(true);
  await assert.rejects(chat.renomearConversa(PESSOAL, 'Ana'), { status: 404 });
});

test('usuário do Radar com o telefone no cadastro é reconhecido na conversa; inativo ou sem telefone, não', async () => {
  const indice = new IndiceTelefonesClientes([], [
    { id: 'u1', nome: 'Maria Souza', telefone: '(86) 9 9999-8888' },
    { id: 'u2', nome: 'Inativo', telefone: '86 97777-6666', inativo: true },
    { id: 'u3', nome: 'Sem telefone' },
    { id: 'u4', email: 'so-email@exemplo.com', telefone: '86955554444' },
  ]);
  assert.deepEqual(indice.usuario('558699998888'), { uid: 'u1', nome: 'Maria Souza' }, 'sem o nono dígito também');
  assert.equal(indice.usuario('5586977776666'), null);
  assert.equal(indice.usuario('5586955554444').nome, 'so-email@exemplo.com');
  assert.equal(indice.usuario(null), null);

  const chat = new ChatWhatsApp(repositorio, whatsappFalso(), { obter: async () => indice }, new ArmazenamentoMidiaDisco(pastaMidia), { intervaloFotosMs: 0 });
  const eventos = [];
  chat.aoMudar((e) => eventos.push(e));
  await chat.registrar(mensagem({ conversaId: PESSOAL }), { contarNaoLida: true });
  assert.deepEqual(eventos.at(-1).conversa.usuarioRadar, { uid: 'u1', nome: 'Maria Souza' });
  assert.deepEqual(eventos.at(-1).conversa.vinculos, []);
});

// ---------------------------------------------------------------- IA: transcrição e resumo

function iaFalsa(resposta = '{"resumo": "Cliente pediu ajuda com relatório.", "tipo": "duvida", "assuntos": ["relatorio", "Inventado"]}') {
  const ia = {
    transcricoes: 0,
    prompts: [],
    async transcreverAudio({ dados, mime }) {
      ia.transcricoes += 1;
      ia.ultimoMime = mime;
      await new Promise((r) => setTimeout(r, 5));
      return `fala do áudio (${dados.length} bytes)`;
    },
    async gerarTexto(prompt) {
      ia.prompts.push(prompt);
      return resposta;
    },
  };
  return ia;
}

function criarChatComIa(ia, somenteClientes = false) {
  const whatsapp = whatsappFalso();
  const chat = new ChatWhatsApp(repositorio, whatsapp, indiceFixo, new ArmazenamentoMidiaDisco(pastaMidia), { somenteClientes, intervaloFotosMs: 0 }, ia);
  const eventos = [];
  chat.aoMudar((e) => eventos.push(e));
  return { chat, whatsapp, eventos };
}

async function registrarAudio(chat, whatsapp, extras = {}) {
  const audio = mensagem({ tipo: 'audio', texto: '', midia: { mime: 'audio/ogg; codecs=opus', nome: null, tamanho: 5 }, ...extras });
  whatsapp.arquivos.set(audio.id, { dados: Buffer.from('OPUS!'), mime: 'audio/ogg; codecs=opus', nome: null });
  await chat.registrar(audio, { contarNaoLida: true });
  await chat.aguardarDownloads();
  return audio;
}

test('transcrição: uma chamada só para cliques simultâneos, guarda o texto e avisa as telas', async () => {
  const ia = iaFalsa();
  const { chat, whatsapp, eventos } = criarChatComIa(ia);
  const audio = await registrarAudio(chat, whatsapp);
  const [a, b] = await Promise.all([chat.transcreverAudio(audio.id), chat.transcreverAudio(audio.id)]);
  assert.equal(a.transcricao, 'fala do áudio (5 bytes)');
  assert.equal(b.transcricao, a.transcricao);
  assert.equal(ia.transcricoes, 1);
  assert.equal(eventos.at(-1).mensagem.transcricao, a.transcricao, 'a tela recebe a transcrição');
  // Depois de guardada, não chama a IA de novo.
  await chat.transcreverAudio(audio.id);
  assert.equal(ia.transcricoes, 1);
  assert.equal((await chat.listarMensagens(CLIENTE)).at(-1).transcricao, a.transcricao);
});

test('transcrição: só áudio, com IA configurada e conversa acessível', async () => {
  const ia = iaFalsa();
  const { chat, whatsapp } = criarChatComIa(ia);
  await chat.registrar(mensagem({ texto: 'oi' }), { contarNaoLida: true });
  const [texto] = await chat.listarMensagens(CLIENTE);
  await assert.rejects(chat.transcreverAudio(texto.id), { status: 400 });
  await assert.rejects(chat.transcreverAudio('nao-existe'), { status: 404 });
  const audio = await registrarAudio(chat, whatsapp);
  const semIa = criarChatComIa(null).chat;
  await assert.rejects(semIa.transcreverAudio(audio.id), { status: 503 });

  const particular = await registrarAudio(chat, whatsapp, { conversaId: PESSOAL });
  const soClientes = criarChatComIa(ia, true).chat;
  await assert.rejects(soClientes.transcreverAudio(particular.id), { status: 404 });
});

test('resumo: conversa no formato do Desk, áudios transcritos antes e tabulação só das listas', async () => {
  const ia = iaFalsa();
  const { chat, whatsapp } = criarChatComIa(ia);
  await chat.registrar(mensagem({ texto: 'Bom dia, como tiro o relatório?' }), { contarNaoLida: true });
  const audio = await registrarAudio(chat, whatsapp);
  await chat.enviar(CLIENTE, 'Vou te mostrar', { uid: 'u1', nome: 'Ana' });
  await chat.registrar(mensagem({ conversaId: PESSOAL, texto: 'de outra conversa' }), { contarNaoLida: true });
  const ids = (await chat.listarMensagens(CLIENTE)).map((m) => m.id);
  const [outra] = await chat.listarMensagens(PESSOAL);

  const opcoes = { tipos: ['Dúvida', 'Informativa', 42], assuntos: { 'Dúvida': ['Relatório', 'Cadastrar veículo'], Fantasma: ['x'] } };
  const resumo = await chat.resumirAtendimento(CLIENTE, [...ids, outra.id], opcoes);
  assert.equal(resumo.resumo, 'Cliente pediu ajuda com relatório.');
  assert.equal(resumo.tipo, 'Dúvida', 'devolvido como está na lista, mesmo sem acento na resposta');
  assert.deepEqual(resumo.assuntos, ['Relatório'], 'assunto fora da lista é descartado');
  assert.equal(resumo.mensagens, 3, 'mensagem de outra conversa fica de fora');
  assert.equal(resumo.audiosSemTranscricao, 0);
  assert.equal(ia.transcricoes, 1, 'o áudio foi transcrito para entrar no resumo');

  const prompt = ia.prompts[0];
  assert.match(prompt, /Empresa do chamado: Gama/);
  assert.match(prompt, /Conversa com João:/);
  assert.match(prompt, /\[\d{2}\/\d{2} \d{2}:\d{2}\] João: Bom dia, como tiro o relatório\?/);
  assert.match(prompt, /João: \[áudio\] fala do áudio \(5 bytes\)/);
  assert.match(prompt, /Atendente Ana: Vou te mostrar/, 'assinatura "*Ana:*" sai do texto');
  assert.doesNotMatch(prompt, /de outra conversa/);
  assert.match(prompt, /- Dúvida: Relatório; Cadastrar veículo/);
  assert.doesNotMatch(prompt, /Fantasma/);
});

test('resumo: resposta sem JSON vira o resumo, sem sugestão; validações de entrada', async () => {
  const ia = iaFalsa('O cliente perguntou sobre o relatório e foi orientado.');
  const { chat } = criarChatComIa(ia);
  await chat.registrar(mensagem({ texto: 'oi' }), { contarNaoLida: true });
  const ids = (await chat.listarMensagens(CLIENTE)).map((m) => m.id);
  const resumo = await chat.resumirAtendimento(CLIENTE, ids, {});
  assert.deepEqual([resumo.resumo, resumo.tipo, resumo.assuntos], ['O cliente perguntou sobre o relatório e foi orientado.', null, []]);
  await assert.rejects(chat.resumirAtendimento(CLIENTE, [], {}), { status: 400 });
  await assert.rejects(chat.resumirAtendimento(CLIENTE, 'abc', {}), { status: 400 });
  await assert.rejects(chat.resumirAtendimento(CLIENTE, ['nao-existe'], {}), { status: 404 });
  await assert.rejects(criarChatComIa(null).chat.resumirAtendimento(CLIENTE, ids, {}), { status: 503 });
});

test('gravação de voz é convertida, sai como mensagem de voz sem legenda e guarda o OGG', async () => {
  const whatsapp = whatsappFalso();
  const conversoes = [];
  const conversor = { async paraVoz(audio, mime) { conversoes.push({ tamanho: audio.length, mime }); return Buffer.from('OggS-voz'); } };
  const chat = new ChatWhatsApp(repositorio, whatsapp, indiceFixo, new ArmazenamentoMidiaDisco(pastaMidia), { intervaloFotosMs: 0 }, null, conversor);
  await chat.registrar(mensagem(), { contarNaoLida: true });
  const enviada = await chat.enviarMidia(
    CLIENTE, { base64: Buffer.from('webm!').toString('base64'), mime: 'audio/webm;codecs=opus', nome: 'gravacao.webm', voz: true },
    'legenda ignorada', { uid: 'u1', nome: 'Pedro Henrique' },
  );
  assert.deepEqual(conversoes, [{ tamanho: 5, mime: 'audio/webm' }]);
  assert.deepEqual(whatsapp.enviados.at(-1), { conversaId: CLIENTE, texto: '*Pedro Henrique:*', arquivo: 'audio.ogg', modo: 'voz' });
  assert.equal(enviada.midia.mime, 'audio/ogg; codecs=opus');
  assert.equal((await chat.obterArquivo(enviada.id)).dados.toString(), 'OggS-voz');

  // Sem conversor configurado, recusa com aviso e não envia nada.
  const { chat: semConversor, whatsapp: outro } = criarChat();
  await semConversor.registrar(mensagem(), { contarNaoLida: true });
  await assert.rejects(
    semConversor.enviarMidia(CLIENTE, { base64: 'AAAA', mime: 'audio/webm', nome: 'g.webm', voz: true }, '', { uid: 'u1', nome: null }),
    (e) => e.status === 503,
  );
  assert.equal(outro.enviados.length, 0);
});

test('ffmpeg converte uma gravação WebM em OGG/Opus mono', async (t) => {
  const { spawnSync } = await import('node:child_process');
  const { ConversorAudioFfmpeg } = await import('../dist/infrastructure/whatsapp/ConversorAudioFfmpeg.js');
  const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
  // Gera 1 s de tom em WebM/Opus, como o Chrome grava.
  const gerado = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
    '-c:a', 'libopus', '-f', 'webm', 'pipe:1'], { maxBuffer: 10 * 1024 * 1024 });
  if (gerado.error || gerado.status !== 0) { t.skip('ffmpeg indisponível nesta máquina'); return; }
  const ogg = await new ConversorAudioFfmpeg(ffmpeg).paraVoz(gerado.stdout, 'audio/webm');
  assert.equal(ogg.subarray(0, 4).toString(), 'OggS');
  assert.ok(ogg.includes(Buffer.from('OpusHead')));
  await assert.rejects(new ConversorAudioFfmpeg(ffmpeg).paraVoz(Buffer.from('não é áudio'), 'audio/webm'), (e) => e.status === 400);
  await assert.rejects(new ConversorAudioFfmpeg('ffmpeg-inexistente-radar').paraVoz(gerado.stdout, 'audio/webm'), (e) => e.status === 503);
});

// ---------------------------------------------------------------- mensagens automáticas (PostgreSQL real)

const esperarAte = async (condicao, limiteMs = 2000) => {
  const inicio = Date.now();
  while (!(await condicao())) {
    if (Date.now() - inicio > limiteMs) throw new Error('A condição esperada não aconteceu a tempo.');
    await new Promise((r) => setTimeout(r, 10));
  }
};

test('mensagem automática: sai uma vez em tempo real, sem assinatura, e nunca na recuperação após queda', async () => {
  const { MensagensAutomaticasChat } = await import('../dist/application/use-cases/MensagensAutomaticasChat.js');
  const { MensagensAutomaticasRepository } = await import('../dist/infrastructure/postgres/MensagensAutomaticasRepository.js');
  await pg.pool.query('delete from whatsapp_mensagens_automaticas');
  const { chat, whatsapp } = criarChat();
  const segunda20h = Date.parse('2026-12-07T20:00:00-03:00');
  const automaticas = new MensagensAutomaticasChat(new MensagensAutomaticasRepository(pg.pool), chat, { envioBloqueado: false, relogio: () => segunda20h });
  const resultados = [];
  chat.aoReceberDoContato(async (conversa, recebida) => resultados.push(await automaticas.aoReceber(conversa, recebida)));
  await automaticas.criar({
    nome: 'Fora do expediente', texto: 'Estamos fora do expediente. Respondemos a partir das 8h.', intervaloHoras: 12,
    quando: { tipo: 'fora_expediente', expediente: [null, ...Array(5).fill({ inicio: '08:00', fim: '18:00' }), null] },
  }, 'Pedro');

  await chat.registrarEmTempoReal(mensagem());
  await esperarAte(() => resultados.length === 1);
  assert.deepEqual(resultados, ['enviada']);
  assert.equal(whatsapp.enviados.length, 1);
  assert.equal(whatsapp.enviados[0].texto, 'Estamos fora do expediente. Respondemos a partir das 8h.', 'sai sem a assinatura de uma pessoa');
  const gravada = (await chat.listarMensagens(CLIENTE)).find((m) => m.deMim);
  assert.equal(gravada.enviadoPorNome, 'Mensagem automática · Fora do expediente');

  await chat.registrarEmTempoReal(mensagem());
  await esperarAte(() => resultados.length === 2);
  assert.equal(whatsapp.enviados.length, 1, 'o mesmo contato não recebe de novo dentro do intervalo');

  // Mensagem que chegou com o processo fora do ar: gravada pela recuperação, sem resposta automática.
  const perdida = mensagem({ conversaId: PESSOAL });
  whatsapp.recentes = [{ conversaId: PESSOAL, naoLidas: 1 }];
  whatsapp.historico.set(PESSOAL, [perdida]);
  assert.equal(await chat.recuperarRecentes(), 1);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(resultados.length, 2);
  assert.equal(whatsapp.enviados.length, 1);
});

test('mensagem automática: reserva de envio é atômica entre chamadas simultâneas', async () => {
  const { MensagensAutomaticasRepository } = await import('../dist/infrastructure/postgres/MensagensAutomaticasRepository.js');
  await pg.pool.query('delete from whatsapp_mensagens_automaticas');
  const repo = new MensagensAutomaticasRepository(pg.pool);
  const { chat } = criarChat();
  await chat.registrar(mensagem(), { contarNaoLida: true });
  const regra = await repo.criar({ nome: 'Sábado', texto: 'Olá', ativa: true, intervaloHoras: 12, quando: { tipo: 'dias_semana', dias: [6], horario: null } }, null);
  const agora = Date.now();
  const tentativas = await Promise.all(Array.from({ length: 8 }, () => repo.reservarEnvio(CLIENTE, regra.id, agora, agora - 12 * 3_600_000)));
  assert.equal(tentativas.filter(Boolean).length, 1);
  await repo.liberarEnvio(CLIENTE, regra.id, agora);
  assert.equal(await repo.reservarEnvio(CLIENTE, regra.id, agora + 1, agora - 12 * 3_600_000), true, 'depois de liberar, reserva de novo');
  assert.equal(await repo.reservarEnvio(CLIENTE, regra.id, agora + 2, agora - 12 * 3_600_000), false);
  assert.equal(await repo.ultimaMensagemDaEquipe(CLIENTE), null);
  // Excluir a mensagem apaga o controle de envios dela.
  assert.equal(await repo.excluir(regra.id), true);
  const { rows } = await pg.pool.query('select count(*)::int as n from whatsapp_envios_automaticos');
  assert.equal(rows[0].n, 0);
});

test('feriados: próprios e ajustes dos nacionais gravados no PostgreSQL (migração 13)', async () => {
  const { FeriadosRepository } = await import('../dist/infrastructure/postgres/FeriadosRepository.js');
  const { CalendarioFeriadosChat } = await import('../dist/application/use-cases/CalendarioFeriadosChat.js');
  await pg.pool.query('delete from whatsapp_feriados');
  const repo = new FeriadosRepository(pg.pool);
  const criado = await repo.criarProprio({ nome: 'Aniversário da cidade', data: '2026-08-16', todoAno: true }, 'Pedro');
  assert.match(criado.id, /^proprio:/);
  await repo.salvarAjuste({ codigo: 'finados', ano: 2026, oculto: true }, 'Pedro');
  await repo.salvarAjuste({ codigo: 'finados', ano: 2026, oculto: false, nome: 'Finados', data: '2026-11-03' }, 'Pedro'); // substitui
  await repo.salvarAjuste({ codigo: 'carnaval-segunda', ano: null, oculto: true }, 'Pedro');
  assert.equal(await repo.contarProprios(), 1);
  const calendario = await repo.carregar();
  assert.deepEqual(calendario.proprios, [{ id: criado.id, nome: 'Aniversário da cidade', data: '2026-08-16', todoAno: true }]);
  assert.deepEqual(
    calendario.ajustes.sort((x, y) => x.codigo.localeCompare(y.codigo)),
    [{ codigo: 'carnaval-segunda', ano: null, oculto: true }, { codigo: 'finados', ano: 2026, oculto: false, nome: 'Finados', data: '2026-11-03' }],
  );
  assert.equal(await repo.atualizarProprio('ajuste:finados:2026', { nome: 'X', data: '2026-01-01', todoAno: false }, null), null, 'ajuste não é editável como próprio');
  assert.equal(await repo.excluirProprio('ajuste:finados:2026'), false);
  await repo.removerAjustes('finados', [2026, null]);
  const servico = new CalendarioFeriadosChat(repo);
  assert.equal(await servico.ehFeriado('2026-11-02'), true);
  assert.equal(await servico.ehFeriado('2027-08-16'), true);
  assert.equal(await repo.excluirProprio(criado.id), true);
  await pg.pool.query('delete from whatsapp_feriados');
});
