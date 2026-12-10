import type { InscricaoPush, NotificacaoPush } from '../notificacoesPush.js';

export interface InscricaoPushRegistro extends InscricaoPush {
  uid: string;
}

export interface ChavesVapid {
  publica: string;
  privada: string;
}

/** Aparelhos inscritos para receber notificações push e as chaves VAPID do servidor. */
export interface RepositorioPush {
  /** Grava ou atualiza o aparelho; o mesmo endpoint passa para o uid informado. */
  salvar(uid: string, inscricao: InscricaoPush, aparelho: string | null): Promise<void>;
  /** Remove o aparelho, só se ele for do uid informado. Retorna se havia algo a remover. */
  remover(uid: string, endpoint: string): Promise<boolean>;
  /** Remove aparelhos que o serviço de push informou que não existem mais. */
  removerEndpoints(endpoints: string[]): Promise<void>;
  listarPorUids(uids: string[]): Promise<InscricaoPushRegistro[]>;
  contarPorUid(uid: string): Promise<number>;
  marcarEnvio(endpoints: string[]): Promise<void>;
  /** Devolve as chaves gravadas ou grava as geradas (o primeiro processo a gravar vence). */
  obterOuCriarChaves(gerar: () => ChavesVapid): Promise<ChavesVapid>;
}

export type ResultadoEnvioPush = 'enviado' | 'expirado' | 'falhou';

/** Serviço que entrega a notificação a um aparelho (Web Push com VAPID em produção). */
export interface EnviadorPush {
  enviar(inscricao: InscricaoPush, notificacao: NotificacaoPush, chaves: ChavesVapid): Promise<ResultadoEnvioPush>;
  gerarChaves(): ChavesVapid;
}
