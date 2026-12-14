import type { EventoIntegracao, RepositorioIntegracoes } from '../../domain/interfaces/RepositorioIntegracoes.js';
import { assinarWebhook, ESPERAS_REENVIO_MS, EVENTO_TESTE } from '../../domain/integracoes.js';

export interface RespostaWebhook { status: number }

/** POST com corpo JSON; rejeita em erro de rede ou tempo esgotado. */
export type EnviadorWebhook = (url: string, corpo: string, cabecalhos: Record<string, string>) => Promise<RespostaWebhook>;

export interface ResultadoEnvioWebhook {
  ok: boolean;
  statusHttp: number | null;
  erro: string | null;
}

/** Corpo enviado ao webhook (mesmo formato de GET /v1/eventos). */
export function corpoEvento(evento: Pick<EventoIntegracao, 'id' | 'tipo' | 'criadoEm' | 'idCentral' | 'dados'>) {
  return {
    id: `evt_${evento.id}`,
    tipo: evento.tipo,
    criadoEm: new Date(evento.criadoEm).toISOString(),
    idCentral: evento.idCentral,
    dados: evento.dados,
  };
}

export async function enviarWebhook(
  enviador: EnviadorWebhook, url: string, segredo: string, corpo: Record<string, unknown>, tentativa: number, agora = Date.now(),
): Promise<ResultadoEnvioWebhook> {
  const json = JSON.stringify(corpo);
  try {
    const resposta = await enviador(url, json, {
      'Content-Type': 'application/json; charset=utf-8',
      'User-Agent': 'Radar-Webhooks/1.0',
      'X-Radar-Evento': String(corpo.tipo ?? ''),
      'X-Radar-Entrega': String(corpo.id ?? ''),
      'X-Radar-Tentativa': String(tentativa),
      'X-Radar-Assinatura': assinarWebhook(segredo, json, Math.floor(agora / 1000)),
    });
    if (resposta.status >= 200 && resposta.status < 300) return { ok: true, statusHttp: resposta.status, erro: null };
    return { ok: false, statusHttp: resposta.status, erro: `O webhook respondeu HTTP ${resposta.status}.` };
  } catch (erro) {
    const nome = erro instanceof Error ? erro.name : '';
    return {
      ok: false,
      statusHttp: null,
      erro: nome === 'TimeoutError' || nome === 'AbortError'
        ? 'O webhook não respondeu em 10 segundos.'
        : 'Não foi possível conectar ao endereço do webhook.',
    };
  }
}

/**
 * Envia as entregas pendentes da fila (integracao_entregas). Falhas são reenviadas com espera
 * crescente (ESPERAS_REENVIO_MS); depois da última tentativa, a entrega fica como falha e o
 * sistema externo pode recuperá-la por GET /v1/eventos.
 */
export class EntregarWebhooksIntegracao {
  private executando = false;

  constructor(
    private readonly repo: RepositorioIntegracoes,
    private readonly enviador: EnviadorWebhook,
    private readonly agora: () => number = Date.now,
  ) {}

  /** Devolve quantas entregas foram concluídas com sucesso. */
  async execute(limite = 50): Promise<number> {
    if (this.executando) return 0;
    this.executando = true;
    let entregues = 0;
    try {
      // A reserva (2 min) cobre o envio com folga; se o processo cair, a entrega volta sozinha.
      const pendentes = await this.repo.reservarEntregas(limite, 2 * 60_000);
      for (const p of pendentes) {
        if (p.chaveInativa) {
          await this.repo.reagendarEntrega(p.eventoId, p.chaveId, null, 'Chave revogada ou sem webhook.', null);
          continue;
        }
        const tentativa = p.tentativas + 1;
        const r = await enviarWebhook(this.enviador, p.url, p.segredo, corpoEvento(p.evento), tentativa, this.agora());
        if (r.ok) {
          await this.repo.concluirEntrega(p.eventoId, p.chaveId, r.statusHttp);
          entregues++;
          continue;
        }
        const espera = ESPERAS_REENVIO_MS[p.tentativas];
        await this.repo.reagendarEntrega(p.eventoId, p.chaveId, r.statusHttp, r.erro ?? 'Falha no envio.', espera === undefined ? null : this.agora() + espera);
      }
      return entregues;
    } finally {
      this.executando = false;
    }
  }
}

/** Corpo do "Testar webhook" (não entra na fila). */
export function corpoEventoTeste(nomeChave: string, agora = Date.now()) {
  return {
    id: `evt_teste_${agora}`,
    tipo: EVENTO_TESTE,
    criadoEm: new Date(agora).toISOString(),
    idCentral: null,
    dados: { mensagem: `Teste do webhook da integração "${nomeChave}" enviado pelo Radar.` },
  };
}
