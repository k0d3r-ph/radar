import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enderecosCapaYoutube,
  idVideoYoutube,
  tipoImagemMaterial,
  validarImagemMaterial,
  validarLinkMaterial,
  validarNomeSecao,
  validarNovaOrdem,
  validarTituloMaterial,
} from '../dist/domain/materiaisChat.js';
import { MateriaisChat, MAXIMO_MATERIAIS_POR_ENVIO } from '../dist/application/use-cases/MateriaisChat.js';
import { CapaVideoYoutube } from '../dist/infrastructure/whatsapp/CapaVideoYoutube.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)]);

test('tipo da imagem vem dos bytes, não do que a tela informa', () => {
  assert.equal(tipoImagemMaterial(PNG), 'image/png');
  assert.equal(tipoImagemMaterial(JPG), 'image/jpeg');
  assert.equal(tipoImagemMaterial(WEBP), 'image/webp');
  assert.equal(tipoImagemMaterial(Buffer.from('<svg onload=alert(1)></svg>')), null);
  assert.equal(tipoImagemMaterial(Buffer.alloc(3)), null);
});

test('imagem aceita base64 puro ou data URL e recusa o resto', () => {
  assert.equal(validarImagemMaterial(PNG.toString('base64')).mime, 'image/png');
  const { dados, mime } = validarImagemMaterial(`data:image/png;base64,${JPG.toString('base64')}`);
  assert.equal(mime, 'image/jpeg'); // o prefixo mentiroso não vale
  assert.ok(dados.equals(JPG));
  assert.throws(() => validarImagemMaterial(''), (e) => e.status === 400);
  assert.throws(() => validarImagemMaterial(42), (e) => e.status === 400);
  assert.throws(() => validarImagemMaterial('não é base64!'), (e) => e.status === 400);
  assert.throws(() => validarImagemMaterial(Buffer.from('GIF89a-------').toString('base64')), /JPG, PNG ou WEBP/);
  const grande = Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024)]);
  assert.throws(() => validarImagemMaterial(grande.toString('base64')), (e) => e.status === 413);
});

test('nome de seção e título: espaços normalizados, vazio e longo recusados', () => {
  assert.equal(validarNomeSecao('  Relatórios \n gerais '), 'Relatórios gerais');
  assert.throws(() => validarNomeSecao('   '), /nome para a seção/);
  assert.throws(() => validarNomeSecao('x'.repeat(61)), /60 caracteres/);
  assert.equal(validarTituloMaterial('BDV:\tcoluna Consumo'), 'BDV: coluna Consumo');
  assert.throws(() => validarTituloMaterial(null), /título/);
  assert.throws(() => validarTituloMaterial('x'.repeat(121)), /120 caracteres/);
});

test('nova ordem precisa ter exatamente os ids atuais, sem repetição', () => {
  assert.deepEqual(validarNovaOrdem(['b', 'a'], ['a', 'b']), ['b', 'a']);
  assert.deepEqual(validarNovaOrdem([], []), []);
  for (const invalida of [['a'], ['a', 'a'], ['a', 'b', 'c'], ['a', 'x'], 'a,b', null]) {
    assert.throws(() => validarNovaOrdem(invalida, ['a', 'b']), (e) => e.status === 409);
  }
});

function montar({ falharNo = null, capas } = {}) {
  const imagens = new Map([
    ['i1', { dados: PNG, mime: 'image/png', titulo: 'Nota de condução segura' }],
    ['i2', { dados: JPG, mime: 'image/jpeg', titulo: 'BDV: coluna Consumo (l)' }],
    ['i3', { dados: PNG, mime: 'image/png', titulo: 'Terceira' }],
  ]);
  const envios = [];
  const repositorio = {
    imagem: async (id) => imagens.get(id) ?? null,
    criarItem: async (secaoId, titulo, imagem, _autor, link = null) =>
      (secaoId === 's1' ? { id: 'novo', secaoId, titulo, link, mime: imagem.mime } : null),
    alterarItem: async (id, alteracao) => (id === 'i1' ? { id, ...alteracao } : null),
    excluirItem: async (id) => imagens.delete(id),
    excluirSecao: async (id) => (id === 's1' ? 2 : null),
    renomearSecao: async (id, nome) => (id === 's1' ? { id, nome, ordem: 0, itens: [] } : null),
    ordenarItens: async (secaoId) => secaoId === 's1',
  };
  const chat = {
    async enviarMidia(conversaId, arquivo, legenda, autor) {
      if (envios.length === falharNo) throw new Error('WhatsApp desconectado.');
      envios.push({ conversaId, arquivo, legenda, autor });
      return { id: `m${envios.length}` };
    },
  };
  return { materiais: new MateriaisChat(repositorio, chat, capas), envios };
}

const autor = { uid: 'u1', nome: 'Ana' };

