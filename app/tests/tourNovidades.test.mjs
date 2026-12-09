import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { NOVIDADES } from '../src/novidades/catalogo.ts';
import { alvoVisivel, areaDestaque, posicionarBalao, precisaNavegar, rotaDoPasso, seletorAlvo } from '../src/novidades/tour.ts';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));

function arquivosFonte(pasta) {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) return arquivosFonte(caminho);
    return /\.tsx?$/.test(nome) ? [caminho] : [];
  });
}

const janela = { largura: 1280, altura: 800 };
const balao = { largura: 380, altura: 240 };

test('catálogo: todo alvo do tour existe como data-tour numa tela, e toda rota existe no App', () => {
  const fonte = arquivosFonte(SRC).map((arquivo) => readFileSync(arquivo, 'utf8')).join('\n');
  const app = readFileSync(join(SRC, 'App.tsx'), 'utf8');
  const comTour = NOVIDADES.filter((n) => n.tour);
  assert.ok(comTour.length > 0);
  for (const n of comTour) {
    assert.ok(n.tour.length > 0, `${n.id}: tour vazio; remova o campo`);
    assert.ok(!n.tour.every((p) => p.opcional), `${n.id}: ao menos um passo precisa ser obrigatório`);
    for (const passo of n.tour) {
      assert.ok(passo.titulo.trim() && passo.texto.trim(), n.id);
      if (passo.alvo) {
        assert.match(passo.alvo, /^[a-z0-9-]+$/, `${n.id}: alvo só com minúsculas, números e hífen`);
        // Atributo direto, condicional (data-tour={... "alvo" ...}) ou repassado por prop (dataTour="alvo").
        const marcado = new RegExp(`(data-tour|dataTour)=(\\{[^}]*)?"${passo.alvo}"`).test(fonte);
        assert.ok(marcado, `${n.id}: nenhum elemento com data-tour="${passo.alvo}"`);
      }
      if (passo.rota) {
        const caminho = passo.rota.split('?')[0];
        assert.ok(app.includes(`path="${caminho}"`), `${n.id}: rota ${caminho} não existe no App`);
      }
      for (const imagem of [passo.imagemAntes, passo.imagemAntesClaro].filter(Boolean)) {
        assert.match(imagem, /^\//, `${n.id}: imagem servida de public/, começando com /`);
        assert.ok(existsSync(join(PUBLIC, imagem)), `${n.id}: ${imagem} não existe em app/public`);
      }
      if (passo.imagemAntesClaro) assert.ok(passo.imagemAntes, `${n.id}: imagemAntesClaro sem imagemAntes`);
      if (passo.alvoAntes) {
        assert.ok(passo.imagemAntes, `${n.id}: alvoAntes só serve com imagemAntes`);
        assert.ok(new RegExp(`(data-tour|dataTour)=(\\{[^}]*)?"${passo.alvoAntes}"`).test(fonte), `${n.id}: nenhum elemento com data-tour="${passo.alvoAntes}"`);
      }
    }
  }
});

test('tela do passo: a própria rota, senão a do passo anterior, senão a de origem', () => {
  const passos = [
    { titulo: 'a', texto: 'a' },
    { titulo: 'b', texto: 'b', rota: '/conversas' },
    { titulo: 'c', texto: 'c' },
    { titulo: 'd', texto: 'd', rota: '/novidades' },
  ];
  assert.equal(rotaDoPasso(passos, 0, '/home'), '/home');
  assert.equal(rotaDoPasso(passos, 1, '/home'), '/conversas');
  assert.equal(rotaDoPasso(passos, 2, '/home'), '/conversas', 'herda a tela do passo anterior');
  assert.equal(rotaDoPasso(passos, 3, '/home'), '/novidades');
});

test('só navega quando a tela é outra; rota com busca exige a mesma busca', () => {
  assert.equal(precisaNavegar({ pathname: '/conversas', search: '' }, '/conversas'), false);
  assert.equal(precisaNavegar({ pathname: '/conversas', search: '?id=1' }, '/conversas'), false);
  assert.equal(precisaNavegar({ pathname: '/home', search: '' }, '/conversas'), true);
  assert.equal(precisaNavegar({ pathname: '/relatorios', search: '?aba=score' }, '/relatorios?aba=score'), false);
  assert.equal(precisaNavegar({ pathname: '/relatorios', search: '?aba=csat' }, '/relatorios?aba=score'), true);
});

test('alvo escondido ou fora da janela na horizontal não conta como visível', () => {
  assert.equal(alvoVisivel({ top: 10, left: 10, width: 40, height: 20 }, janela), true);
  assert.equal(alvoVisivel({ top: 10, left: 10, width: 0, height: 0 }, janela), false, 'display: none');
  assert.equal(alvoVisivel({ top: 10, left: -300, width: 260, height: 40 }, janela), false, 'menu recolhido no celular');
  assert.equal(alvoVisivel({ top: 2000, left: 10, width: 40, height: 20 }, janela), true, 'abaixo da dobra: basta rolar');
});

test('destaque ganha folga e não sai da janela', () => {
  assert.deepEqual(areaDestaque({ top: 100, left: 200, width: 50, height: 30 }, janela), { top: 92, left: 192, width: 66, height: 46 });
  assert.deepEqual(areaDestaque({ top: 0, left: 0, width: 50, height: 30 }, janela), { top: 4, left: 4, width: 54, height: 34 });
  assert.deepEqual(areaDestaque({ top: 760, left: 1250, width: 52, height: 52 }, janela), { top: 752, left: 1242, width: 34, height: 44 });
});

test('balão abre no lado com espaço, sem sair da janela', () => {
  const topo = posicionarBalao({ top: 40, left: 600, width: 100, height: 40 }, balao, janela);
  assert.equal(topo.lado, 'abaixo');
  assert.equal(topo.top, 40 + 40 + 14);
  assert.equal(topo.left, Math.round(650 - 190));

  const base = posicionarBalao({ top: 700, left: 1200, width: 60, height: 60 }, balao, janela);
  assert.equal(base.lado, 'acima', 'botão no canto inferior');
  assert.equal(base.top, 700 - 14 - 240);
  assert.equal(base.left, 1280 - 380 - 12, 'encostado na margem direita');

  const alto = posicionarBalao({ top: 20, left: 0, width: 300, height: 760 }, balao, janela);
  assert.equal(alto.lado, 'direita', 'menu lateral alto');
  assert.equal(alto.left, 300 + 14);

  const enorme = posicionarBalao({ top: 10, left: 10, width: 1260, height: 780 }, balao, janela);
  assert.equal(enorme.lado, 'sobreposto');
  assert.equal(enorme.top, 800 - 240 - 12);

  const semAlvo = posicionarBalao(null, balao, janela);
  assert.deepEqual(semAlvo, { top: 280, left: 450, lado: 'centro' });

  const celular = posicionarBalao(null, { largura: 351, altura: 700 }, { largura: 375, altura: 600 });
  assert.equal(celular.top, 12, 'balão maior que a janela fica preso ao topo e rola por dentro');
  assert.equal(celular.left, 12);
});

test('seletor do alvo usa o atributo data-tour', () => {
  assert.equal(seletorAlvo('tarefas-botao'), '[data-tour="tarefas-botao"]');
});
