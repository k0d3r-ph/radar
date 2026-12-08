/**
 * Carga dos Drops do Conhecimento nos Materiais do chat (one-off): baixa as capas da página
 * https://universidade.systemsat.com.br/wiki/drops e cria cada Drop com o link do vídeo. Na
 * tela Conversas, escolher um Drop põe o link no campo de mensagem (a capa não é enviada).
 * A lista e a regra de cada seção ficam em scripts/dropsConhecimento.ts.
 * Ver server/WHATSAPP_CHAT.md, seção Materiais. Para o banco local, use `npm run seed:materiais`.
 *
 * Uso (a partir de server/):
 *   npx tsx scripts/importarDrops.ts --dry-run   # baixa e confere as capas, sem gravar
 *   npx tsx scripts/importarDrops.ts             # importa
 *
 * Os Drops entram nas seções de imagens que já existem, pelo nome exato. Pode rodar mais de uma
 * vez: pula o Drop que já tem o mesmo título na seção.
 */
import { poolPostgres, prepararBanco } from '../src/infrastructure/postgres/bancoDados.js';
import { MateriaisRepository } from '../src/infrastructure/postgres/MateriaisRepository.js';
import { carregarDrops } from './dropsConhecimento.js';

async function main(): Promise<void> {
  const simular = process.argv.includes('--dry-run');
  if (!poolPostgres) {
    console.error('Banco PostgreSQL não configurado: confira POSTGRES_HOST (ou DATABASE_URL) no .env.');
    process.exit(1);
  }
  await prepararBanco();
  const { criados, pulados } = await carregarDrops(new MateriaisRepository(poolPostgres), { simular });
  console.log(`${simular ? 'Simulação: ' : ''}${criados} Drop(s) novo(s), ${pulados} já existia(m).`);
  await poolPostgres.end();
}

main().catch((erro) => {
  console.error('Falha ao importar os Drops:', erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
