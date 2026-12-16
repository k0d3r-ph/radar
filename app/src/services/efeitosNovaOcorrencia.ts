import type { Empresa, Ocorrencia } from "../types";
import type { UsuarioDocument } from "./auth";
import { aplicarReducaoScoreEmpresa, isEmpresaInterna } from "./empresas";
import { salvarLancamentoPonto } from "./gamificacao";
import { salvarOcorrencia } from "./ocorrencias";
import { estaDentroDoExpediente } from "../utils/expediente";
import { formatarNome } from "../utils/formatarNome";
import {
  DIAS_REDUCAO_SCORE_GAP_AGENDA,
  DIAS_REDUCAO_SCORE_SUPORTE,
  DIAS_REDUCAO_SCORE_TREINAMENTO,
  LIMITE_DIAS_GAP_AGENDA,
  MOTIVO_REDUCAO_SCORE_GAP_AGENDA,
  MOTIVO_REDUCAO_SCORE_SUPORTE,
  MOTIVO_REDUCAO_SCORE_TREINAMENTO,
  VALOR_REDUCAO_SCORE_GAP_AGENDA,
  VALOR_REDUCAO_SCORE_SUPORTE,
  VALOR_REDUCAO_SCORE_TREINAMENTO,
  criarAjusteTemporarioScore,
} from "../utils/score";

/**
 * Efeitos de uma ocorrência recém-criada sobre o score do cliente e a gamificação, usados
 * pelo Histórico e pela tela Conversas (resumo do atendimento) para as duas aplicarem as
 * mesmas regras. Todos são "best-effort": a ocorrência já está salva quando rodam.
 */

function normalizar(texto: string): string {
  return texto.trim().toLowerCase().replace(/&amp;/g, "&").replace(/\s+/g, " ");
}

const TIPOS_AGENDA = new Set(["Treinamento", "Informativa", "Checkpoint"]);

export interface NovaOcorrenciaSalva {
  id: string;
  empresa: string;
  tipo: string;
  departamento: string;
  /** Data da ocorrência (ms); 0 quando não foi informada. */
  dataOcorrencia: number;
  /** Nome de quem registrou (vai nas ocorrências automáticas de "Mudança de score"). */
  responsavel: string;
}

async function registrarMudancaScore(ocorrencia: NovaOcorrenciaSalva, descricao: string) {
  await salvarOcorrencia({
    empresa: ocorrencia.empresa,
    tipo: "Mudança de score",
    descricao,
    responsavel: ocorrencia.responsavel,
    departamento: ocorrencia.departamento || "CS",
    dataOcorrencia: 0,
  });
}

const REGRA_REDUCAO_DUVIDA: Record<string, { motivo: string; valor: number; dias: number } | undefined> = {
  Suporte: { motivo: MOTIVO_REDUCAO_SCORE_SUPORTE, valor: VALOR_REDUCAO_SCORE_SUPORTE, dias: DIAS_REDUCAO_SCORE_SUPORTE },
  Treinamento: { motivo: MOTIVO_REDUCAO_SCORE_TREINAMENTO, valor: VALOR_REDUCAO_SCORE_TREINAMENTO, dias: DIAS_REDUCAO_SCORE_TREINAMENTO },
};

export type ResultadoReducaoDuvida = "aplicada" | "vencida" | "nao_se_aplica";

/**
 * Redução de score por uma dúvida com o Suporte ou o Treinamento. Na criação, a validade
 * conta a partir de agora; na reclassificação de outro tipo para Dúvida, `criadoEm` é a
 * data do contato, e uma dúvida cujo prazo já passou não reduz mais nada ("vencida").
 * Idempotente pela ocorrência (ver `aplicarReducaoScoreEmpresa`). Erros são repassados.
 */
export async function aplicarReducaoDuvida(
  ocorrencia: NovaOcorrenciaSalva,
  empresa: Empresa,
  criadoEm: number = Date.now(),
): Promise<ResultadoReducaoDuvida> {
  const regra = REGRA_REDUCAO_DUVIDA[ocorrencia.departamento];
  if (ocorrencia.tipo !== "Dúvida" || !regra || isEmpresaInterna(empresa)) return "nao_se_aplica";
  const ajuste = criarAjusteTemporarioScore(regra.motivo, regra.valor, regra.dias, ocorrencia.id, criadoEm);
  if (ajuste.expiraEm <= Date.now()) return "vencida";
  if (!empresa.id) throw new Error("Cliente sem identificador.");
  const quedaParaSafety = await aplicarReducaoScoreEmpresa(
    empresa.id,
    ajuste,
    `dúvida registrada com o ${ocorrencia.departamento} reduziu o score em ${regra.valor} ponto por ${regra.dias} dias.`,
  );
  if (quedaParaSafety) await registrarMudancaScore(ocorrencia, quedaParaSafety);
  return "aplicada";
}

/**
 * Reduções temporárias de score ao criar a ocorrência:
 * - dúvida com o Suporte ou com o Treinamento (o cliente voltou a precisar de ajuda);
 * - intervalo maior que o limite entre a última agenda (Treinamento, Informativa ou
 *   Checkpoint) e esta.
 * Devolve os avisos para a tela mostrar quando uma redução não pôde ser gravada.
 */