test('envio: na ordem escolhida, legenda só na primeira e nome do arquivo pelo título', async () => {
  const { materiais, envios } = montar();
  const resultado = await materiais.enviar('c1', ['i2', 'i1', 'i2'], 'Segue o material', autor);
  assert.deepEqual(resultado.enviadas.map((m) => m.id), ['m1', 'm2']);
  assert.deepEqual(resultado.naoEnviadas, []);
  assert.equal(resultado.erro, null);
  assert.deepEqual(envios.map((e) => e.legenda), ['Segue o material', '']);
  assert.equal(envios[0].arquivo.mime, 'image/jpeg');
  assert.match(envios[0].arquivo.nome, /^BDV.*\.jpg$/);
  assert.doesNotMatch(envios[0].arquivo.nome, /[:/\\]/);
  assert.ok(Buffer.from(envios[1].arquivo.base64, 'base64').equals(PNG));
  assert.equal(envios[1].arquivo.nome, 'Nota de condução segura.png');
  assert.deepEqual(envios[0].autor, autor);
});

test('envio: recusa lista vazia, acima do limite e imagem apagada sem mandar nada', async () => {
  const { materiais, envios } = montar();
  await assert.rejects(materiais.enviar('c1', [], '', autor), (e) => e.status === 400);
  await assert.rejects(materiais.enviar('c1', 'i1', '', autor), (e) => e.status === 400);
  const muitos = Array.from({ length: MAXIMO_MATERIAIS_POR_ENVIO + 1 }, (_, i) => `x${i}`);
  await assert.rejects(materiais.enviar('c1', muitos, '', autor), /até 10 imagens/);
  await assert.rejects(materiais.enviar('c1', ['i1', 'sumiu'], '', autor), (e) => e.status === 404);
  assert.equal(envios.length, 0);
});

test('envio: falha na primeira devolve o erro; no meio, informa o que ficou para trás', async () => {
  await assert.rejects(montar({ falharNo: 0 }).materiais.enviar('c1', ['i1', 'i2'], '', autor), /desconectado/);
  const { materiais } = montar({ falharNo: 1 });
  const resultado = await materiais.enviar('c1', ['i1', 'i2', 'i3'], '', autor);
  assert.deepEqual(resultado.enviadas.map((m) => m.id), ['m1']);
  assert.deepEqual(resultado.naoEnviadas, ['i2', 'i3']);
  assert.equal(resultado.erro, 'WhatsApp desconectado.');
});

test('edição: valida antes de gravar e responde 404 para o que não existe', async () => {
  const { materiais } = montar();
  assert.equal((await materiais.adicionarImagem('s1', ' Nova ', PNG.toString('base64'), 'Ana')).titulo, 'Nova');
  await assert.rejects(materiais.adicionarImagem('s9', 'Nova', PNG.toString('base64'), 'Ana'), (e) => e.status === 404);
  await assert.rejects(materiais.adicionarImagem(undefined, 'Nova', PNG.toString('base64'), 'Ana'), (e) => e.status === 404);
  await assert.rejects(materiais.adicionarImagem('s1', '', PNG.toString('base64'), 'Ana'), (e) => e.status === 400);
  assert.deepEqual(await materiais.alterarItem('i1', { titulo: 'Novo título' }, 'Ana'), { id: 'i1', titulo: 'Novo título' });
  await assert.rejects(materiais.alterarItem('i1', {}, 'Ana'), /Nada para alterar/);
  await assert.rejects(materiais.alterarItem('i9', { titulo: 'x' }, 'Ana'), (e) => e.status === 404);
  assert.equal(await materiais.excluirSecao('s1'), 2);
  await assert.rejects(materiais.excluirSecao('s9'), (e) => e.status === 404);
  await assert.rejects(materiais.renomearSecao('s1', ''), (e) => e.status === 400);
  await assert.rejects(materiais.ordenarItens('s9', []), (e) => e.status === 404);
  await materiais.excluirItem('i3');
  await assert.rejects(materiais.excluirItem('i3'), (e) => e.status === 404);
});

test('link do material: opcional, só http(s) completo; vazio ou null remove', async () => {
  const video = 'https://www.youtube.com/watch?v=zn_1NNeWpVg';
  assert.equal(validarLinkMaterial(` ${video} `), video);
  assert.equal(validarLinkMaterial('http://exemplo.com.br/a'), 'http://exemplo.com.br/a');
  assert.equal(validarLinkMaterial(''), null);
  assert.equal(validarLinkMaterial('   '), null);
  assert.equal(validarLinkMaterial(null), null);
  assert.equal(validarLinkMaterial(undefined), null);
  for (const invalido of ['youtube.com/watch?v=1', 'javascript:alert(1)', 'ftp://x.com/a', 'https://x.com/a b', 42]) {
    assert.throws(() => validarLinkMaterial(invalido), (e) => e.status === 400, String(invalido));
  }
  assert.throws(() => validarLinkMaterial(`https://x.com/${'a'.repeat(500)}`), /500 caracteres/);

  const { materiais } = montar();
  assert.equal((await materiais.adicionarImagem('s1', 'Drop', PNG.toString('base64'), 'Ana', video)).link, video);
  assert.equal((await materiais.adicionarImagem('s1', 'Sem link', PNG.toString('base64'), 'Ana')).link, null);
  await assert.rejects(materiais.adicionarImagem('s1', 'Drop', PNG.toString('base64'), 'Ana', 'sem-protocolo'), (e) => e.status === 400);
  // Ausente não mexe no link; null ou vazio remove.
  assert.deepEqual(await materiais.alterarItem('i1', { link: video }, 'Ana'), { id: 'i1', link: video });
  assert.deepEqual(await materiais.alterarItem('i1', { link: '' }, 'Ana'), { id: 'i1', link: null });
  assert.deepEqual(await materiais.alterarItem('i1', { titulo: 'X' }, 'Ana'), { id: 'i1', titulo: 'X' });
});

