import type { Ocorrencia } from "../types";
import { salvarOcorrencia } from "./ocorrencias";

/**
 * Ações sobre o aviso "cliente em treinamento contatou o Suporte" (Home e Conversas).
 * Cada uma grava na ocorrência e devolve os campos alterados, para a tela atualizar o
 * estado local sem esperar a próxima sincronização.
 */

/** Tira o aviso da lista: o Treinamento já acompanhou o cliente. */
export async function marcarAvisoSuporteContatado(
  ocorrenciaId: string,
  uid: string,
): Promise<Partial<Ocorrencia>> {
  const alteracao = {
    avisoTreinamentoResolvidoPorId: uid,
    avisoTreinamentoResolvidoEm: Date.now(),
  };
  await salvarOcorrencia({ id: ocorrenciaId, ...alteracao } as Ocorrencia);
  return alteracao;
}

/**
 * Registra (ou desfaz, com `realizado = false`) que houve tentativa de contato e o cliente
 * ainda não respondeu. O aviso continua na lista.
 */
export async function marcarAvisoSuporteContatoRealizado(
  ocorrenciaId: string,
  uid: string,
  realizado: boolean,
): Promise<Partial<Ocorrencia>> {
  const alteracao = {
    avisoTreinamentoContatoRealizadoPorId: realizado ? uid : null,
    avisoTreinamentoContatoRealizadoEm: realizado ? Date.now() : null,
  };
  await salvarOcorrencia({ id: ocorrenciaId, ...alteracao } as Ocorrencia);
  return alteracao;
}