export async function aplicarReducoesScoreNovaOcorrencia(
  ocorrencia: NovaOcorrenciaSalva,
  empresa: Empresa,
  /** Ocorrências já carregadas (de todos os clientes); esta, se estiver na lista, é ignorada. */
  historico: Ocorrencia[],
): Promise<string[]> {
  const avisos: string[] = [];
  if (isEmpresaInterna(empresa)) return avisos;

  if (ocorrencia.tipo === "Dúvida") {
    try {
      await aplicarReducaoDuvida(ocorrencia, empresa);
    } catch (error) {
      console.error("Erro ao aplicar redução temporária de score:", error);
      avisos.push("Ocorrência salva, mas não foi possível atualizar a redução de score. Confira o score do cliente.");
    }
  }

  if (TIPOS_AGENDA.has(ocorrencia.tipo)) {
    const agendaAnterior = historico
      .filter(
        (o) =>
          o.id !== ocorrencia.id &&
          normalizar(o.empresa) === normalizar(ocorrencia.empresa) &&
          TIPOS_AGENDA.has(o.tipo),
      )
      .sort((a, b) => b.dataOcorrencia - a.dataOcorrencia)[0];
    if (agendaAnterior) {
      const diffDias = (ocorrencia.dataOcorrencia - agendaAnterior.dataOcorrencia) / (24 * 60 * 60 * 1000);
      if (diffDias > LIMITE_DIAS_GAP_AGENDA) {
        try {
          if (!empresa.id) throw new Error("Cliente sem identificador.");
          const quedaParaSafety = await aplicarReducaoScoreEmpresa(
            empresa.id,
            criarAjusteTemporarioScore(
              MOTIVO_REDUCAO_SCORE_GAP_AGENDA,
              VALOR_REDUCAO_SCORE_GAP_AGENDA,
              DIAS_REDUCAO_SCORE_GAP_AGENDA,
              ocorrencia.id,
            ),
            `intervalo de ${Math.floor(diffDias)} dias entre agendas reduziu o score em ${VALOR_REDUCAO_SCORE_GAP_AGENDA} ponto por ${DIAS_REDUCAO_SCORE_GAP_AGENDA} dias.`,
          );
          if (quedaParaSafety) await registrarMudancaScore(ocorrencia, quedaParaSafety);
        } catch (error) {
          console.error("Erro ao aplicar redução temporária de score (gap de agenda):", error);
          avisos.push(
            "Ocorrência salva, mas não foi possível atualizar a redução de score pelo intervalo entre agendas. Confira o score do cliente.",
          );
        }
      }
    }
  }
  return avisos;
}

/** Contato com o Suporte (Dúvida, Problema ou Solicitação) que desconta pontos do treinador do cliente. */
export function qualificaParaDescontoSuporte(
  empresa: Empresa | null | undefined,
  tipo: string,
  departamento: string,
): boolean {
  return (
    !!empresa &&
    !isEmpresaInterna(empresa) &&
    !!empresa.gamificacaoDeducaoSuporte?.ativo &&
    !!empresa.responsavel &&
    departamento === "Suporte" &&
    (tipo === "Dúvida" || tipo === "Problema" || tipo === "Solicitação")
  );
}

/**
 * Lança o desconto de pontos do treinador responsável pelo cliente e liga o lançamento à
 * ocorrência (para devolver o ponto se ela for excluída). Só chamar quando
 * {@link qualificaParaDescontoSuporte} for verdadeiro.
 */
export async function aplicarDescontoSuporte(
  ocorrencia: NovaOcorrenciaSalva,
  empresa: Empresa,
  usuarios: UsuarioDocument[],
  autor: { uid: string; nome: string; email: string },
): Promise<void> {
  const chavePorTipo = { Dúvida: "duvida", Problema: "problema", Solicitação: "solicitacao" } as const;
  const chave = chavePorTipo[ocorrencia.tipo as "Dúvida" | "Problema" | "Solicitação"];
  const config = empresa.gamificacaoDeducaoSuporte?.[chave];
  // Data opcional nesses tipos (0 quando não preenchida): o contato aconteceu agora, então
  // vale o momento atual, para não cair em 01/01/1970 (sempre "fora do expediente").
  const timestampContato = ocorrencia.dataOcorrencia || Date.now();
  const dentroDoExpediente = estaDentroDoExpediente(timestampContato);
  const pontosPerdidos = dentroDoExpediente ? config?.dentroExpediente : config?.foraExpediente;

  // A empresa deveria guardar só o primeiro nome do responsável (ver Gamificacao.tsx), mas
  // o cadastro às vezes salva o nome completo: compara pelo primeiro nome dos dois lados.
  const treinadorObj = usuarios.find((u) => {
    const primeiroNomeTreinador = formatarNome(u.nome).split(" ")[0] || "";
    const primeiroNomeResponsavel = (empresa.responsavel || "").trim().split(/\s+/)[0] || "";
    return normalizar(primeiroNomeTreinador) === normalizar(primeiroNomeResponsavel);
  });
  if (!pontosPerdidos || !treinadorObj) return;

  try {
    const descontoPontoId = await salvarLancamentoPonto({
      treinadorId: treinadorObj.uid,
      treinadorNome: formatarNome(treinadorObj.nome) || treinadorObj.email,
      tipoAcao: "desconto_suporte",
      pontos: -Math.abs(pontosPerdidos),
      descricao: `Contato de ${ocorrencia.empresa.trim()} com o Suporte (${ocorrencia.tipo}, ${dentroDoExpediente ? "dentro" : "fora"} do expediente)`,
      dataLancamento: timestampContato,
      criadoPorId: autor.uid,
      criadoPorNome: formatarNome(autor.nome) || autor.email || "Sistema",
      ocorrenciaId: ocorrencia.id,
    });
    await salvarOcorrencia({ id: ocorrencia.id, gamificacaoDescontoPontoId: descontoPontoId } as Ocorrencia);
  } catch (error) {
    console.error("Erro ao aplicar desconto de gamificação por contato com Suporte:", error);
  }
}
