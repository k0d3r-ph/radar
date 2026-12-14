import { createHash } from 'node:crypto';
import type { BancoDocumentos } from '../../domain/interfaces/BancoDocumentos.js';
import type { IndiceSincronizacao } from '../../infrastructure/postgres/IndiceSincronizacao.js';
import { encontrarResponsavel } from '../../domain/acompanhamentoEsteira.js';
import {
  avaliarGolCliente, DOC_CONFIG_PONTUACAO, PRAZO_DIAS_GOL, lerConfigPontuacao, montarAcoesPontuacao,
  type ClienteGol, type OcorrenciaGol, type TipoAcaoAutomatica,
} from '../../domain/pontuacaoGamificacao.js';

/** Controle dos eventos já pontuados: `lancados[chave] = id do lançamento`. Sobrevive à exclusão do lançamento. */
const REF_CONTROLE = 'integracoes/pontosAutomaticos';

interface EventoPontuavel {
  /** Uma por cliente e motivo: o mesmo Gol ou a mesma aprovação nunca pontua duas vezes. */
  chave: string;
  tipo: TipoAcaoAutomatica;
  instante: number;
  empresa: string;
  treinador: { uid: string; nome: string };
  descricao: string;
}

type IndiceDados = Pick<IndiceSincronizacao, 'dados'>;

/**
 * Lança na Gamificação os pontos de Gol (no prazo / fora do prazo) e da Validação do
 * conhecimento aprovada (≥ 80%, em qualquer tentativa; uma vez por cliente). Só pontua
 * ações com valor definido pelo Master e eventos a partir da vigência configurada.
 */
export class LancarPontosAutomaticos {
  private executando = false;
  private repetir = false;
  private usuarios: { uid: string; nome: string }[] = [];
  private usuariosExpiram = 0;
  private avisos = new Set<string>();
  constructor(private readonly db: BancoDocumentos, private readonly indice: IndiceDados) {}

  async execute(agora = Date.now()): Promise<number> {
    // Pedido durante uma rodada (ex.: validação concluída agora): roda de novo ao terminar,
    // para não esperar a próxima rodada periódica.
    if (this.executando) { this.repetir = true; return 0; }
    this.executando = true;
    try {
      const config = lerConfigPontuacao((await this.db.doc(`configuracoes/${DOC_CONFIG_PONTUACAO}`).get()).data());
      const acoes = new Map(montarAcoesPontuacao(config).filter(a => a.automatica).map(a => [a.tipo, a]));
      const ativa = (tipo: TipoAcaoAutomatica, instante: number) => {
        const acao = acoes.get(tipo);
        return !!acao && acao.pontos !== null && acao.pontos !== 0 && !!acao.vigenteDesde && instante >= acao.vigenteDesde && instante <= agora;
      };
      if (![...acoes.values()].some(a => a.pontos !== null && a.pontos !== 0 && a.vigenteDesde)) return 0;

      const controle = (await this.db.doc(REF_CONTROLE).get()).data() ?? {};
      const lancados = (controle.lancados && typeof controle.lancados === 'object' ? controle.lancados : {}) as Record<string, string>;
      const eventos = (await this.listarEventos(agora)).filter(e => ativa(e.tipo, e.instante) && !lancados[e.chave]);

      let criados = 0;
      for (const evento of eventos) {
        const pontos = acoes.get(evento.tipo)!.pontos!;
        const id = `auto-${createHash('sha256').update(evento.chave).digest('hex').slice(0, 40)}`;
        const criou = await this.db.runTransaction(async tx => {
          const refControle = this.db.doc(REF_CONTROLE);
          const atual = (await tx.get(refControle)).data() ?? {};
          const mapa = (atual.lancados && typeof atual.lancados === 'object' ? atual.lancados : {}) as Record<string, string>;
          if (mapa[evento.chave]) return false;
          tx.set(this.db.collection('gamificacao_pontos').doc(id), {
            treinadorId: evento.treinador.uid, treinadorNome: evento.treinador.nome, tipoAcao: evento.tipo, pontos,
            descricao: evento.descricao, criadoPorId: 'sistema', criadoPorNome: 'Radar', automatico: true,
            treinamentoEmpresa: evento.empresa, dataLancamento: evento.instante, updatedAt: agora,
          });
          tx.set(refControle, { lancados: { ...mapa, [evento.chave]: id }, updatedAt: agora }, { merge: true });
          return true;
        });
        if (criou) criados++;
      }
      return criados;
    } finally {
      this.executando = false;
      if (this.repetir) {
        this.repetir = false;
        this.execute()
          .then(n => { if (n) console.log(`[Pontos automáticos] ${n} lançamento(s) criado(s).`); })
          .catch(() => console.error('[Pontos automáticos] Não foi possível lançar os pontos. Nova tentativa na próxima rodada.'));
      }
    }
  }

