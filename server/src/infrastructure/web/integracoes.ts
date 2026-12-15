import type express from 'express';
import type pg from 'pg';
import type { BancoDocumentos } from '../../domain/interfaces/BancoDocumentos.js';
import type { IUsuariosRepository } from '../../domain/interfaces/IUsuariosRepository.js';
import { IntegracoesController } from '../../adapters/controllers/IntegracoesController.js';
import { AutenticadorRadar, PERFIS_RADAR } from '../../adapters/middlewares/autenticacaoRadar.js';
import { ApiIntegracoes } from '../../application/use-cases/ApiIntegracoes.js';
import { EntregarWebhooksIntegracao, type EnviadorWebhook } from '../../application/use-cases/EntregarWebhooksIntegracao.js';
import { GerenciarChavesIntegracao } from '../../application/use-cases/GerenciarChavesIntegracao.js';
import { MonitorarEventosIntegracao } from '../../application/use-cases/MonitorarEventosIntegracao.js';
import { IntegracoesRepository } from '../postgres/IntegracoesRepository.js';
import type { IndiceSincronizacao } from '../postgres/IndiceSincronizacao.js';

/** POST com tempo limite de 10 s, sem seguir redirecionamentos (evita reenviar o corpo a outro host). */
export const enviadorFetch: EnviadorWebhook = async (url, corpo, cabecalhos) => {
  const resposta = await fetch(url, {
    method: 'POST', body: corpo, headers: cabecalhos, redirect: 'manual', signal: AbortSignal.timeout(10_000),
  });
  await resposta.arrayBuffer().catch(() => undefined);
  return { status: resposta.status };
};

const SOMENTE_MASTER = ['master'] as const;
const RETENCAO_MS = 30 * 24 * 60 * 60_000;

interface DependenciasIntegracoes {
  banco: BancoDocumentos | null;
  pool: pg.Pool | null;
  indice: IndiceSincronizacao | null;
  usuarios: IUsuariosRepository | null;
  autenticador: AutenticadorRadar;
  /** Liga o monitor de eventos e a entrega dos webhooks (só no processo da API). */
  tarefasAutomaticas: boolean;
}

/**
 * API de integrações (ver server/INTEGRACOES.md). Devolve a função que para os timers.
 */
export function registrarIntegracoes(app: express.Express, dep: DependenciasIntegracoes): () => void {
  const repo = dep.pool ? new IntegracoesRepository(dep.pool) : null;
  const api = repo && dep.banco && dep.indice ? new ApiIntegracoes(dep.banco, dep.indice, repo) : null;
  const chaves = repo ? new GerenciarChavesIntegracao(repo, enviadorFetch) : null;
  const controller = new IntegracoesController(repo, api, chaves, dep.usuarios);

  // API pública (chave de API). A documentação em JSON é aberta: não expõe dados.
  app.get('/api/integracoes/v1', controller.documentacao);
  app.get('/api/integracoes/v1/centrais/:idCentral', controller.exigirChave('ocorrencias:ler'), controller.clientesDaCentral);
  app.get('/api/integracoes/v1/centrais/:idCentral/ocorrencias', controller.exigirChave('ocorrencias:ler'), controller.ocorrenciasDaCentral);
  app.get('/api/integracoes/v1/ocorrencias/:id', controller.exigirChave('ocorrencias:ler'), controller.ocorrencia);
  app.post('/api/integracoes/v1/ocorrencias/:id/atualizacoes', controller.exigirChave('ocorrencias:atualizar'), controller.adicionarAtualizacao);
  app.get('/api/integracoes/v1/eventos', controller.exigirChave('ocorrencias:ler'), controller.eventos);
  app.use('/api/integracoes/v1', controller.naoEncontrada);

  // Telas do Radar (login do Firebase).
  app.get('/api/integracoes/avisos', dep.autenticador.exigir(PERFIS_RADAR), controller.avisos);
  app.get('/api/integracoes/avisos/recentes', dep.autenticador.exigir(PERFIS_RADAR), controller.avisosRecentes);
  app.get('/api/integracoes/chaves', dep.autenticador.exigir(SOMENTE_MASTER), controller.listarChaves);
  app.post('/api/integracoes/chaves', dep.autenticador.exigir(SOMENTE_MASTER), controller.criarChave);
  app.patch('/api/integracoes/chaves/:id', dep.autenticador.exigir(SOMENTE_MASTER), controller.editarChave);
  app.delete('/api/integracoes/chaves/:id', dep.autenticador.exigir(SOMENTE_MASTER), controller.revogarChave);
  app.post('/api/integracoes/chaves/:id/testar-webhook', dep.autenticador.exigir(SOMENTE_MASTER), controller.testarWebhook);
  app.get('/api/integracoes/chaves/:id/entregas', dep.autenticador.exigir(SOMENTE_MASTER), controller.entregas);
  app.use('/api/integracoes', controller.erroCorpo);

  if (!dep.tarefasAutomaticas || !repo || !dep.indice) return () => undefined;

  const monitor = new MonitorarEventosIntegracao(dep.indice, repo);
  const entregas = new EntregarWebhooksIntegracao(repo, enviadorFetch);
  const monitorar = () => monitor.execute()
    .then(n => {
      if (n) console.log(`[Integrações] ${n} evento(s) da esteira na fila dos webhooks.`);
      return entregar();
    })
    .catch(() => console.error('[Integrações] Não foi possível verificar os eventos da esteira. Nova tentativa em um minuto.'));
  const entregar = () => entregas.execute()
    .catch(() => console.error('[Integrações] Não foi possível enviar os webhooks. Nova tentativa em 15 segundos.'));
  const limpar = () => repo.limparAntigos(Date.now() - RETENCAO_MS)
    .catch(() => console.error('[Integrações] Não foi possível limpar os eventos antigos.'));

  const timers = [
    setInterval(() => void monitorar(), 60_000),
    setInterval(() => void entregar(), 15_000),
    setInterval(() => void limpar(), 24 * 60 * 60_000),
  ];
  for (const t of timers) t.unref();
  void monitorar();
  void limpar();
  return () => { for (const t of timers) clearInterval(t); };
}
