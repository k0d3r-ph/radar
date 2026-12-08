/**
 * Materiais do chat no banco LOCAL (ver server/EMULADOR.md), para ver a tela Conversas >
 * Materiais como em produção: as seções de lá, duas imagens de exemplo em cada uma e, abaixo
 * delas, os Drops do Conhecimento reais (capas baixadas da Universidade, com o link do vídeo).
 *
 * Uso (a partir de server/, com `npm run db:local` aberto em outro terminal):
 *   npm run seed:materiais
 *
 * Grava sempre no banco local (scripts/bancoLocal.ts), ignorando o .env. Pode rodar de novo:
 * reaproveita a seção pelo nome e pula o que já existe com o mesmo título. Para recomeçar,
 * exclua as seções pela própria tela (Organizar).
 */
import { deflateSync } from 'node:zlib';
import { abrirBancoLocal } from './bancoLocal.js';
import { carregarDrops } from './dropsConhecimento.js';
import type { ImagemMaterial } from '../src/domain/materiaisChat.js';

/** Seções de produção, na ordem da tela. */
const SECOES = [
  'Cadastro de veículo e rastreador',
  'Comunicação do rastreador',
  'Tela Operacional',
  'Áreas',
  'Regras',
  'Relatórios',
  'Identificação de Motoristas',
  'Performance',
  'Velocidade na Via',
  'Gestão de Multas',
  'SSX Mobile',
  'Jornada de Trabalho',
  'Logistics',
];

const TABELA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(dados: Buffer): number {
  let c = 0xffffffff;
  for (const byte of dados) c = TABELA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function blocoPng(tipo: string, dados: Buffer): Buffer {
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(dados.length);
  const corpo = Buffer.concat([Buffer.from(tipo, 'latin1'), dados]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corpo));
  return Buffer.concat([tamanho, corpo, crc]);
}

/** Imagem de exemplo (PNG 400×300 em degradê): só para preencher a seção na tela. */
function imagemExemplo(semente: number): ImagemMaterial {
  const largura = 400;
  const altura = 300;
  const linhas: Buffer[] = [];
  for (let y = 0; y < altura; y += 1) {
    const linha = Buffer.alloc(1 + largura * 3);
    for (let x = 0; x < largura; x += 1) {
      linha[1 + x * 3] = (40 + semente * 37) % 200;
      linha[2 + x * 3] = 60 + Math.round((x / largura) * 120);
      linha[3 + x * 3] = 120 + Math.round((y / altura) * 120);
    }
    linhas.push(linha);
  }
  const cabecalho = Buffer.alloc(13);
  cabecalho.writeUInt32BE(largura, 0);
  cabecalho.writeUInt32BE(altura, 4);
  cabecalho[8] = 8; // bits por canal
  cabecalho[9] = 2; // RGB
  const dados = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    blocoPng('IHDR', cabecalho),
    blocoPng('IDAT', deflateSync(Buffer.concat(linhas))),
    blocoPng('IEND', Buffer.alloc(0)),
  ]);
  return { dados, mime: 'image/png' };
}

async function main(): Promise<void> {
  await abrirBancoLocal();
  const { poolPostgres } = await import('../src/infrastructure/postgres/bancoDados.js');
  const { MateriaisRepository } = await import('../src/infrastructure/postgres/MateriaisRepository.js');
  if (!poolPostgres) throw new Error('Banco local indisponível.');
  const repo = new MateriaisRepository(poolPostgres);

  let imagens = 0;
  const existentes = await repo.listar();
  for (const [indice, nome] of SECOES.entries()) {
    const secao = existentes.find((s) => s.nome === nome) ?? (await repo.criarSecao(nome));
    for (const numero of [1, 2]) {
      const titulo = `[Exemplo] ${nome} ${numero}`;
      if (secao.itens.some((i) => i.titulo === titulo)) continue;
      await repo.criarItem(secao.id, titulo, imagemExemplo(indice * 2 + numero), 'Exemplo local');
      imagens += 1;
    }
  }
  console.log(`${imagens} imagem(ns) de exemplo nova(s).`);

  const { criados, pulados } = await carregarDrops(repo);
  console.log(`${criados} Drop(s) novo(s), ${pulados} já existia(m).`);
  console.log('Pronto: abra Conversas > Materiais (o bot local precisa usar o banco local, ver EMULADOR.md).');
  await poolPostgres.end();
}

main().catch((erro) => {
  console.error('Falha ao criar os materiais de exemplo:', erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
