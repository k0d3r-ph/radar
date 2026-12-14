import type { RepositorioIntegracoes } from '../../domain/interfaces/RepositorioIntegracoes.js';
import {
  clientePublico, detectarEventos, normalizarIdCentral, situacaoCliente, situacoesIguais,
  type SituacaoCliente,
} from '../../domain/integracoes.js';

/** Fonte dos clientes: o índice incremental já em memória (IndiceSincronizacao). */
export interface FonteClientes {
  dados(colecao: 'empresas'): Promise<Record<string, unknown>[]>;
}

/**
 * Compara a situação de cada cliente com a última gravada e transforma as mudanças em eventos
 * de webhook (suspensão, churn, cancelamento...). Roda a cada minuto no processo da API.
 *
 * - Cliente visto pela primeira vez (inclusive na primeira execução após a implantação) só tem a
 *   situação gravada, sem evento: não dispara uma avalanche de "suspenso" para quem já estava.
 * - A situação fica em memória depois da primeira leitura; o banco só é gravado quando muda.
 */
export class MonitorarEventosIntegracao {
  private executando = false;
  private conhecidas: Map<string, SituacaoCliente> | null = null;

  constructor(private readonly fonte: FonteClientes, private readonly repo: RepositorioIntegracoes) {}

  /** Devolve quantos eventos foram criados. */
  async execute(): Promise<number> {
    if (this.executando) return 0;
    this.executando = true;
    try {
      const empresas = await this.fonte.dados('empresas');
      if (!this.conhecidas) this.conhecidas = await this.repo.lerSituacoes();
      const conhecidas = this.conhecidas;
      const novas: [string, SituacaoCliente][] = [];
      const vistas = new Set<string>();
      let criados = 0;

      for (const empresa of empresas) {
        const id = String(empresa.id ?? '');
        if (!id) continue;
        vistas.add(id);
        const atual = situacaoCliente(empresa);
        const anterior = conhecidas.get(id);
        if (!anterior) { novas.push([id, atual]); continue; }
        if (situacoesIguais(anterior, atual)) continue;
        const tipos = detectarEventos(anterior, atual);
        const idCentral = normalizarIdCentral(empresa.idCentral) || null;
        const cliente = clientePublico(empresa);
        await this.repo.registrarSituacao(id, atual, tipos.map(tipo => ({ tipo, empresaId: id, idCentral, dados: { cliente } })));
        conhecidas.set(id, atual);
        criados += tipos.length;
      }

      if (novas.length) {
        await this.repo.semearSituacoes(novas);
        for (const [id, s] of novas) conhecidas.set(id, s);
      }
      const removidas = [...conhecidas.keys()].filter(id => !vistas.has(id));
      if (removidas.length) {
        await this.repo.removerSituacoes(removidas);
        for (const id of removidas) conhecidas.delete(id);
      }
      return criados;
    } catch (erro) {
      // Na dúvida sobre o que foi gravado, relê do banco na próxima execução.
      this.conhecidas = null;
      throw erro;
    } finally {
      this.executando = false;
    }
  }
}
