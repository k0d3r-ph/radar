/**
 * Exemplos do sino de Notificações (atualizações do sistema do CS em ocorrências), no banco LOCAL
 * (ver server/EMULADOR.md), gravados pelo fluxo real da API de integrações.
 *
 * Uso (a partir de server/, com `npm run db:local` aberto e depois do `npm run seed:emulador`):
 *   npm run seed:avisos            recria os exemplos (horários espalhados nos últimos dias)
 *   npm run seed:avisos -- --novo  acrescenta, agora, uma atualização para cada responsável
 *                                  (com a tela aberta, o pop-up aparece em até 1 minuto)
 *
 * Cria (ou atualiza) o login `treinador.demo@local.test` (Treinador Demo, senha `senha123`) no
 * Auth Emulator: duas ocorrências são dele, as outras de Clarice Pereira e Ana CS. Entre como
 * master@local.test para ver todas e como treinador.demo@local.test para ver só as dele.
 * Repetir sem `--novo` apaga e recria só estes registros (ids `demo-aviso-`).
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { abrirBancoLocal } from './bancoLocal.js';
import { ApiIntegracoes } from '../src/application/use-cases/ApiIntegracoes.js';
import { GerenciarChavesIntegracao } from '../src/application/use-cases/GerenciarChavesIntegracao.js';

// Hosts literais locais (Postgres local e Auth Emulator): nunca grava em produção.
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.METADATA_SERVER_DETECTION = 'none';

const NOME_CHAVE = 'Sistema do CS';
const TREINADOR = { uid: 'seed-treinador-demo', email: 'treinador.demo@local.test', nome: 'Treinador Demo' };
const SENHA = 'senha123';
const HORA = 60 * 60_000;
const TEMAS = ['Introdução ao sistema', 'Tela Operacional', 'Relatórios', 'Validação do conhecimento'];

const OCORRENCIAS = [
  { id: 'demo-aviso-1', numero: '#9001', empresa: '[Demo Aviso] Transportes Horizonte', idCentral: '9001', responsavel: 'Treinador Demo', tipo: 'Problema', descricao: 'Cliente sem posição dos veículos desde ontem.' },
  { id: 'demo-aviso-2', numero: '#9002', empresa: '[Demo Aviso] Logística Rio Claro', idCentral: '9002', responsavel: 'Treinador Demo', tipo: 'Dúvida', descricao: 'Dúvida sobre o relatório de jornada.' },
  { id: 'demo-aviso-3', numero: '#9003', empresa: '[Demo Aviso] Frota Sul', idCentral: '9003', responsavel: 'Clarice Pereira', tipo: 'Reclamação', descricao: 'Reclamou da demora no atendimento.' },
  { id: 'demo-aviso-4', numero: '#9004', empresa: '[Demo Aviso] Cargas Minas', idCentral: '9004', responsavel: 'Ana CS', tipo: 'Problema', descricao: 'Cerca eletrônica não dispara alerta.' },
];

/** [ocorrência, texto, autor, horas atrás] */
const ATUALIZACOES: [string, string, string, number][] = [
  ['demo-aviso-1', 'CS ligou para o cliente: o rastreador de dois veículos estava sem chip. Troca agendada para amanhã às 9h.', 'Marina (CS)', 50],
  ['demo-aviso-3', 'Cliente informou que o atendimento foi resolvido e pediu retorno do treinador sobre o uso das cercas.', 'Rafael (CS)', 30],
  ['demo-aviso-4', 'Ajustada a regra da cerca no painel do cliente; aguardando confirmação do gestor da frota.', 'Marina (CS)', 26],
  ['demo-aviso-2', 'Cliente quer um treinamento rápido sobre o relatório de jornada para a equipe da noite.', 'Rafael (CS)', 20],
  ['demo-aviso-1', 'Chips trocados nos dois veículos. Posições voltaram; cliente vai acompanhar até o fim do dia.', 'Marina (CS)', 5],
  ['demo-aviso-3', 'Gestor da Frota Sul pediu para remarcar a reunião de alinhamento para a próxima semana.', 'Rafael (CS)', 2],
  ['demo-aviso-2', 'Treinamento confirmado pelo cliente para quinta-feira às 19h.', 'Marina (CS)', 0.5],
];

const novo = process.argv.includes('--novo');
const db = await abrirBancoLocal();
const { poolPostgres } = await import('../src/infrastructure/postgres/bancoDados.js');
const { IntegracoesRepository } = await import('../src/infrastructure/postgres/IntegracoesRepository.js');
const { IndiceSincronizacao } = await import('../src/infrastructure/postgres/IndiceSincronizacao.js');
const pool = poolPostgres!;
const repo = new IntegracoesRepository(pool);
const indice = new IndiceSincronizacao(pool);

const master = await db.doc('usuarios/seed-master').get();
if (!master.exists) throw new Error('Usuários de exemplo não encontrados. Rode `npm run seed:emulador` antes.');