test('código do vídeo do YouTube: watch, youtu.be, shorts, embed e live; outros sites não', () => {
  const id = 'zn_1NNeWpVg';
  for (const link of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://www.youtube.com/watch?v=${id}&feature=youtu.be`,
    `https://youtube.com/watch?list=PL1&v=${id}`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}?si=abc`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/embed/${id}`,
    `https://www.youtube.com/live/${id}`,
  ]) {
    assert.equal(idVideoYoutube(link), id, link);
  }
  for (const link of [
    'https://vimeo.com/123456789',
    `https://youtube.com.golpe.com/watch?v=${id}`,
    'https://www.youtube.com/watch?v=curto',
    'https://www.youtube.com/@canal',
    'https://www.youtube.com/watch?v=../../etc/passwd',
    'não é link',
  ]) {
    assert.equal(idVideoYoutube(link), null, link);
  }
  assert.deepEqual(enderecosCapaYoutube(id), [
    `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  ]);
  assert.deepEqual(enderecosCapaYoutube('../x'), []);
});

test('capa do YouTube: tenta a maior, cai para a padrão e só acessa i.ytimg.com', async () => {
  const pedidos = [];
  const resposta = (status, corpo = Buffer.alloc(0)) => new Response(status === 200 ? corpo : null, { status });
  const capas = (respostas) => new CapaVideoYoutube(async (url, init) => {
    pedidos.push(url);
    assert.equal(init.redirect, 'error');
    const r = respostas.shift();
    if (r instanceof Error) throw r;
    return r;
  });

  const capa = await capas([resposta(404), resposta(200, JPG)]).capa('https://youtu.be/zn_1NNeWpVg');
  assert.equal(capa.mime, 'image/jpeg');
  assert.deepEqual(pedidos, ['https://i.ytimg.com/vi/zn_1NNeWpVg/maxresdefault.jpg', 'https://i.ytimg.com/vi/zn_1NNeWpVg/hqdefault.jpg']);

  pedidos.length = 0;
  assert.equal(await capas([]).capa('https://vimeo.com/123'), null);
  assert.deepEqual(pedidos, []);
  await assert.rejects(capas([resposta(404), resposta(404)]).capa('https://youtu.be/zn_1NNeWpVg'), (e) => e.status === 400 && /capa deste vídeo/.test(e.message));
  await assert.rejects(capas([new Error('rede')]).capa('https://youtu.be/zn_1NNeWpVg'), (e) => e.status === 503);
  await assert.rejects(capas([resposta(500)]).capa('https://youtu.be/zn_1NNeWpVg'), (e) => e.status === 503);
});

test('Drop sem imagem usa a capa do vídeo; sem capa automática pede uma imagem', async () => {
  const video = 'https://www.youtube.com/watch?v=zn_1NNeWpVg';
  const capas = { capa: async (link) => (link.includes('youtube') ? { dados: JPG, mime: 'image/jpeg' } : null) };
  const { materiais } = montar({ capas });
  for (const semImagem of [undefined, null, '', '  ']) {
    const item = await materiais.adicionarImagem('s1', 'Drop', semImagem, 'Ana', video);
    assert.deepEqual([item.mime, item.link], ['image/jpeg', video]);
  }
  // Imagem enviada pela pessoa tem prioridade sobre a capa do vídeo.
  assert.equal((await materiais.adicionarImagem('s1', 'Drop', PNG.toString('base64'), 'Ana', video)).mime, 'image/png');
  await assert.rejects(materiais.adicionarImagem('s1', 'Drop', '', 'Ana', 'https://vimeo.com/1'), /só vídeos do YouTube/);
  // Sem link continua exigindo a imagem; título e link são conferidos antes de buscar a capa.
  await assert.rejects(materiais.adicionarImagem('s1', 'Imagem', '', 'Ana'), /Escolha uma imagem/);
  let buscou = false;
  const { materiais: outro } = montar({ capas: { capa: async () => { buscou = true; return null; } } });
  await assert.rejects(outro.adicionarImagem('s1', '', '', 'Ana', video), (e) => e.status === 400);
  await assert.rejects(outro.adicionarImagem('s1', 'Drop', '', 'Ana', 'sem-protocolo'), (e) => e.status === 400);
  assert.equal(buscou, false);
});
