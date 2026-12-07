import type { DadosMensagemAutomatica, MensagemAutomatica } from '../mensagensAutomaticas.js';

/** Mensagens automáticas do chat e o controle de envio por contato (migração 12). */
export interface RepositorioMensagensAutomaticas {
  listar(): Promise<MensagemAutomatica[]>;
  criar(dados: DadosMensagemAutomatica, porNome: string | null): Promise<MensagemAutomatica>;
  /** `null` quando a mensagem não existe (foi excluída). */
  atualizar(id: string, dados: DadosMensagemAutomatica, porNome: string | null): Promise<MensagemAutomatica | null>;
  /** `false` quando já não existia. */
  excluir(id: string): Promise<boolean>;
  /**
   * Reserva o envio para o contato: grava `agora` se nunca enviou ou se o último envio foi
   * antes de `naoAntesDe`. Atômico; `false` quando outro envio dentro do intervalo já existe.
   */
  reservarEnvio(conversaId: string, mensagemId: string, agora: number, naoAntesDe: number): Promise<boolean>;
  /** Desfaz a reserva de `agora` quando o envio falhou (a próxima mensagem do contato tenta de novo). */
  liberarEnvio(conversaId: string, mensagemId: string, agora: number): Promise<void>;
  /** Hora (ms) da última mensagem enviada pelo número do Radar nesta conversa, ou `null`. */
  ultimaMensagemDaEquipe(conversaId: string): Promise<number | null>;
}