// Login do treinador de demonstração (Auth Emulator + cadastro no banco local).
const auth = getAuth(initializeApp({ projectId: 'automatiza-esteira' }));
// Só cria: trocar a senha de um login existente derrubaria as sessões abertas (o token é revogado).
await auth.getUser(TREINADOR.uid).catch(async (erro: { code?: string }) => {
  if (erro.code !== 'auth/user-not-found') throw erro;
  await auth.createUser({ uid: TREINADOR.uid, email: TREINADOR.email, password: SENHA, displayName: TREINADOR.nome });
});
await db.doc(`usuarios/${TREINADOR.uid}`).set({
  email: TREINADOR.email, nome: TREINADOR.nome, role: 'treinador', cargo: '', needsPasswordChange: false, createdAt: Date.now(),
});

// Chave do "sistema do CS" (reaproveitada se já existir ativa com este nome).
const existente = (await repo.listarChaves()).find(c => c.nome === NOME_CHAVE && !c.revogadaEm);
const chaveId = existente?.id ?? (await new GerenciarChavesIntegracao(repo, async () => ({ status: 200 })).criar(
  { nome: NOME_CHAVE, escopos: ['ocorrencias:ler', 'ocorrencias:atualizar'], webhookUrl: null, webhookEventos: [] },
  { uid: 'seed-master', nome: 'Admin Master' },
)).id;
const chave = { id: chaveId, nome: NOME_CHAVE, escopos: ['ocorrencias:ler', 'ocorrencias:atualizar'] as ('ocorrencias:ler' | 'ocorrencias:atualizar')[] };

try {
  if (novo) {
    const instante = Date.now();
    const api = new ApiIntegracoes(db, indice, repo);
    const porResponsavel = new Map(OCORRENCIAS.map(o => [o.responsavel, o]));
    for (const o of porResponsavel.values()) {
      await api.adicionarAtualizacao(o.id, {
        descricao: `Nova atualização do CS para ${o.responsavel}: cliente retornou o contato e aguarda o próximo passo.`,
        autor: 'Marina (CS)',
        idExterno: `demo-novo-${o.id}-${instante}`,
      }, chave);
    }
    console.log(`Acrescentadas ${porResponsavel.size} atualizações agora (uma por responsável).`);
  } else {
    await pool.query("delete from integracao_atualizacoes_recebidas where ocorrencia_id like 'demo-aviso-%'");
    const agora = Date.now();
    for (const o of OCORRENCIAS) {
      // Cliente completo como os da esteira (Home e Esteira leem temas e datas de todos os clientes).
      const entrada = new Date(agora - 20 * 24 * HORA);
      await db.doc(`empresas/${o.id}`).set({
        nomeEmpresa: o.empresa, idCentral: o.idCentral, responsavel: o.responsavel, csResponsavel: 'Ana CS', tipo: 'Fast',
        dataEntrada: entrada.toISOString().slice(0, 10),
        temaText: TEMAS.join('\n'),
        dataText: TEMAS.map((_, i) => (i === 0 ? entrada.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '')).join('\n'),
        currentPhase: 1, updatedAt: agora,
      });
      await db.doc(`ocorrencias/${o.id}`).set({
        empresa: o.empresa, tipo: o.tipo, descricao: o.descricao, departamento: 'CS', responsavel: o.responsavel,
        dataOcorrencia: new Date(agora - 72 * HORA).toISOString().slice(0, 10), idSeqFormatted: o.numero,
        atualizacoes: [], createdAt: agora - 72 * HORA, updatedAt: agora,
      });
    }
    for (const [id, descricao, autor, horasAtras] of ATUALIZACOES) {
      const instante = agora - horasAtras * HORA;
      const api = new ApiIntegracoes(db, indice, repo, () => instante);
      await api.adicionarAtualizacao(id, { descricao, autor, idExterno: `demo-${id}-${horasAtras}` }, chave);
      // Espalha o horário de chegada no aviso, como se tivessem chegado ao longo dos dias.
      await pool.query(
        'update integracao_atualizacoes_recebidas set recebida_em = $1 where id = (select max(id) from integracao_atualizacoes_recebidas)',
        [new Date(instante)],
      );
    }
    console.log(`Recriadas ${OCORRENCIAS.length} ocorrências [Demo Aviso] e ${ATUALIZACOES.length} atualizações do ${NOME_CHAVE}.`);
  }
  const { rows } = await pool.query<{ responsavel: string; n: string }>(
    "select responsavel, count(*) as n from integracao_atualizacoes_recebidas where ocorrencia_id like 'demo-aviso-%' group by 1 order by 1",
  );
  console.log('Avisos por responsável (o Master vê todos):');
  for (const r of rows) console.log(`  - ${r.responsavel}: ${r.n}`);
} finally {
  indice.encerrar();
  await pool.end();
}
