/**
 * Carga inicial dos Materiais do chat (one-off): lê a pasta com as imagens numeradas
 * ("1. Coluna Telemetrias....jpeg") e cria as seções e imagens na ordem abaixo.
 * Ver server/WHATSAPP_CHAT.md, seção Materiais.
 *
 * Uso (a partir de server/):
 *   npx tsx scripts/importarMateriais.ts <pasta>             # importa
 *   npx tsx scripts/importarMateriais.ts <pasta> --dry-run   # só mostra o que faria
 *
 * Pode rodar mais de uma vez: reaproveita a seção com o mesmo nome e pula a imagem
 * que já tem o mesmo título na seção. Edições feitas depois pela tela são preservadas.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { poolPostgres, prepararBanco } from '../src/infrastructure/postgres/bancoDados.js';
import { MateriaisRepository } from '../src/infrastructure/postgres/MateriaisRepository.js';
import { validarImagemMaterial } from '../src/domain/materiaisChat.js';

/** Seções na ordem; cada imagem pelo número do arquivo, com o título que aparece na tela. */
const MANIFESTO: Array<{ secao: string; itens: Array<[number, string]> }> = [
  { secao: 'Cadastro de veículo e rastreador', itens: [
    [26, 'Cadastro de veículo: configurações disponíveis'],
    [7, 'Troca de rastreador e cobrança'],
    [4, 'Histórico de posições ao excluir veículo ou rastreador'],
    [8, 'Suspensão do rastreamento para o cliente final'],
    [2, 'Por que as tags são associadas ao cliente'],
  ] },
  { secao: 'Comunicação do rastreador', itens: [
    [13, 'Checklist: rastreador sem comunicação'],
    [6, 'Intervalo de transmissão: rastreador × cadastro do cliente'],
    [20, 'Unidade rastreada desatualizada (falha na validação da regra)'],
  ] },
  { secao: 'Tela Operacional', itens: [
    [10, 'Unidades próximas e o campo Tempo'],
    [14, 'Violações de Âncora'],
  ] },
  { secao: 'Áreas', itens: [[12, 'Embarque de áreas pelo Google Earth (KML)']] },
  { secao: 'Regras', itens: [[29, 'Regra com área: as 4 condições']] },
  { secao: 'Relatórios', itens: [
    [11, 'Tempo de disponibilidade dos relatórios'],
    [31, 'Critério de virada do dia'],
    [5, 'BDV: coluna Consumo (l)'],
    [16, 'Resumo Gerencial × BDV'],
    [25, 'Relatório de Abastecimento'],
    [1, 'Coluna Telemetrias (mínima, máxima e média)'],
    [9, 'Por que uma pessoa aparece nos filtros de relatório'],
  ] },
  { secao: 'Motoristas e identificação', itens: [
    [19, 'Reutilização de cartão RFID para outro motorista'],
    [21, 'Desativação do identificador'],
    [24, 'Configuração do reconhecimento facial'],
  ] },
  { secao: 'Performance', itens: [
    [3, 'Nota de condução segura'],
    [23, 'Nota de condução econômica'],
    [17, 'Padrão de faixas de RPM'],
  ] },
  { secao: 'Velocidade na Via', itens: [[27, 'Velocidade na via e Gestão de Multas']] },
  { secao: 'Gestão de Multas', itens: [[15, 'Indicação de condutor no Gestão de Multas']] },
  { secao: 'SSX Mobile', itens: [
    [30, 'As 3 versões: BIT, Family e Tracking'],
    [18, 'Unificação de posições com dois ou mais rastreadores'],
    [32, 'Ordem dos cards no aplicativo'],
  ] },
  { secao: 'Jornada de Trabalho', itens: [[28, 'Jornada de Trabalho: fechamento do período']] },
  { secao: 'Logistics', itens: [[22, 'SSX Logistics: fluxo em 8 passos']] },
];

async function main(): Promise<void> {
  const pasta = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const simular = process.argv.includes('--dry-run');
  if (!pasta) {
    console.error('Informe a pasta das imagens: npx tsx scripts/importarMateriais.ts <pasta> [--dry-run]');
    process.exit(1);
  }
  if (!poolPostgres) {
    console.error('Banco PostgreSQL não configurado: confira POSTGRES_HOST (ou DATABASE_URL) no .env.');
    process.exit(1);
  }

  // Arquivo pelo número do início do nome ("26. Cadastro..." → 26).
  const arquivos = new Map<number, string>();
  for (const nome of await readdir(pasta)) {
    const numero = /^(\d+)\.\s/.exec(nome)?.[1];
    if (numero) arquivos.set(Number(numero), nome);
  }
  const faltando = MANIFESTO.flatMap((s) => s.itens.map(([n]) => n)).filter((n) => !arquivos.has(n));
  if (faltando.length) {
    console.error(`Imagens não encontradas na pasta: ${faltando.join(', ')}. Nada foi gravado.`);
    process.exit(1);
  }

  await prepararBanco();
  const repo = new MateriaisRepository(poolPostgres);
  const existentes = await repo.listar();
  let criadas = 0;
  let puladas = 0;
  for (const { secao, itens } of MANIFESTO) {
    let atual = existentes.find((s) => s.nome === secao);
    if (!atual) {
      console.log(`+ seção ${secao}`);
      atual = simular ? { id: '', nome: secao, ordem: 0, itens: [] } : await repo.criarSecao(secao);
    }
    for (const [numero, titulo] of itens) {
      if (atual.itens.some((i) => i.titulo === titulo)) {
        puladas += 1;
        continue;
      }
      const arquivo = arquivos.get(numero)!;
      const imagem = validarImagemMaterial((await readFile(path.join(pasta, arquivo))).toString('base64'));
      console.log(`  + ${titulo}  (${arquivo}, ${(imagem.dados.length / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} KB)`);
      if (!simular) await repo.criarItem(atual.id, titulo, imagem, 'Carga inicial');
      criadas += 1;
    }
  }
  console.log(`${simular ? 'Simulação: ' : ''}${criadas} imagem(ns) nova(s), ${puladas} já existia(m).`);
  await poolPostgres.end();
}

main().catch((erro) => {
  console.error('Falha ao importar os materiais:', erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
