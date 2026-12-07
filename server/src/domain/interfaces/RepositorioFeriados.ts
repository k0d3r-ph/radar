import type { AjusteFeriadoNacional, CalendarioFeriados, FeriadoProprio } from '../feriados.js';

/** Calendário de feriados da equipe (migração 13): feriados próprios e ajustes nos nacionais. */
export interface RepositorioFeriados {
  carregar(): Promise<CalendarioFeriados>;
  contarProprios(): Promise<number>;
  criarProprio(dados: Omit<FeriadoProprio, 'id'>, porNome: string | null): Promise<FeriadoProprio>;
  /** `null` quando o feriado não existe (foi excluído). */
  atualizarProprio(id: string, dados: Omit<FeriadoProprio, 'id'>, porNome: string | null): Promise<FeriadoProprio | null>;
  /** `false` quando já não existia. */
  excluirProprio(id: string): Promise<boolean>;
  /** Grava (ou substitui) o ajuste do feriado nacional para o ano, ou para todos (`ano` nulo). */
  salvarAjuste(ajuste: AjusteFeriadoNacional, porNome: string | null): Promise<void>;
  /** Remove os ajustes do feriado nacional nos anos indicados (`null` = o de todos os anos). */
  removerAjustes(codigo: string, anos: (number | null)[]): Promise<void>;
}
