import type { Empresa, Ocorrencia } from "../types";
import { normalizarTelefoneWhatsApp, obterDestinatariosCliente } from "./telefone";

/**
 * Janela de exibição do aviso: depois de algumas horas sem ninguém marcar como contatado,
 * o aviso some por conta própria. Segue sendo pendência, mas não vale mais a pena empilhar
 * um follow-up que já perdeu a urgência.
 */
export const HORAS_AVISO_SUPORTE_TREINAMENTO = 24;

export interface AvisoSuporte<E> {
  ocorrencia: Ocorrencia;
  empresa: E;
}

/**
 * Dúvidas de Suporte ainda não acompanhadas pelo Treinamento, para clientes que estão na
 * esteira, inclusive suspensos. Ao concluir um atendimento de Suporte com cliente em
 * treinamento, o Treinamento precisa saber para sondar se a dúvida foi sanada.
 * Usado na Home e na tela Conversas; a mais recente vem primeiro.
 */
export function filtrarAvisosSuporte<
  E extends Pick<Empresa, "nomeEmpresa" | "isOngoing" | "isCancelled" | "exibirAvisosSuporte">,
>(historico: Ocorrencia[], empresas: E[], agora: number): AvisoSuporte<E>[] {
  const limite = agora - HORAS_AVISO_SUPORTE_TREINAMENTO * 60 * 60 * 1000;
  const empresasPorNome = new Map(
    empresas
      .filter((e) => !e.isOngoing && !e.isCancelled && e.exibirAvisosSuporte !== false)
      .map((e) => [e.nomeEmpresa.trim().toLowerCase(), e]),
  );
  return historico
    .filter(
      (o) =>
        o.departamento === "Suporte" &&
        o.tipo === "Dúvida" &&
        !o.avisoTreinamentoResolvidoPorId &&
        o.dataOcorrencia >= limite,
    )
    .flatMap((ocorrencia) => {
      const empresa = empresasPorNome.get(ocorrencia.empresa.trim().toLowerCase());
      return empresa ? [{ ocorrencia, empresa }] : [];
    })
    .sort((a, b) => b.ocorrencia.dataOcorrencia - a.ocorrencia.dataOcorrencia);
}

export interface ContatoAvisoSuporte {
  nome: string;
  /** Número normalizado para o WhatsApp (com DDI); vazio quando não há telefone válido. */
  telefone: string;
  /** "desk": quem falou com o Suporte, enviado pelo SSX Desk; "cadastro": primeiro contato do cliente no Radar. */
  origem: "desk" | "cadastro";
}

/**
 * Quem o Treinamento deve procurar: a pessoa que falou com o Suporte (nome e número vindos
 * do SSX Desk) ou, nas importações antigas sem esses dados, o primeiro contato do cadastro.
 */
export function contatoDoAvisoSuporte(
  ocorrencia: Pick<Ocorrencia, "ssxDesk">,
  empresa: Pick<Empresa, "contatos" | "contato" | "telefone">,
): ContatoAvisoSuporte | null {
  const nomeDesk = ocorrencia.ssxDesk?.customerName?.trim() ?? "";
  const telefoneDesk = normalizarTelefoneWhatsApp(ocorrencia.ssxDesk?.customerPhone);
  if (telefoneDesk) return { nome: nomeDesk || "Contato do Suporte", telefone: telefoneDesk, origem: "desk" };
  const cadastro = obterDestinatariosCliente(empresa)[0];
  if (cadastro) return { ...cadastro, origem: "cadastro" };
  return nomeDesk ? { nome: nomeDesk, telefone: "", origem: "desk" } : null;
}
