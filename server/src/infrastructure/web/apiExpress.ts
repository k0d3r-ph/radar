import express from 'express';
import { criarAppBase } from './expressBase.js';
import { registrarCsat } from './csat.js';
import { IaController } from '../../adapters/controllers/IaController.js';
import { CentraisController } from '../../adapters/controllers/CentraisController.js';
import { OcorrenciasController } from '../../adapters/controllers/OcorrenciasController.js';
import { GamificacaoController } from '../../adapters/controllers/GamificacaoController.js';
import { ChecklistController } from '../../adapters/controllers/ChecklistController.js';
import { SincronizacaoController } from '../../adapters/controllers/SincronizacaoController.js';
import { DadosController } from '../../adapters/controllers/DadosController.js';
import { UsuariosRepository } from '../postgres/UsuariosRepository.js';
import { adminAuth } from '../firebase/firebaseAdmin.js';
import { banco, poolPostgres } from '../postgres/bancoDados.js';
import { ValidacaoConhecimentoController } from '../../adapters/controllers/ValidacaoConhecimentoController.js';
import { IndiceSincronizacao } from '../postgres/IndiceSincronizacao.js';
import { SincronizarTarefasAutomaticas } from '../../application/use-cases/SincronizarTarefasAutomaticas.js';
import { LancarPontosAutomaticos } from '../../application/use-cases/LancarPontosAutomaticos.js';
import { LimparTarefasConcluidas } from '../../application/use-cases/LimparTarefasConcluidas.js';
import { ProfilePhotosController } from '../../adapters/controllers/ProfilePhotosController.js';
import { UsuariosController } from '../../adapters/controllers/UsuariosController.js';
import { GerenciarUsuarios } from '../../application/use-cases/GerenciarUsuarios.js';
import { AutenticadorRadar, PERFIS_GESTORES, PERFIS_RADAR } from '../../adapters/middlewares/autenticacaoRadar.js';
import { config } from '../config/env.js';
import { PushController } from '../../adapters/controllers/PushController.js';
import { criarNotificacoesPush } from '../push/criarNotificacoesPush.js';
import { avisosDeTarefas } from '../../domain/notificacoesPush.js';

const profilePhotoParser = express.raw({
  type: ['image/jpeg', 'image/png', 'image/webp'],
  limit: '2mb',
});

const parseProfilePhoto: express.RequestHandler = (req, res, next) => {
  profilePhotoParser(req, res, (error) => {
    if (!error) {
      next();
      return;
    }
    const tipo = typeof error === 'object' && error !== null && 'type' in error ? error.type : undefined;
    if (tipo === 'entity.too.large') {
      res.status(413).json({ error: 'A imagem deve ter até 2 MB.' });
      return;
    }
    console.error('[Fotos de perfil] Requisição de imagem inválida.');
    res.status(400).json({ error: 'Não foi possível ler a imagem enviada.' });
  });
};

/** Dia da semana (abreviado em inglês, ex.: "Fri") e hora cheia (0–23) no horário de Brasília. */
function diaEHoraBrasilia(agora: number): { dia: string; hora: number } {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', weekday: 'short', hour: '2-digit', hour12: false,
  }).formatToParts(agora);
  const dia = partes.find(p => p.type === 'weekday')?.value || '';
  const hora = Number(partes.find(p => p.type === 'hour')?.value || '0') % 24;
  return { dia, hora };
}

function diaBrasiliaISO(agora: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
}

/**
 * Processo leve: CSAT, ocorrências, sincronização, IA e Centrais. Não inicializa
 * o cliente do WhatsApp (Puppeteer/Chromium) — fica isolado no processo do bot
 * (ver index.ts) para não disputar CPU/memória com estas rotas.
 */
