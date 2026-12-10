import type { BancoDocumentos } from '../../domain/interfaces/BancoDocumentos.js';

export class TransferenciaOcorrenciaError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

/** Perfis que podem constar como responsável de uma ocorrência. */
const PERFIS_RESPONSAVEL = ['master', 'treinador', 'cs', 'suporte'];
/** Perfis que pontuam na gamificação (mesma regra da edição da Validação do conhecimento). */
const PERFIS_GAMIFICACAO = ['master', 'treinador'];

const idValido = (valor: unknown): valor is string => typeof valor === 'string' && /^[a-zA-Z0-9_-]+$/.test(valor);

/** Mesma padronização de `app/src/utils/formatarNome.ts`, usada ao gravar o responsável no Histórico. */
export function formatarNomeResponsavel(nome: string): string {
  if (nome.includes('@')) return nome.trim();
  const preposicoes = ['de', 'da', 'do', 'dos', 'das', 'e'];
  return nome.trim().split(/\s+/).map((palavra, i) => {
    const minuscula = palavra.toLowerCase();
    return preposicoes.includes(minuscula) && i > 0 ? minuscula : palavra.charAt(0).toUpperCase() + palavra.slice(1).toLowerCase();
  }).join(' ');
}

const normalizar = (nome: unknown) => typeof nome === 'string' ? formatarNomeResponsavel(nome).toLowerCase() : '';

export interface PedidoTransferenciaOcorrencia {
  destinoUid: string;
  /** `updatedAt` visto na tela; diferente do atual indica alteração concorrente. */
  updatedAtEsperado?: number;
}

export function lerPedidoTransferencia(corpo: unknown): PedidoTransferenciaOcorrencia {
  const c = (corpo && typeof corpo === 'object' ? corpo : {}) as Record<string, unknown>;
  if (!idValido(c.destinoUid)) throw new TransferenciaOcorrenciaError(400, 'Selecione para quem a ocorrência será transferida.');
  if (c.updatedAtEsperado !== undefined && (typeof c.updatedAtEsperado !== 'number' || !Number.isFinite(c.updatedAtEsperado))) {
    throw new TransferenciaOcorrenciaError(400, 'Versão da ocorrência inválida.');
  }
  return { destinoUid: c.destinoUid, updatedAtEsperado: c.updatedAtEsperado as number | undefined };
}

export interface ResultadoTransferencia {
  responsavel: string;
  atualizacoes: { descricao: string; updatedAt: number; responsavel?: string }[];
  updatedAt: number;
  /** O lançamento de pontos vinculado também mudou de dono. */
  pontosTransferidos: boolean;
}

/**
 * Transferência, pelo Master, de uma ocorrência para outro usuário. O lançamento de
 * gamificação vinculado à ocorrência (`gamificacaoPontoId`, ex.: "Treinamento realizado")
 * acompanha o novo responsável na mesma transação, para os dois nunca divergirem.
 *
 * Não mexe no desconto por contato do Suporte (`gamificacaoDescontoPontoId`): ele é do
 * treinador responsável pelo cliente, não de quem registrou a ocorrência.
 */
export class TransferirOcorrencia {
  constructor(private readonly db: BancoDocumentos) {}

  async execute(id: string, pedido: PedidoTransferenciaOcorrencia, role: string, editor: string): Promise<ResultadoTransferencia> {
    if (role !== 'master') throw new TransferenciaOcorrenciaError(403, 'Apenas masters podem transferir ocorrências.');
    if (!idValido(id)) throw new TransferenciaOcorrenciaError(400, 'Informe a ocorrência a transferir.');
    const ref = this.db.collection('ocorrencias').doc(id);
    const destinoRef = this.db.collection('usuarios').doc(pedido.destinoUid);

    return this.db.runTransaction(async tx => {
      const [snapshot, destino] = await Promise.all([tx.get(ref), tx.get(destinoRef)]);
      if (!snapshot.exists) throw new TransferenciaOcorrenciaError(404, 'Ocorrência não encontrada. Atualize a tela.');
      const ocorrencia = snapshot.data()!;
      if (pedido.updatedAtEsperado !== undefined && typeof ocorrencia.updatedAt === 'number' && ocorrencia.updatedAt !== pedido.updatedAtEsperado) {
        throw new TransferenciaOcorrenciaError(409, 'Esta ocorrência foi alterada por outra pessoa. Atualize a tela e tente novamente.');
      }
      const usuario = destino.exists ? destino.data()! : null;
      if (!usuario || usuario.inativo === true || !PERFIS_RESPONSAVEL.includes(String(usuario.role ?? ''))) {
        throw new TransferenciaOcorrenciaError(400, 'Escolha um usuário ativo do Radar (Master, Treinador, CS ou Suporte).');
      }
      const nomeDestino = formatarNomeResponsavel(
        typeof usuario.nome === 'string' && usuario.nome.trim() ? usuario.nome : String(usuario.email ?? ''),
      );
      if (!nomeDestino) throw new TransferenciaOcorrenciaError(400, 'O usuário escolhido não tem nome cadastrado. Corrija o cadastro em Usuários.');
      const nomeAnterior = typeof ocorrencia.responsavel === 'string' ? formatarNomeResponsavel(ocorrencia.responsavel) : '';
      if (normalizar(ocorrencia.responsavel) === nomeDestino.toLowerCase()) {
        throw new TransferenciaOcorrenciaError(409, `${nomeDestino} já é o responsável por esta ocorrência.`);
      }

      // Todas as leituras antes de qualquer escrita, como a transação exige.
      const pontoRef = idValido(ocorrencia.gamificacaoPontoId)
        ? this.db.collection('gamificacao_pontos').doc(ocorrencia.gamificacaoPontoId) : null;
      const ponto = pontoRef ? await tx.get(pontoRef) : null;
      const temPonto = !!pontoRef && !!ponto?.exists;
      if (temPonto && !PERFIS_GAMIFICACAO.includes(String(usuario.role))) {
        throw new TransferenciaOcorrenciaError(400, 'Esta ocorrência tem pontos de gamificação. Transfira para um Treinador ou Master.');
      }

      const agora = Date.now();
      const atualizacoes = Array.isArray(ocorrencia.atualizacoes) ? ocorrencia.atualizacoes : [];
      const novasAtualizacoes = [...atualizacoes, {
        descricao: `Ocorrência transferida pelo Master: responsável (${nomeAnterior || 'não informado'} → ${nomeDestino})`
          + `${temPonto ? '; pontos da gamificação transferidos junto' : ''}.`,
        updatedAt: agora,
        responsavel: editor,
      }];
      tx.update(ref, { responsavel: nomeDestino, atualizacoes: novasAtualizacoes, updatedAt: agora });
      if (temPonto) tx.update(pontoRef!, { treinadorId: pedido.destinoUid, treinadorNome: nomeDestino, updatedAt: agora });
      return { responsavel: nomeDestino, atualizacoes: novasAtualizacoes, updatedAt: agora, pontosTransferidos: temPonto };
    });
  }
}