  private async listarEventos(agora: number): Promise<EventoPontuavel[]> {
    const [empresas, ocorrencias, tentativas] = await Promise.all([
      this.indice.dados('empresas'), this.indice.dados('ocorrencias'), this.indice.dados('validacao_tentativas'),
    ]);
    if (agora >= this.usuariosExpiram) {
      this.usuarios = (await this.db.collection('usuarios').get()).docs
        .filter(d => !d.data().inativo && ['master', 'treinador'].includes(d.data().role))
        .map(d => ({ uid: d.id, nome: String(d.data().nome || '') }));
      this.usuariosExpiram = agora + 3_600_000;
    }
    const eventos: EventoPontuavel[] = [];
    const ocorrenciasGol = (ocorrencias as unknown as OcorrenciaGol[]).filter(o => o.tipo === 'Gol');

    for (const e of empresas) {
      const empresa = e as unknown as ClienteGol & { responsavel?: string };
      const gol = avaliarGolCliente(empresa, ocorrenciasGol);
      if (!gol) continue;
      const { treinador, ambiguo } = encontrarResponsavel(empresa.responsavel, this.usuarios);
      if (!treinador) {
        const aviso = `${e.id}:${empresa.responsavel || ''}`;
        if (!this.avisos.has(aviso)) {
          this.avisos.add(aviso);
          console.warn(`[Pontos automáticos] Cliente ${e.id}: ${ambiguo ? 'mais de um treinador com o mesmo primeiro nome do responsável' : 'responsável não corresponde a um treinador ativo'}. Ponto do Gol não lançado.`);
        }
        continue;
      }
      eventos.push({
        chave: `gol:${e.id}`, tipo: gol.noPrazo ? 'gol_no_prazo' : 'gol_fora_prazo', instante: gol.instante,
        empresa: empresa.nomeEmpresa, treinador,
        descricao: `Empresa: ${empresa.nomeEmpresa} | Gol ${gol.noPrazo ? 'no prazo' : 'fora do prazo'} (prazo de ${PRAZO_DIAS_GOL} dias da entrada)`,
      });
    }

    // Primeira aprovação de cada cliente (qualquer tentativa), para quem aplicou a validação.
    const aprovadas = (tentativas as Record<string, unknown>[])
      .filter(t => t.status === 'concluida' && t.aprovada === true && typeof t.concluidaEm === 'number' && t.empresaId && t.treinadorId)
      .sort((a, b) => (a.concluidaEm as number) - (b.concluidaEm as number));
    const vistos = new Set<string>();
    for (const t of aprovadas) {
      const empresaId = String(t.empresaId);
      if (vistos.has(empresaId)) continue;
      vistos.add(empresaId);
      const percentual = typeof t.percentual === 'number' ? ` com ${Math.round(t.percentual)}%` : '';
      eventos.push({
        chave: `validacao:${empresaId}`, tipo: 'validacao_aprovada', instante: t.concluidaEm as number,
        empresa: String(t.empresa || ''), treinador: { uid: String(t.treinadorId), nome: String(t.treinadorNome || 'Treinador') },
        descricao: `Empresa: ${String(t.empresa || '')} | Validação do conhecimento aprovada${percentual} (tentativa ${Number(t.numero) || 1})`,
      });
    }
    return eventos;
  }
}
