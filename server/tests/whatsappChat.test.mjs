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
  statusInicialMidia,
  telefoneDoIdConversa,
  validarAnexoEnvio,
  validarTextoEnvio,
} from '../dist/domain/whatsappChat.js';
import { ArmazenamentoMidiaDisco } from '../dist/infrastructure/whatsapp/ArmazenamentoMidiaDisco.js';
import { ChatWhatsApp } from '../dist/application/use-cases/ChatWhatsApp.js';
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

test('texto vazio ou longo demais é recusado antes de chegar ao WhatsApp', () => {
  assert.throws(() => validarTextoEnvio('   '), /Digite a mensagem/);
  assert.throws(() => validarTextoEnvio(undefined), /Digite a mensagem/);
  assert.throws(() => validarTextoEnvio('x'.repeat(4097)), /4096/);
  assert.equal(validarTextoEnvio('Olá!\n'), 'Olá!');
});

test('mensagens do Radar saem assinadas como no WhatsCRM; sem nome, saem sem assinatura', () => {
  assert.equal(assinarMensagem('Pedro Henrique', 'Olá! Bom dia!'), '*Pedro Henrique:* Olá! Bom dia!');
  assert.equal(assinarMensagem('Pedro Henrique', ''), '*Pedro Henrique:*');
  assert.equal(assinarMensagem(' Ana *Lu*\n ', 'oi'), '*Ana Lu:* oi', 'asterisco e quebra de linha não quebram o negrito');
  assert.equal(assinarMensagem(null, 'oi'), 'oi');
  assert.equal(assinarMensagem('  ', 'oi'), 'oi');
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
beforeEach(async () => { await pg.pool.query('truncate whatsapp_mensagens, whatsapp_conversas'); });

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
    estaConectado: () => falso.conectado,
    async enviarTexto(conversaId, texto) {
      falso.enviados.push({ conversaId, texto });
      return mensagem({ conversaId, deMim: true, texto, nomeContato: null });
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
        conversaId, deMim: true, texto: legenda, nomeContato: null, tipo: anexo.modo,
        midia: { mime: anexo.mime, nome: anexo.nome, tamanho: anexo.tamanho },
      });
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
  const chat = new ChatWhatsApp(repositorio, whatsapp, indiceFixo, armazenamento, { somenteClientes });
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
  assert.deepEqual(whatsapp.enviados, [{ conversaId: CLIENTE, texto: '*Pedro:* Confirmado para amanhã às 9h' }]);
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
    conversaId: CLIENTE, texto: '*Pedro Henrique:* Segue a proposta', arquivo: 'proposta.pdf', modo: 'documento',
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
