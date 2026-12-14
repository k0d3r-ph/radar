import { randomUUID } from 'node:crypto';
import type { RepositorioIntegracoes } from '../../domain/interfaces/RepositorioIntegracoes.js';
import {
  ehEscopoIntegracao, ehEventoIntegracao, ErroIntegracao, gerarChaveIntegracao, gerarSegredoWebhook, validarUrlWebhook,
  type EscopoIntegracao, type TipoEventoIntegracao,
} from '../../domain/integracoes.js';
import { corpoEventoTeste, enviarWebhook, type EnviadorWebhook } from './EntregarWebhooksIntegracao.js';

/** O que pode mudar numa chave já criada: permissões e webhook (a chave em si não muda). */
export interface ConfiguracaoChave {
  escopos: EscopoIntegracao[];
  webhookUrl: string | null;
  webhookEventos: TipoEventoIntegracao[];
}

export interface PedidoNovaChave extends ConfiguracaoChave {
  nome: string;
}

function lerConfiguracaoChave(c: Record<string, unknown>): ConfiguracaoChave {
  if (!Array.isArray(c.escopos) || !c.escopos.every(ehEscopoIntegracao) || !c.escopos.length) {
    throw new ErroIntegracao(400, 'escopos_invalidos', 'Escolha ao menos uma permissão para a chave.');
  }
  const webhookUrl = validarUrlWebhook(c.webhookUrl);
  const eventos = Array.isArray(c.webhookEventos) ? c.webhookEventos : [];
  if (!eventos.every(ehEventoIntegracao)) throw new ErroIntegracao(400, 'eventos_invalidos', 'Há um evento de webhook desconhecido na seleção.');
  if (webhookUrl && !eventos.length) throw new ErroIntegracao(400, 'eventos_obrigatorios', 'Escolha ao menos um evento para o webhook.');
  return {
    escopos: [...new Set(c.escopos)],
    webhookUrl,
    webhookEventos: webhookUrl ? [...new Set(eventos)] : [],
  };
}

export function lerPedidoNovaChave(corpo: unknown): PedidoNovaChave {
  const c = (corpo && typeof corpo === 'object' ? corpo : {}) as Record<string, unknown>;
  const nome = typeof c.nome === 'string' ? c.nome.trim() : '';
  if (!nome) throw new ErroIntegracao(400, 'nome_obrigatorio', 'Dê um nome à chave (ex.: "Sistema do CS").');
  if (nome.length > 80) throw new ErroIntegracao(400, 'nome_longo', 'O nome deve ter até 80 caracteres.');
  return { nome, ...lerConfiguracaoChave(c) };
}

export function lerPedidoEdicaoChave(corpo: unknown): ConfiguracaoChave {
  return lerConfiguracaoChave((corpo && typeof corpo === 'object' ? corpo : {}) as Record<string, unknown>);
}

/** Chaves de API das integrações. Só o Master usa (a rota exige o perfil). */
export class GerenciarChavesIntegracao {
  constructor(private readonly repo: RepositorioIntegracoes, private readonly enviador: EnviadorWebhook) {}

  listar() {
    return this.repo.listarChaves();
  }

  /** A chave e o segredo do webhook só aparecem nesta resposta; o banco guarda o hash da chave. */
  async criar(pedido: PedidoNovaChave, criador: { uid: string; nome: string }) {
    const { chave, hash, prefixo } = gerarChaveIntegracao();
    const webhookSegredo = pedido.webhookUrl ? gerarSegredoWebhook() : null;
    const id = randomUUID();
    await this.repo.criarChave({
      id, nome: pedido.nome, prefixo, hash, escopos: pedido.escopos,
      webhookUrl: pedido.webhookUrl, webhookSegredo, webhookEventos: pedido.webhookEventos,
      criadaPorUid: criador.uid, criadaPorNome: criador.nome,
    });
    return { id, chave, webhookSegredo };
  }

  /**
   * Troca permissões, URL e eventos do webhook de uma chave ativa. O segredo do webhook é mantido
   * ao trocar a URL; só é gerado (e devolvido, uma única vez) quando a chave passa a ter webhook.
   */
  async editar(id: string, pedido: ConfiguracaoChave) {
    const resultado = await this.repo.atualizarChave(id, { ...pedido, novoSegredo: gerarSegredoWebhook() });
    if (!resultado) throw new ErroIntegracao(404, 'chave_nao_encontrada', 'Chave não encontrada ou revogada. Atualize a lista.');
    return { webhookSegredo: resultado.segredoGerado };
  }

  async revogar(id: string, porNome: string) {
    if (!(await this.repo.revogarChave(id, porNome))) {
      throw new ErroIntegracao(404, 'chave_nao_encontrada', 'Chave não encontrada ou já revogada. Atualize a lista.');
    }
  }

  async testarWebhook(id: string) {
    const webhook = await this.repo.webhookDaChave(id);
    if (!webhook) throw new ErroIntegracao(404, 'sem_webhook', 'Esta chave não tem webhook ativo.');
    return enviarWebhook(this.enviador, webhook.url, webhook.segredo, corpoEventoTeste(webhook.nome), 1);
  }

  entregas(id: string) {
    return this.repo.listarEntregas(id, 30);
  }
}