export function createApiApp({ tarefasAutomaticas = false }: { tarefasAutomaticas?: boolean } = {}): express.Express {
  const app = criarAppBase();

  const usuariosRepo = banco ? new UsuariosRepository(banco) : null;
  const autenticador = new AutenticadorRadar(adminAuth, usuariosRepo);

  const usuariosController = new UsuariosController(adminAuth && banco ? new GerenciarUsuarios(adminAuth, banco) : null);
  app.post('/api/usuarios', autenticador.exigir(PERFIS_GESTORES), (req, res) => usuariosController.criar(req, res));
  app.post('/api/usuarios/:uid/redefinir-senha', autenticador.exigir(PERFIS_GESTORES), (req, res) => usuariosController.redefinirSenha(req, res));
  app.delete('/api/usuarios/:uid', autenticador.exigir(PERFIS_GESTORES), (req, res) => usuariosController.excluir(req, res));

  const profilePhotosController = new ProfilePhotosController(adminAuth, config.profilePhotosDir);
  app.get('/api/profile-photos', (req, res) => profilePhotosController.listar(req, res));
  app.get('/api/profile-photos/:uid', (req, res) => profilePhotosController.obter(req, res));
  app.put(
    '/api/profile-photos/:uid',
    parseProfilePhoto,
    (req, res) => profilePhotosController.enviar(req, res),
  );
  app.delete('/api/profile-photos/:uid', (req, res) => profilePhotosController.remover(req, res));

  registrarCsat(app, banco, adminAuth);
  const validacao = new ValidacaoConhecimentoController(banco, adminAuth);
  app.get('/api/validacao/perguntas', validacao.executar('perguntas'));
  app.post('/api/validacao/perguntas', validacao.executar('adicionar'));
  app.post('/api/validacao/perguntas/:id/atualizar', validacao.executar('atualizarPergunta'));
  app.get('/api/validacao/indicadores', validacao.executar('indicadores'));
  app.get('/api/validacao/tentativas', validacao.executar('listar'));
  app.post('/api/validacao/tentativas', validacao.executar('iniciar'));
  app.post('/api/validacao/tentativas/:id/salvar', validacao.executar('salvar'));
  app.post('/api/validacao/tentativas/:id/concluir', validacao.executar('concluir'));
  app.post('/api/validacao/tentativas/:id/cancelar', validacao.executar('cancelar'));
  app.post('/api/validacao/tentativas/:id/assumir', validacao.executar('assumir'));
  app.post('/api/validacao/tentativas/:id/analise', validacao.executar('analisar'));
  const ocorrenciasController = new OcorrenciasController(banco, adminAuth, usuariosRepo);
  const gamificacaoController = new GamificacaoController(banco, adminAuth, usuariosRepo);
  const checklistController = new ChecklistController(banco, adminAuth, usuariosRepo);
  app.delete('/api/checklist/tarefas/:id/concluida', (req, res) => checklistController.excluirConcluida(req, res));
  app.delete('/api/gamificacao/pontos/:id/excedente', (req, res) => gamificacaoController.removerPontoExcedente(req, res));
  app.patch('/api/ocorrencias/:id/favorito', (req, res) => ocorrenciasController.definirFavorita(req, res));
  app.post('/api/ocorrencias/:id/atualizacoes', (req, res) => ocorrenciasController.adicionarAtualizacaoValidacao(req, res));
  app.patch('/api/ocorrencias/:id/validacao', (req, res) => ocorrenciasController.editarOcorrenciaValidacao(req, res));
  const indice = poolPostgres ? new IndiceSincronizacao(poolPostgres) : null;
  if (tarefasAutomaticas && banco && indice) {
    const tarefas = new SincronizarTarefasAutomaticas(banco, indice);
    const atualizar = () => tarefas.execute().catch(() => console.error('[Tarefas automáticas] Não foi possível atualizar as tarefas. Nova tentativa em um minuto.'));
    const timer = setInterval(atualizar, 60_000);
    timer.unref();
    // Pontos automáticos da Gamificação (Gol e Validação aprovada), ver server/GAMIFICACAO.md.
    const pontosAutomaticos = new LancarPontosAutomaticos(banco, indice);
    const lancarPontos = () => pontosAutomaticos.execute()
      .then(n => { if (n) console.log(`[Pontos automáticos] ${n} lançamento(s) criado(s).`); })
      .catch(() => console.error('[Pontos automáticos] Não foi possível lançar os pontos. Nova tentativa em cinco minutos.'));
    const timerPontos = setInterval(lancarPontos, 5 * 60_000);
    timerPontos.unref();
    app.locals.encerrarTarefasAutomaticas = () => { clearInterval(timer); clearInterval(timerPontos); indice.encerrar(); };
    void atualizar();
    void lancarPontos();

    // Toda sexta-feira às 19h (horário de Brasília), limpa as tarefas concluídas em massa.
    // Marcador em `integracoes/limpezaTarefasConcluidas` evita repetir no mesmo dia após reinícios.
    const dbLimpeza = banco;
    const limpeza = new LimparTarefasConcluidas(dbLimpeza);
    const verificarLimpezaSemanal = async () => {
      const agora = Date.now();
      const { dia, hora } = diaEHoraBrasilia(agora);
      if (dia !== 'Fri' || hora !== 19) return;
      const ref = dbLimpeza.doc('integracoes/limpezaTarefasConcluidas');
      const hoje = diaBrasiliaISO(agora);
      try {
        const snapshot = await ref.get();
        if (snapshot.data()?.ultimaExecucao === hoje) return;
        const removidas = await limpeza.execute(agora);
        await ref.set({ ultimaExecucao: hoje, executadoEm: agora, removidas }, { merge: true });
        console.log(`[Limpeza de tarefas] ${removidas} tarefa(s) concluída(s) removida(s) automaticamente (sexta 19h).`);
      } catch (erro) {
        console.error('[Limpeza de tarefas] Falha ao limpar tarefas concluídas:', erro instanceof Error ? erro.message : 'erro desconhecido');
      }
    };
    const timerLimpeza = setInterval(() => void verificarLimpezaSemanal(), 60_000);
    timerLimpeza.unref();
  }
  const sincronizacaoController = new SincronizacaoController(adminAuth, usuariosRepo, indice);
  app.get('/api/sincronizacao/:colecao', (req, res) => sincronizacaoController.listar(req, res));
  app.post('/api/sincronizacao/:colecao/documentos', (req, res) => sincronizacaoController.documentos(req, res));

  // Notificações push (celular e navegador): inscrição do aparelho e aviso de teste.
  // Ver server/NOTIFICACOES_PUSH.md.
  const notificacoesPush = criarNotificacoesPush(poolPostgres);
  const pushController = new PushController(notificacoesPush);
  app.get('/api/push/configuracao', autenticador.exigir(PERFIS_RADAR), (req, res) => pushController.configuracao(req, res));
  app.post('/api/push/inscricoes', autenticador.exigir(PERFIS_RADAR), (req, res) => pushController.inscrever(req, res));
  app.post('/api/push/inscricoes/remover', autenticador.exigir(PERFIS_RADAR), (req, res) => pushController.cancelar(req, res));
  app.post('/api/push/teste', autenticador.exigir(PERFIS_RADAR), (req, res) => pushController.testar(req, res));

  // Leitura e gravação dos dados das telas (antes feitas direto no Firestore pelo navegador).
  // Tarefa criada ou repassada para outra pessoa gera aviso push para ela.
  const dadosController = new DadosController(banco, adminAuth, notificacoesPush
    ? (ctx, alteracoes) => {
      const nome = typeof ctx.cadastro?.nome === 'string' ? ctx.cadastro.nome.trim() || null : null;
      notificacoesPush.disparar(avisosDeTarefas(alteracoes, ctx.uid, nome));
    }
    : null);
  app.post('/api/dados/gravar', (req, res) => dadosController.gravar(req, res));
  app.post('/api/dados/:colecao/consultar', (req, res) => dadosController.consultar(req, res));
  app.get('/api/dados/:colecao/:id', (req, res) => dadosController.ler(req, res));

  const iaController = new IaController();
  app.post('/api/ia/resumir', autenticador.exigir(PERFIS_RADAR), (req, res) => iaController.resumir(req, res));

  const centraisController = new CentraisController(usuariosRepo, adminAuth);
  app.get('/api/centrais/id-central', (req, res) => centraisController.buscarIdCentral(req, res));
  app.get('/api/centrais/dados', (req, res) => centraisController.buscarDados(req, res));

  return app;
}
