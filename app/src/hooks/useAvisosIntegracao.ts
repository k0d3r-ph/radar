import { createContext, useContext } from "react";
import type { AvisoIntegracao } from "../services/integracoes";

export type EstadoListaAvisos = "carregando" | "pronto" | "erro";

export interface AvisosIntegracaoContextType {
  /** Atualizações mais recentes ainda não marcadas como ciente (nem abertas), da mais nova para a mais antiga. */
  recentes: AvisoIntegracao[];
  estado: EstadoListaAvisos;
  naoLidos: number;
  /** Id até o qual a lista já foi vista (os maiores são "novos"). */
  lidoAte: number | null;
  /** O Master vê todas as ocorrências; os demais, só as suas. */
  todasAsOcorrencias: boolean;
  podeAbrir: boolean;
  /** O sino só existe para quem acompanha ocorrências (não para o perfil Painel). */
  ativo: boolean;
  marcarComoLidos: () => void;
  /** "Estou ciente": tira os avisos da lista e do contador, sem abrir a ocorrência. */
  marcarCiente: (ids: number[]) => void;
  recarregar: () => void;
  /** Abre no Histórico e também marca o aviso como ciente. */
  abrirOcorrencia: (aviso: AvisoIntegracao) => void;
}

export const AvisosIntegracaoContext = createContext<AvisosIntegracaoContextType | undefined>(undefined);

/** Lista e contador do sino de notificações (ver AvisosIntegracaoProvider). */
export const useAvisosIntegracao = () => {
  const context = useContext(AvisosIntegracaoContext);
  if (context === undefined) {
    throw new Error("useAvisosIntegracao deve ser utilizado dentro de um AvisosIntegracaoProvider");
  }
  return context;
};
