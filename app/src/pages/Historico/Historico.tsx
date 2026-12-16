import { reordenarTemasEnsinados } from "../../utils/reordenarTemasEnsinados";
import { calcularDiasSuspensaoAtual } from "../../utils/monitoramento";
import { useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  podeEditarOcorrencia,
  podeIncluirAtualizacaoOcorrencia,
} from "../../utils/permissoesOcorrencia";
import "./CsatReservas.css";
import {
  requisicaoCsat,
  linkCsat,
  editarRespostaCsat,
  editarRespostaCsatNota,
  buscarLinkCsatDaOcorrencia,
  gerarLinkCsatDaOcorrencia,
} from "../../services/csat";
import { copiarTexto } from "../../utils/clipboard";
import { montarTemplateTreinamento } from "../../utils/templateTreinamento";
import type { ReservaCsat } from "../../services/csat";
import { GerarCsatModal } from "./GerarCsatModal";
import { AssuntoOcorrenciaCampo } from "./AssuntoOcorrenciaCampo";
import { TransferirOcorrenciaModal } from "./TransferirOcorrenciaModal";
import * as XLSX from "xlsx";
import {
  salvarOcorrencia,
  listarOcorrencias,
  removerOcorrencia,
  definirOcorrenciaFavorita,
  adicionarAtualizacaoValidacao,
  editarOcorrenciaValidacao,
  transferirOcorrencia,
  validarClienteParaNovoTreinamento,
  type AcaoLancamentoPonto,
} from "../../services/ocorrencias";
import {
  listarEmpresas,
  salvarEmpresas,
  isEmpresaInterna,
  removerReducaoDuvidaDaOcorrencia,
} from "../../services/empresas";
import {
  obterDestinatariosCliente,
  formatarTelefoneExibicao,
} from "../../utils/telefone";
import { listarUsuarios } from "../../services/auth";
import type { UsuarioDocument } from "../../services/auth";
import { enviarMensagemWhatsApp } from "../../services/whatsapp";
import {
  obterDestinatariosGestao,
  obterDestinatarioCSChamado,
  montarMensagemAlertaGestao,
  montarMensagemConclusaoEsteiraGestao,
  montarMensagemSuspensaoGestao,
  montarMensagemCanceladoGestao,
  montarMensagemRetornoEsteiraGestao,
  montarMensagemAlertaRetiradoGestao,
  montarMensagemChamadoAbertoCS,
  aplicarNomeDestinatario,
  PLACEHOLDER_NOME,
} from "../../services/notificacoes";
import type { EventoNotificacaoGestao } from "../../services/notificacoes";
import type { DestinatarioGestao } from "../../services/notificacoes";
import { resumirOcorrencias } from "../../services/ia";
import {
  listarTemas,
  temaDisponivelParaPerfil,
  TIPOS_PADRAO_SISTEMA,
} from "../../services/temasOcorrencia";
import { DEPARTAMENTOS_OCORRENCIA, departamentosDoPerfil } from "../../utils/tabulacoes";
import { generateEsteiraImage } from "../../utils/generateEsteiraImage";
import {
  obterDataRealizacaoTreinamento,
  obterInstanteRealizacaoTreinamento,
} from "../../utils/dataTreinamento";
import { GestaoNotificacaoModal } from "../../components/GestaoNotificacaoModal";
import { ConfirmarDescarteModal } from "../../components/ConfirmarDescarteModal";
import { ConfirmarNovoFollowUpModal } from "../../components/ConfirmarNovoFollowUpModal";
import { MotivoEsperaTreinamentoModal } from "../../components/MotivoEsperaTreinamentoModal";
import { AvaliacaoCsat } from "../../components/AvaliacaoCsat";
import { SeletorEstrelasCsat } from "../../components/SeletorEstrelasCsat";
import {
  notaCsatValida,
  notasDosResultados,
  resultadoDaNota,
} from "../../utils/csatNotas";
import {
  bloquearTreinamentoSuspenso,
  exigeClienteAtivoParaTreinamento,
  MENSAGEM_TREINAMENTO_SUSPENSO,
} from "../../utils/registroTreinamento";
import {
  avaliarMotivoEsperaTreinamento,
  descreverMotivoEsperaTreinamento,
  motivoEsperaValido,
} from "../../utils/esperaTreinamento";
import { camposResultadoConclusao } from "../../utils/notificacaoConclusao";
import {
  descontoSuporteJaProcessado,
  deveRemoverDescontoSuporte,
} from "../../utils/gamificacaoSuporte";

import {
  salvarLancamentoPonto,
  atualizarLancamentoPonto,
  removerLancamentoPonto,
  listarLancamentosPontos,
} from "../../services/gamificacao";
import { obterConfigPontuacao } from "../../services/pontuacaoGamificacao";
import {
  lerConfigPontuacao,
  pontosTreinamento,
} from "../../../../server/src/domain/pontuacaoGamificacao";
import type {
  Ocorrencia,
  Empresa,
  OcorrenciaForm,
  ContadorPerdasScore,
  MotivoEsperaTreinamento,
} from "../../types";
import "./Historico.css";
import "./Favoritos.css";
import { DoughnutChart } from "../../components/DoughnutChart";
import { BarChart } from "../../components/BarChart";
import { useAuth } from "../../context/AuthContext";
import { formatarNome } from "../../utils/formatarNome";
import { formatarListaNomes } from "../../utils/formatarListaNomes";
import {
  isTemaTreinamento,
  isTreinamentoRealizado,
  lerTemasTreinamento,
  normalizarTemasTreinamento,
  prepararTemasTreinamento,
} from "../../utils/temasTreinamento";
import {
  calcularPontuacaoScore,
  obterAjustesAtivos,
  encontrarOcorrenciaDoAjuste,
  descreverMotivosReducaoAtiva,
  aplicarAjustePercepcao,
  rascunhoDoAjustePercepcao,
  registrarAjustePercepcao,
  AJUSTE_PERCEPCAO_VAZIO,
  ajustePercepcaoValido,
  type AjustePercepcaoRascunho,
  descreverAjustePercepcao,
  ocorrenciaGeraReducaoDuvida,
  MOTIVOS_REDUCAO_SCORE_DUVIDA,
} from "../../utils/score";
import AjustePercepcaoScore, {
  ResumoAjustePercepcao,
} from "../../components/AjustePercepcaoScore";
import { atuaComoTreinador } from "../../utils/perfis";
import {
  isTemaRegistradoPelaValidacao,
  SOLICITANTES_TREINAMENTO,
} from "../../../../server/src/domain/validacaoConhecimento";
import {
  aplicarDescontoSuporte,
  aplicarReducaoDuvida,
  aplicarReducoesScoreNovaOcorrencia,
  qualificaParaDescontoSuporte as qualificaDescontoSuporte,
} from "../../services/efeitosNovaOcorrencia";
import {
  alteracoesEncerrarSuspensao,
  clienteEstaSuspenso,
  encerraSuspensao,
} from "../../utils/suspensaoCliente";
import {
  atribuirIdsOcorrencias,
  empresaTemValidacaoAprovada,
  obterInfoTipoOcorrencia,
} from "../../utils/empresaUtils";
import {
  Star,
  GraduationCap,
  Wrench,
  TrendingUp,
  Code,
  Cpu,
  Trash2,
  X,
  Share2,
  Link as LinkIcon,
} from "lucide-react";

const TIPOS_PADRAO = TIPOS_PADRAO_SISTEMA;

/** Valores especiais do filtro "Tipo", que não correspondem a um `tipo` de ocorrência
 * e sim ao status de alerta/suspensão sincronizado na empresa a partir da ocorrência. */
const FILTRO_ALERTAS = "__alertas__";
const FILTRO_SEM_CLASSIFICACAO = "__sem_classificacao__";
const FILTRO_SUSPENSOES = "__suspensoes__";
const FILTRO_TREINAMENTO_CAN = "__treinamento_can__";
const FILTRO_TREINAMENTO_AUS = "__treinamento_aus__";
const FILTRO_TREINAMENTO_REA = "__treinamento_rea__";

/** O filtro de tipo aceita múltiplas seleções; o parâmetro de URL "tipo" guarda os
 * valores separados por vírgula (compatível com links antigos de valor único). */
function parseFiltroTipoParam(raw: string | null): string[] {
  return (raw || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

/** Indica se uma ocorrência corresponde a um dos valores selecionados no filtro de tipo
 * (inclui os valores especiais de alerta/suspensão/treinamento acima). */
function ocorrenciaCombinaTipo(o: Ocorrencia, valor: string): boolean {
  if (valor === FILTRO_SEM_CLASSIFICACAO) return !o.tipo;
  if (valor === FILTRO_ALERTAS) return !!o.alerta;
  if (valor === FILTRO_SUSPENSOES) return !!o.suspenderCliente;
  if (valor === FILTRO_TREINAMENTO_CAN) {
    return (
      o.tipo === "Treinamento" &&
      (o.temaOcorrencia || []).some(
        (t) => t.trim().toLowerCase() === "cancelado",
      )
    );
  }
  if (valor === FILTRO_TREINAMENTO_AUS) {
    return (
      o.tipo === "Treinamento" &&
      (o.temaOcorrencia || []).some((t) => t.trim().toLowerCase() === "ausente")
    );
  }
  if (valor === FILTRO_TREINAMENTO_REA) {
    return (
      o.tipo === "Treinamento" &&
      !(o.temaOcorrencia || []).some(
        (t) =>
          t.trim().toLowerCase() === "cancelado" ||
          t.trim().toLowerCase() === "ausente",
      )
    );
  }
  return o.tipo === valor;
}

/** Rótulo exibido para cada valor selecionável no filtro de tipo. */
function labelFiltroTipo(valor: string): string {
  switch (valor) {
    case FILTRO_SEM_CLASSIFICACAO:
      return "Sem classificação";
    case FILTRO_ALERTAS:
      return "Alertas 🔥";
    case FILTRO_SUSPENSOES:
      return "Suspensões ⏸️";
    case FILTRO_TREINAMENTO_REA:
      return "Treinamento (Rea.)";
    case FILTRO_TREINAMENTO_CAN:
      return "Treinamento (Can.)";
    case FILTRO_TREINAMENTO_AUS:
      return "Treinamento (Aus.)";
    default:
      return valor;
  }
}

const DEPARTAMENTO = DEPARTAMENTOS_OCORRENCIA;

// Listas padrão usadas apenas como fallback antes do primeiro carregamento
// do Firestore (coleção "temasOcorrencia", gerenciada em /tipos-ocorrencia).
const DUVIDA_OPCOES_PADRAO = [
  "Acesso a plataforma",
  "Configurar/apontar câmera",
  "Apontar rastreador tradicional (QS)",
  "Cadastrar cliente",
  "Cadastrar rastreador",
  "Cadastrar veículo",
  "Cadastrar gateway",
  "Cadastrar Chip/operadora",
  "Cadastrar/configurar pessoas",
  "Unidades Organizacional",
  "Debug",
  "Áreas e Rotas",
  "Comandos",
  "Configuração de bloqueio",
  "Rastreador desatualizado",
  "Correção de odômetro/horímetro",
  "Envio de comando",
  "Funções da tela operacional",
  "Chamados",
  "Hardware",
  "Identificação de motorista",
  "Pessoas",
  "Perfil de acesso",
  "Rastreador integrado ao SSX",
  "Regras",
  "Relatório",
  "Templates",
  "Reset de senha",
  "SSX Mobile",
  "SSX Onboard",
  "Desassociar rastreador",
  "Uso de TAGs",
  "Importação de arquivos",
  "Performance",
  "Logistics",
  "Jornada de Trabalho",
  "Videotelemetria",
  "Abastecimento",
  "Manutenção",
  "Gestão de Multas",
];

const SOLICITACAO_OPCOES_PADRAO = [
  "Mascaramento da URL",
  "Liberação/Exclusão de Gateway",
  "Material de apoio",
  "Troca de email do usuário Admin",
  "Troca de nome da central",
  "Informações ou configurações de API",
  "Exclusão de UR gerada por aplicativo",
  "Antecipação de tema",
  "Sugestão de desenvolvimento",
];

const DEPARTAMENTO_CLASS: Record<string, string> = {
  Treinamento: "departamento-treinamento",
  CS: "departamento-cs",
  Suporte: "departamento-suporte",
  Hardware: "departamento-hardware",
  Comercial: "departamento-comercial",
};

const DEPARTAMENTO_ICONES: Record<string, React.ReactNode> = {
  Treinamento: <GraduationCap size={14} />,
  CS: <Star size={14} />,
  Suporte: <Wrench size={14} />,
  Hardware: <Cpu size={14} />,
  Comercial: <TrendingUp size={14} />,
};

const TIPO_CLASS: Record<string, string> = {
  Informativa: "tipo--informativa",
  Financeira: "tipo--financeira",
  Comercial: "tipo--comercial",
  Treinamento: "tipo--treinamento",
  Checkpoint: "tipo--checkpoint",
  "Mudança de score": "tipo--mudanca-score",
  Problema: "tipo--problema",
  Dúvida: "tipo--duvida",
  Solicitação: "tipo--solicitacao",
  Gol: "tipo--gol",
};

const TIPO_CORES: Record<string, string> = {
  Informativa: "#6b7280",
  Financeira: "#3b82f6",
  Comercial: "#f59e0b",
  Treinamento: "#a855f7",
  Checkpoint: "#6366f1",
  "Mudança de score": "#0ea5e9",
  Problema: "#ef4444",
  Dúvida: "#14b8a6",
  Solicitação: "#f97316",
  Gol: "#16a34a",
};

const DEPARTAMENTO_CORES: Record<string, string> = {
  Treinamento: "#a855f7",
  CS: "#f59e0b",
  Suporte: "#3b82f6",
  Hardware: "#06b6d4",
  Comercial: "#10b981",
};

function getOcorrenciaTimestamp(o: Ocorrencia): number {
  if (
    (o.tipo === "Problema" ||
      o.tipo === "Dúvida" ||
      o.departamento === "Suporte") &&
    o.dataOcorrencia &&
    o.dataOcorrencia > 0
  ) {
    return o.dataOcorrencia;
  }
  return o.createdAt ?? o.dataOcorrencia ?? 0;
}

const parseInlineMarkdown = (text: string) => {
  const parts: React.ReactNode[] = [];
  let currentIndex = 0;
  const boldRegex = /\*\*([^*]+)\*\*/g;
  let match;

  while ((match = boldRegex.exec(text)) !== null) {
    if (match.index > currentIndex) {
      parts.push(text.substring(currentIndex, match.index));
    }
    parts.push(
      <strong key={match.index} style={{ fontWeight: 700, color: "inherit" }}>
        {match[1]}
      </strong>,
    );
    currentIndex = boldRegex.lastIndex;
  }

  if (currentIndex < text.length) {
    parts.push(text.substring(currentIndex));
  }

  return parts.length > 0 ? parts : text;
};

const renderMarkdown = (text: string) => {
  if (!text) return null;
  return text.split("\n").map((line, index) => {
    // 1. Headers (e.g. ### 1. Visão Geral)
    const headerMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headerMatch) {
      const level = headerMatch[1].length;
      const content = parseInlineMarkdown(headerMatch[2]);
      const style = {
        display: "block",
        fontWeight: "bold" as const,
        color: level <= 3 ? "#a5b4fc" : "#e9d5ff",
        marginTop: index > 0 ? "16px" : "4px",
        marginBottom: "8px",
        fontSize: level === 1 ? "1.4rem" : level === 2 ? "1.2rem" : "1.05rem",
      };
      return (
        <div key={index} style={style}>
          {content}
        </div>
      );
    }

    // 2. Bullet list items (e.g. • or - or *)
    const bulletMatch = line.match(/^(\*|-|•)\s+(.*)$/);
    if (bulletMatch) {
      const content = parseInlineMarkdown(bulletMatch[2]);
      return (
        <div
          key={index}
          style={{
            paddingLeft: "16px",
            marginBottom: "4px",
            display: "flex",
            gap: "6px",
            alignItems: "flex-start",
          }}
        >
          <span style={{ color: "var(--lt-texto-a5b4fc, #a5b4fc)" }}>•</span>
          <span>{content}</span>
        </div>
      );
    }

    // 3. Empty lines
    if (line.trim() === "") {
      return <div key={index} style={{ height: "8px" }} />;
    }

    // 4. Standard text paragraphs
    return (
      <div key={index} style={{ marginBottom: "6px", display: "block" }}>
        {parseInlineMarkdown(line)}
      </div>
    );
  });
};

const TEMPLATE_TREINAMENTO = montarTemplateTreinamento();

/** Ocorrência de Follow up final mais recente do cliente, para decidir se um novo
 * registro precisa do modal de confirmação (follow up anterior em "Reforço de
 * treinamento", ainda não concluído). */
function obterUltimoFollowUpFinal(
  historico: Ocorrencia[],
  empresaNome: string,
): Ocorrencia | undefined {
  const nome = empresaNome.trim().toLowerCase();
  const registros = historico.filter(
    (item) =>
      item.empresa.trim().toLowerCase() === nome &&
      item.tipo === "Follow up final",
  );
  if (!registros.length) return undefined;
  return registros.sort(
    (a, b) =>
      (b.dataOcorrencia || b.createdAt || 0) -
      (a.dataOcorrencia || a.createdAt || 0),
  )[0];
}

const EMPTY: OcorrenciaForm = {
  empresa: "",
  tipo: "",
  descricao: "",
  departamento: "",
  responsavel: "",
  dataOcorrencia: "",
  horaOcorrencia: "",
  temaOcorrencia: [],
  alerta: false,
  retirarAlerta: false,
  alertaResolvidoPorId: "",
  alertaOriginalId: "",
  gamificacaoPontoId: "",
  treinamentoDataSolicitacao: "",
  treinamentoMotivoEspera: null,
  treinamentoTempoAgenda: "",
  treinamentoSolicitante: "CS",
  treinamentoNotas: [],
  treinamentoResultados: [],
  treinamentoResultadosNotas: [],
  createdAt: "",
  horaCriacao: "",
  retornarEsteira: false,
  suspenderCliente: false,
  cancelarCliente: false,
  temaForaEsteira: false,
  csatSuporte: "",
  csatSuporteNota: null,
  chamadoAberto: false,
  chamadoDescricao: "",
  chamadoLink: "",
  followUpResultadoAnalise: "",
  followUpStatusContato: "",
  followUpProximaAcao: "",
  followUpEncaminharSuporte: false,
  conclusaoUnilateralCapacitacao: false,
};

const FORMATAR_DATA_BRASILIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

interface ScoreFormAnswers {
  entraComputador: "Sim" | "Não" | "";
  compartilhaTela: "Sim" | "Não" | "";
  fazPerguntas: "Sim" | "Não" | "";
  recordaTemas: "Sim" | "Não" | "";
  faltouDoisDias: "Sim" | "Não" | "";
  estruturaNecessaria: "Sim" | "Não" | "";
  clienteReclamante: "Sim" | "Não" | "";
  clienteSumido: "Sim" | "Não" | "";
}

const INITIAL_SCORE_ANSWERS: ScoreFormAnswers = {
  entraComputador: "",
  compartilhaTela: "",
  fazPerguntas: "",
  recordaTemas: "",
  faltouDoisDias: "",
  estruturaNecessaria: "",
  clienteReclamante: "",
  clienteSumido: "",
};

function descreverMudancas(
  antigo: ScoreFormAnswers,
  novo: ScoreFormAnswers,
): string[] {
  const mudancas: string[] = [];

  const descreverSimNao = (val: string) => {
    if (val === "Sim") return "Sim";
    if (val === "Não") return "Não";
    return "Não respondido";
  };

  const descreverEntraComputador = (val: string) => {
    if (val === "Sim") return "Entra pelo computador";
    if (val === "Não") return "Não entra pelo computador";
    return "Não respondido";
  };

  const descreverFaltouDoisDias = (val: string) => {
    if (val === "Sim") return "Faltou 2 dias seguidos";
    if (val === "Não") return "Não faltou 2 dias seguidos";
    return "Não respondido";
  };

  const descreverEstrutura = (val: string) => {
    if (val === "Sim") return "Possui estrutura necessária";
    if (val === "Não") return "Não possui estrutura necessária";
    return "Não respondido";
  };

  const descreverReclamante = (val: string) => {
    if (val === "Sim") return "Cliente reclama do sistema";
    if (val === "Não") return "Cliente não reclama do sistema";
    return "Não respondido";
  };

  const descreverSumico = (val: string) => {
    if (val === "Sim") return "Cliente sumiu";
    if (val === "Não") return "Cliente não sumiu";
    return "Não respondido";
  };

  if (antigo.entraComputador !== novo.entraComputador) {
    mudancas.push(
      `- Cliente entra pelo computador: de "${descreverEntraComputador(antigo.entraComputador)}" para "${descreverEntraComputador(novo.entraComputador)}"`,
    );
  }
  if (antigo.compartilhaTela !== novo.compartilhaTela) {
    mudancas.push(
      `- Cliente compartilha a tela: de "${descreverSimNao(antigo.compartilhaTela)}" para "${descreverSimNao(novo.compartilhaTela)}"`,
    );
  }
  if (antigo.fazPerguntas !== novo.fazPerguntas) {
    mudancas.push(
      `- Cliente faz perguntas: de "${descreverSimNao(antigo.fazPerguntas)}" para "${descreverSimNao(novo.fazPerguntas)}"`,
    );
  }
  if (antigo.recordaTemas !== novo.recordaTemas) {
    mudancas.push(
      `- Cliente se recorda de temas anteriores: de "${descreverSimNao(antigo.recordaTemas)}" para "${descreverSimNao(novo.recordaTemas)}"`,
    );
  }
  if (antigo.faltouDoisDias !== novo.faltouDoisDias) {
    mudancas.push(
      `- Cliente faltou 2 dias seguidos: de "${descreverFaltouDoisDias(antigo.faltouDoisDias)}" para "${descreverFaltouDoisDias(novo.faltouDoisDias)}"`,
    );
  }
  if (antigo.estruturaNecessaria !== novo.estruturaNecessaria) {
    mudancas.push(
      `- Cliente possui estrutura necessária: de "${descreverEstrutura(antigo.estruturaNecessaria)}" para "${descreverEstrutura(novo.estruturaNecessaria)}"`,
    );
  }
  if (antigo.clienteReclamante !== novo.clienteReclamante) {
    mudancas.push(
      `- Cliente reclama do sistema: de "${descreverReclamante(antigo.clienteReclamante)}" para "${descreverReclamante(novo.clienteReclamante)}"`,
    );
  }
  if (antigo.clienteSumido !== novo.clienteSumido) {
    mudancas.push(
      `- Cliente sumiu: de "${descreverSumico(antigo.clienteSumido)}" para "${descreverSumico(novo.clienteSumido)}"`,
    );
  }

  return mudancas;
}

function descreverRespostas(respostas: ScoreFormAnswers): string[] {
  const descreverSimNao = (val: string) => {
    if (val === "Sim") return "Sim";
    if (val === "Não") return "Não";
    return "Não respondido";
  };

  const descreverEntraComputador = (val: string) => {
    if (val === "Sim") return "Entra pelo computador";
    if (val === "Não") return "Não entra pelo computador";
    return "Não respondido";
  };

  const descreverFaltouDoisDias = (val: string) => {
    if (val === "Sim") return "Faltou 2 dias seguidos";
    if (val === "Não") return "Não faltou 2 dias seguidos";
    return "Não respondido";
  };

  const descreverEstrutura = (val: string) => {
    if (val === "Sim") return "Possui estrutura necessária";
    if (val === "Não") return "Não possui estrutura necessária";
    return "Não respondido";
  };

  const descreverReclamante = (val: string) => {
    if (val === "Sim") return "Cliente reclama do sistema";
    if (val === "Não") return "Cliente não reclama do sistema";
    return "Não respondido";
  };

  const descreverSumico = (val: string) => {
    if (val === "Sim") return "Cliente sumiu";
    if (val === "Não") return "Cliente não sumiu";
    return "Não respondido";
  };

  return [
    `- Cliente entra pelo computador: "${descreverEntraComputador(respostas.entraComputador)}"`,
    `- Cliente compartilha a tela: "${descreverSimNao(respostas.compartilhaTela)}"`,
    `- Cliente faz perguntas: "${descreverSimNao(respostas.fazPerguntas)}"`,
    `- Cliente se recorda de temas anteriores: "${descreverSimNao(respostas.recordaTemas)}"`,
    `- Cliente faltou 2 dias seguidos: "${descreverFaltouDoisDias(respostas.faltouDoisDias)}"`,
    `- Cliente possui estrutura necessária: "${descreverEstrutura(respostas.estruturaNecessaria)}"`,
    `- Cliente reclama do sistema: "${descreverReclamante(respostas.clienteReclamante)}"`,
    `- Cliente sumiu: "${descreverSumico(respostas.clienteSumido)}"`,
  ];
}

export function Historico() {
  const { role, cargo, userName, user } = useAuth();
  const isTreinador = role === "treinador" || role === "master";
  const [reservasCsat, setReservasCsat] = useState<ReservaCsat[]>([]);
  const [carregandoReservasCsat, setCarregandoReservasCsat] = useState(true);
  const [gerandoCsat, setGerandoCsat] = useState(false);
  const [modalCsatAberto, setModalCsatAberto] = useState(false);
  const [erroGerarCsat, setErroGerarCsat] = useState("");
  const [erroReservasCsat, setErroReservasCsat] = useState("");
  const [carregandoLinkCsatOcorrencia, setCarregandoLinkCsatOcorrencia] =
    useState(false);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [modalScoreAberto, setModalScoreAberto] = useState(false);
  const [modalDuvidasClienteAberto, setModalDuvidasClienteAberto] =
    useState(false);
  const [duvidasClienteModal, setDuvidasClienteModal] = useState<string[]>([]);
  const [duvidasClienteModalEmpresaId, setDuvidasClienteModalEmpresaId] =
    useState<string | undefined>(undefined);
  const [rankingDuvidasCliente, setRankingDuvidasCliente] = useState<
    { tema: string; contagem: number; origemManual: boolean }[]
  >([]);
  const [removendoDuvidaCliente, setRemovendoDuvidaCliente] = useState<
    number | null
  >(null);
  const [dashboardAberto, setDashboardAberto] = useState(false);
  const [painelIaAberto, setPainelIaAberto] = useState(false);
  const [iaClienteSelecionado, setIaClienteSelecionado] = useState("");
  const [iaResumo, setIaResumo] = useState("");
  const [iaCarregando, setIaCarregando] = useState(false);
  const [iaErro, setIaErro] = useState("");
  const [respostasScore, setRespostasScore] = useState<ScoreFormAnswers>({
    ...INITIAL_SCORE_ANSWERS,
  });
  const [duvidasTemasHistorico, setDuvidasTemasHistorico] = useState<string[]>(
    [],
  );
  const [novaDuvidaTemaHistorico, setNovaDuvidaTemaHistorico] = useState("");
  const [duvidaOpcoes, setDuvidaOpcoes] =
    useState<string[]>(DUVIDA_OPCOES_PADRAO);
  const [solicitacaoOpcoes, setSolicitacaoOpcoes] = useState<string[]>(
    SOLICITACAO_OPCOES_PADRAO,
  );
  // Lista completa de tipos de ocorrência, vinda do Firestore (coleção
  // "temasOcorrencia", categoria "tipo"). Inclui tanto os tipos originais do
  // sistema quanto os personalizados — todos livremente editáveis/excluíveis
  // em /tipos-ocorrencia. TIPOS_PADRAO serve só de valor inicial (antes do
  // primeiro carregamento) para a tela não aparecer vazia.
  const [tabulacoesTipos, setTabulacoesTipos] = useState<
    import("../../services/temasOcorrencia").TemaOcorrencia[]
  >([]);
  const [tipos, setTipos] = useState<string[]>(TIPOS_PADRAO);

  useEffect(() => {
    listarTemas("duvida")
      .then((lista) =>
        setDuvidaOpcoes(
          lista
            .filter((t) => temaDisponivelParaPerfil(t, role))
            .map((t) => t.nome),
        ),
      )
      .catch((error) =>
        console.error("Erro ao carregar assuntos de dúvida:", error),
      );
    listarTemas("solicitacao")
      .then((lista) =>
        setSolicitacaoOpcoes(
          lista
            .filter((t) => temaDisponivelParaPerfil(t, role))
            .map((t) => t.nome),
        ),
      )
      .catch((error) =>
        console.error("Erro ao carregar assuntos de solicitação:", error),
      );
    listarTemas("tipo")
      .then((lista) => {
        setTabulacoesTipos(lista);
        setTipos(lista.map((t) => t.nome));
      })
      .catch((error) =>
        console.error("Erro ao carregar tipos de ocorrência:", error),
      );
  }, [role]);

  function adicionarDuvidaTemaHistorico() {
    const texto = novaDuvidaTemaHistorico.trim();
    if (!texto) return;
    setDuvidasTemasHistorico((prev) => [...prev, texto]);
    setNovaDuvidaTemaHistorico("");
  }

  function removerDuvidaTemaHistorico(index: number) {
    setDuvidasTemasHistorico((prev) => prev.filter((_, i) => i !== index));
  }

  // Rankeia (do maior pro menor) os temas de dúvida do cliente, somando as dúvidas
  // manuais registradas no questionário de score com os temas marcados nas ocorrências
  // de Dúvida abertas pelo Suporte/Treinamento para essa empresa.
  function montarRankingDuvidas(
    nomeEmpresa: string,
    duvidasManuais: string[],
  ): { tema: string; contagem: number; origemManual: boolean }[] {
    const contagens: Record<string, number> = {};
    const temasComOrigemManual = new Set<string>();

    duvidasManuais.forEach((texto) => {
      const chave = texto.trim();
      if (!chave) return;
      contagens[chave] = (contagens[chave] || 0) + 1;
      temasComOrigemManual.add(chave);
    });

    ocorrencias
      .filter(
        (o) =>
          o.tipo === "Dúvida" &&
          (o.departamento === "Suporte" || o.departamento === "Treinamento") &&
          normalizar(o.empresa) === normalizar(nomeEmpresa),
      )
      .forEach((o) => {
        (o.temaOcorrencia ?? []).forEach((tema) => {
          const chave = tema.trim();
          if (!chave) return;
          contagens[chave] = (contagens[chave] || 0) + 1;
        });
      });

    return Object.entries(contagens)
      .map(([tema, contagem]) => ({
        tema,
        contagem,
        origemManual: temasComOrigemManual.has(tema),
      }))
      .sort((a, b) => b.contagem - a.contagem);
  }

  async function removerDuvidaCliente(index: number) {
    if (!duvidasClienteModalEmpresaId) return;
    const emp = empresasList.find((e) => e.id === duvidasClienteModalEmpresaId);
    if (!emp) return;

    const novaLista = duvidasClienteModal.filter((_, i) => i !== index);

    setRemovendoDuvidaCliente(index);
    try {
      const empresaAtualizada: Empresa = {
        ...emp,
        duvidasTemasAnteriores: novaLista,
        updatedAt: Date.now(),
      };
      await salvarEmpresas(empresaAtualizada);
      setDuvidasClienteModal(novaLista);
      setRankingDuvidasCliente(
        montarRankingDuvidas(emp.nomeEmpresa, novaLista),
      );
      setEmpresasList((prev) =>
        prev.map((e) =>
          e.id === duvidasClienteModalEmpresaId ? empresaAtualizada : e,
        ),
      );
      toast.success("Dúvida removida!");
    } catch (error) {
      console.error("Erro ao remover dúvida do cliente:", error);
      toast.error("Erro ao remover a dúvida.");
    } finally {
      setRemovendoDuvidaCliente(null);
    }
  }
  const [calculoScoreResult, setCalculoScoreResult] = useState<{
    score: number | null;
    tipo: "Fast" | "Safety" | "";
    isNeutro?: boolean;
    contadores?: ContadorPerdasScore;
    ajustePercepcao?: Empresa["scoreAjustePercepcao"];
  } | null>(null);
  const [ajustePercepcaoHistorico, setAjustePercepcaoHistorico] =
    useState<AjustePercepcaoRascunho>(AJUSTE_PERCEPCAO_VAZIO);

  // WhatsApp Integration States
  const [whatsappConfirmModalOpen, setWhatsappConfirmModalOpen] =
    useState(false);
  const [pendingWhatsAppMessage, setPendingWhatsAppMessage] = useState<{
    ocorrenciaId: string;
    destinatarios: { nome: string; telefone: string }[];
    telefonesSelecionados: string[];
    empresaNome: string;
    temas: string[];
    dataStr: string;
    empresaObjeto: Empresa;
  } | null>(null);
  const [editedWhatsAppText, setEditedWhatsAppText] = useState("");
  const [sendConveyorImage, setSendConveyorImage] = useState(true);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);
  const destinatariosWhatsAppSelecionados =
    pendingWhatsAppMessage?.destinatarios.filter((d) =>
      pendingWhatsAppMessage.telefonesSelecionados.includes(d.telefone),
    ) ?? [];

  // Notificação de Gestão (Alerta -> Supervisor + CS Responsável) via WhatsApp
  const [gestaoConfirmModalOpen, setGestaoConfirmModalOpen] = useState(false);
  const [gestaoDestinatarios, setGestaoDestinatarios] = useState<
    DestinatarioGestao[]
  >([]);
  const [gestaoAvisos, setGestaoAvisos] = useState<string[]>([]);
  const [gestaoMensagem, setGestaoMensagem] = useState("");
  const [gestaoConclusaoEmpresaId, setGestaoConclusaoEmpresaId] =
    useState<string>();
  const [gestaoOcorrenciaId, setGestaoOcorrenciaId] = useState<
    string | undefined
  >(undefined);
  const [gestaoOcorrenciaEvento, setGestaoOcorrenciaEvento] =
    useState<EventoNotificacaoGestao>("alerta");

  // Notificação de Chamado Aberto (tipo Problema) -> apenas CS Responsável, via WhatsApp
  const [chamadoConfirmModalOpen, setChamadoConfirmModalOpen] = useState(false);
  const [chamadoDestinatarios, setChamadoDestinatarios] = useState<
    DestinatarioGestao[]
  >([]);
  const [chamadoAvisos, setChamadoAvisos] = useState<string[]>([]);
  const [chamadoMensagem, setChamadoMensagem] = useState("");
  const [chamadoOcorrenciaId, setChamadoOcorrenciaId] = useState<
    string | undefined
  >(undefined);

  const [novaAtualizacaoAberta, setNovaAtualizacaoAberta] = useState(false);
  const [novaDescricaoAtual, setNovaDescricaoAtual] = useState("");
  const [editingUpdateIdx, setEditingUpdateIdx] = useState<number | null>(null);
  const [editingUpdateText, setEditingUpdateText] = useState("");
  const [editingCsatIdx, setEditingCsatIdx] = useState<number | null>(null);
  const [editingCsatExperiencia, setEditingCsatExperiencia] = useState<
    "Bom" | "Ruim"
  >("Bom");
  /** >0 enquanto edita uma resposta no modelo de estrelas; 0 usa o modelo antigo (Bom/Ruim) via editingCsatExperiencia. */
  const [editingCsatNota, setEditingCsatNota] = useState(0);
  const [editingCsatOpiniao, setEditingCsatOpiniao] = useState("");
  const [novoResponsavelAtual, setNovoResponsavelAtual] = useState("");
  const [empresasList, setEmpresasList] = useState<Empresa[]>([]);
  const [usuariosList, setUsuariosList] = useState<UsuarioDocument[]>([]);
  const [ocorrencias, setOcorrencias] = useState<Ocorrencia[]>([]);
  const [selecionada, setSelecionada] = useState<Ocorrencia | null>(null);
  const [form, setForm] = useState({ ...EMPTY });

  /** Marca ou desmarca um assunto de Dúvida/Solicitação no formulário. */
  const alternarAssunto = (assunto: string, marcado: boolean) => {
    setForm((atual) => {
      const temas = atual.temaOcorrencia ?? [];
      return {
        ...atual,
        temaOcorrencia: marcado
          ? temas.includes(assunto) ? temas : [...temas, assunto]
          : temas.filter((t) => t !== assunto),
      };
    });
  };

  /** Assunto criado pelo atalho do Master: recarrega a lista e já o marca na ocorrência. */
  const aoCriarAssunto = async (categoria: "duvida" | "solicitacao", nome: string) => {
    const lista = await listarTemas(categoria, true);
    const nomes = lista.filter((t) => temaDisponivelParaPerfil(t, role)).map((t) => t.nome);
    if (categoria === "duvida") setDuvidaOpcoes(nomes);
    else setSolicitacaoOpcoes(nomes);
    alternarAssunto(nome, true);
  };
  const formSnapshotRef = useRef<string>(JSON.stringify(EMPTY));
  const [confirmarDescarteAberto, setConfirmarDescarteAberto] = useState(false);
  const [followUpGateAberto, setFollowUpGateAberto] = useState(false);
  const origemPainelRef = useRef<HTMLElement | null>(null);
  const novaOcorrenciaRef = useRef<HTMLButtonElement>(null);
  const listaOcorrenciasRef = useRef<HTMLDivElement>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  // Master editando uma ocorrência da Validação do conhecimento: salva pela API e mantém
  // empresa, tipo e temas fixos (eles ligam o registro à tentativa e à esteira).
  const editandoValidacao =
    role === "master" &&
    !!editandoId &&
    ocorrencias.some((o) => o.id === editandoId && !!o.validacaoTentativaId);
  const editandoImportadaSsx =
    !!editandoId &&
    ocorrencias.some((o) => o.id === editandoId && o.origem === "ssx-desk");
  const [busca, setBusca] = useState(() => searchParams.get("busca") || "");
  const [buscaAssunto, setBuscaAssunto] = useState("");
  const [filtroTipo, setFiltroTipo] = useState<string[]>(() =>
    parseFiltroTipoParam(searchParams.get("tipo")),
  );
  const [filtroTipoAberto, setFiltroTipoAberto] = useState(false);
  const filtroTipoRef = useRef<HTMLDivElement>(null);
  const [filtroAssuntoDuvida, setFiltroAssuntoDuvida] = useState(
    () => searchParams.get("assuntoDuvida") || "",
  );
  const [filtroFavoritas, setFiltroFavoritas] = useState(
    () => searchParams.get("favoritas") === "1",
  );
  const [salvandoFavorita, setSalvandoFavorita] = useState(false);
  const [filtroDepto, setFiltroDepto] = useState(
    () => searchParams.get("depto") || "",
  );
  const [dataInicio, setDataInicio] = useState(
    () => searchParams.get("dataInicio") || "",
  );
  const [dataFim, setDataFim] = useState(
    () => searchParams.get("dataFim") || "",
  );
  const [ordenacaoData, setOrdenacaoData] = useState<"desc" | "asc">("desc");
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const salvarEmAndamentoRef = useRef(false);
  const [diasConfirmacaoEspera, setDiasConfirmacaoEspera] = useState<
    number | null
  >(null);
  const [treinadorConfirmacaoEspera, setTreinadorConfirmacaoEspera] = useState<
    string | undefined
  >(undefined);
  const respostaEsperaRef = useRef<
    ((motivo: MotivoEsperaTreinamento | null) => void) | null
  >(null);
  useEffect(
    () => () => {
      respostaEsperaRef.current?.(null);
      respostaEsperaRef.current = null;
    },
    [],
  );

  function perguntarMotivoEspera(
    dias: number,
    treinador?: string,
  ): Promise<MotivoEsperaTreinamento | null> {
    if (respostaEsperaRef.current) return Promise.resolve(null);
    return new Promise((resolve) => {
      respostaEsperaRef.current = resolve;
      setTreinadorConfirmacaoEspera(treinador);
      setDiasConfirmacaoEspera(dias);
    });
  }

  function responderMotivoEspera(motivo: MotivoEsperaTreinamento | null) {
    const resolver = respostaEsperaRef.current;
    respostaEsperaRef.current = null;
    setDiasConfirmacaoEspera(null);
    resolver?.(motivo);
  }
  const [painelAberto, setPainelAberto] = useState(false);
  const [usarTemplate, setUsarTemplate] = useState(true);
  const [temaOcorrenciaOngoingText, setTemaOcorrenciaOngoingText] =
    useState("");
  const [isRevisao, setIsRevisao] = useState(false);
  const [temasRevisados, setTemasRevisados] = useState<string[]>([]);
  const [temaForaEsteira, setTemaForaEsteira] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 50;
  const podeFavoritar = role === "treinador" || role === "master";
  const [transferindoOcorrenciaId, setTransferindoOcorrenciaId] = useState<string | null>(null);
  const [salvandoTransferencia, setSalvandoTransferencia] = useState(false);

  async function confirmarTransferencia(destinoUid: string) {
    if (!selecionada?.id || role !== "master" || salvandoTransferencia) return;
    const id = selecionada.id;
    setSalvandoTransferencia(true);
    try {
      const { pontosTransferidos, ...dados } = await transferirOcorrencia(
        id,
        destinoUid,
        selecionada.updatedAt,
      );
      setOcorrencias((lista) =>
        lista.map((o) => (o.id === id ? { ...o, ...dados } : o)),
      );
      setSelecionada((atual) =>
        atual?.id === id ? { ...atual, ...dados } : atual,
      );
      setTransferindoOcorrenciaId(null);
      toast.success(
        pontosTransferidos
          ? `Ocorrência e pontos transferidos para ${dados.responsavel}.`
          : `Ocorrência transferida para ${dados.responsavel}.`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível transferir a ocorrência.",
      );
    } finally {
      setSalvandoTransferencia(false);
    }
  }

  async function alternarFavorita() {
    if (!selecionada?.id || !podeFavoritar || salvandoFavorita) return;
    const id = selecionada.id;
    const favorita = !selecionada.favorita;
    setSalvandoFavorita(true);
    try {
      const dados = await definirOcorrenciaFavorita(id, favorita);
      setOcorrencias((lista) =>
        lista.map((o) => (o.id === id ? { ...o, ...dados } : o)),
      );
      setSelecionada((atual) =>
        atual?.id === id ? { ...atual, ...dados } : atual,
      );
      toast.success(
        favorita ? "Ocorrência marcada com estrela." : "Estrela removida.",
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível alterar a estrela.",
      );
    } finally {
      setSalvandoFavorita(false);
    }
  }

  useEffect(() => {
    const tipo = parseFiltroTipoParam(searchParams.get("tipo"));
    const start = searchParams.get("dataInicio") || "";
    const end = searchParams.get("dataFim") || "";
    setFiltroTipo(tipo);
    setBusca(searchParams.get("busca") || "");
    setFiltroAssuntoDuvida(searchParams.get("assuntoDuvida") || "");
    setFiltroFavoritas(searchParams.get("favoritas") === "1");
    setFiltroDepto(searchParams.get("depto") || "");
    setDataInicio(start);
    setDataFim(end);
  }, [searchParams]);

  // treinamentoResultadosNotas acompanha treinamentoResultados posição a posição.
  const notasDoForm = (f: typeof form) =>
    (f.treinamentoResultados ?? []).map(
      (_, i) => f.treinamentoResultadosNotas?.[i] ?? null,
    );

  const handleAddResultado = () => {
    setForm((f) => ({
      ...f,
      treinamentoResultados: [...(f.treinamentoResultados ?? []), ""],
      treinamentoResultadosNotas: [...notasDoForm(f), null],
    }));
  };

  const handleNotaResultado = (index: number, nota: number) => {
    setForm((f) => {
      const resultados = [...(f.treinamentoResultados ?? [])];
      const notas = notasDoForm(f);
      resultados[index] = resultadoDaNota(nota);
      notas[index] = nota;
      return {
        ...f,
        treinamentoResultados: resultados,
        treinamentoResultadosNotas: notas,
      };
    });
  };

  const handleRemoveResultado = (index: number) => {
    setForm((f) => ({
      ...f,
      treinamentoResultados: (f.treinamentoResultados ?? []).filter(
        (_, i) => i !== index,
      ),
      treinamentoResultadosNotas: notasDoForm(f).filter((_, i) => i !== index),
    }));
  };
  const empresaFiltro = searchParams.get("empresa") || "";
  const reservaEditando = reservasCsat.find((r) => r.id === editandoId);
  const nomesParticipantesReserva = reservaEditando
    ? formatarListaNomes(
        reservaEditando.respostas.map((r) => formatarNome(r.nome)),
      )
    : "";
  const templateTreinamentoAtual = montarTemplateTreinamento(
    nomesParticipantesReserva || undefined,
  );
  function reservaDeClienteSuspenso(
    reserva: Pick<ReservaCsat, "empresa" | "empresaId">,
  ) {
    return empresasList.some(
      (e) =>
        (reserva.empresaId
          ? e.id === reserva.empresaId
          : normalizar(e.nomeEmpresa) === normalizar(reserva.empresa)) &&
        e.isSuspended,
    );
  }
  const ultimaReservaCsat = reservasCsat
    .filter((r) => !reservaDeClienteSuspenso(r))
    .reduce<
      ReservaCsat | undefined
    >((ultima, reserva) => (!ultima || (reserva.createdAt || 0) > (ultima.createdAt || 0) ? reserva : ultima), undefined);
  function registrarUltimoCsat() {
    if (!ultimaReservaCsat) return;
    setErroGerarCsat("");
    abrirEdicao({
      ...ultimaReservaCsat,
      treinamentoResultados: ultimaReservaCsat.respostas.map(
        (r) => r.experiencia,
      ),
      treinamentoResultadosNotas: ultimaReservaCsat.respostas.map((r) =>
        notaCsatValida(r.nota) ? r.nota : null,
      ),
    });
  }
  function abrirGeracaoCsat() {
    if (ultimaReservaCsat) {
      registrarUltimoCsat();
      return;
    }
    setErroGerarCsat("");
    setModalCsatAberto(true);
  }
  async function gerarCsat(empresaId: string) {
    if (!isTreinador || gerandoCsat) return;
    if (ultimaReservaCsat) {
      setModalCsatAberto(false);
      registrarUltimoCsat();
      return;
    }
    if (carregandoReservasCsat || erroReservasCsat) return;
    const empresa = empresasList.find((e) => e.id === empresaId);
    setErroGerarCsat("");
    if (!empresa?.id) {
      const mensagem = "Selecione um cliente cadastrado para gerar o link.";
      setErroGerarCsat(mensagem);
      toast.error(mensagem);
      return;
    }
    if (empresa.isSuspended) {
      setErroGerarCsat(MENSAGEM_TREINAMENTO_SUSPENSO);
      return;
    }
    setGerandoCsat(true);
    try {
      const reserva = (await requisicaoCsat(
        "reservas",
        { empresaId: empresa.id },
        true,
      )) as ReservaCsat;
      setReservasCsat((prev) => [...prev, reserva]);
      setModalCsatAberto(false);
      const copiado = await copiarTexto(linkCsat(reserva.token));
      toast.success(
        `Link gerado${copiado ? " e copiado" : ""}. Ocorrência ${reserva.idSeqFormatted} reservada.`,
      );
      if (!copiado)
        toast.warning(
          "O navegador não permitiu copiar automaticamente. Use “Copiar link” ou selecione o endereço no campo do CSAT.",
        );
      // Uma falha ao atualizar os cadastros não invalida o link já criado.
      try {
        setEmpresasList(await listarEmpresas(true));
      } catch {
        toast.warning(
          "O link foi gerado, mas os cadastros não foram atualizados. Atualize a página antes de registrar a ocorrência.",
        );
      }
    } catch (error) {
      const mensagem =
        error instanceof Error
          ? error.message
          : "Não foi possível gerar o link.";
      setErroGerarCsat(mensagem);
      toast.error(mensagem);
      // Recupera também uma reserva criada em outra aba enquanto esta tela estava aberta.
      try {
        const reservas = (await requisicaoCsat(
          "reservas",
          undefined,
          true,
        )) as ReservaCsat[];
        setReservasCsat(reservas);
        if (reservas.length > 0) setModalCsatAberto(false);
      } catch {
        /* Preserva a mensagem original de falha na geração. */
      }
    } finally {
      setGerandoCsat(false);
    }
  }
  /** Copia o link do CSAT já existente da ocorrência ou, se ainda não houver, gera um novo a partir dela. */
  async function gerarOuCopiarLinkCsatDaOcorrencia() {
    if (!selecionada?.id || !isTreinador || carregandoLinkCsatOcorrencia)
      return;
    setCarregandoLinkCsatOcorrencia(true);
    try {
      const existente = selecionada.csatReservaId
        ? await buscarLinkCsatDaOcorrencia(selecionada.id)
        : { token: null as string | null };
      const resultado = existente.token
        ? existente
        : await gerarLinkCsatDaOcorrencia(selecionada.id);
      if (!resultado.token) {
        toast.error(
          "Não foi possível localizar o link do CSAT desta ocorrência.",
        );
        return;
      }
      const copiado = await copiarTexto(linkCsat(resultado.token));
      if (!selecionada.csatReservaId) {
        const reservaId =
          "reservaId" in resultado ? resultado.reservaId : selecionada.id;
        setSelecionada((prev) =>
          prev ? { ...prev, csatReservaId: reservaId } : prev,
        );
        setOcorrencias((lista) =>
          lista.map((o) =>
            o.id === selecionada.id ? { ...o, csatReservaId: reservaId } : o,
          ),
        );
      }
      toast.success(
        copiado
          ? existente.token
            ? "Link do CSAT copiado!"
            : "Link do CSAT gerado e copiado!"
          : "Link do CSAT pronto, mas o navegador não permitiu copiar automaticamente. Copie manualmente.",
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível obter o link do CSAT.",
      );
    } finally {
      setCarregandoLinkCsatOcorrencia(false);
    }
  }
  const ocorrenciaIdFiltro = searchParams.get("ocorrencia") || "";
  const expedienteFiltro = searchParams.get("expediente") || "";

  useEffect(() => {
    setCurrentPage(1);
  }, [
    busca,
    filtroTipo,
    filtroAssuntoDuvida,
    filtroDepto,
    dataInicio,
    dataFim,
    empresaFiltro,
    expedienteFiltro,
    filtroFavoritas,
  ]);

  useEffect(() => {
    if (!loading && ocorrenciaIdFiltro && ocorrencias.length > 0) {
      const encontrada = ocorrencias.find((o) => o.id === ocorrenciaIdFiltro);
      if (encontrada) {
        setSelecionada(encontrada);
      }
    }
  }, [loading, ocorrenciaIdFiltro, ocorrencias]);

  const temAusenteOuCancelado =
    form.temaOcorrencia?.some((t) => t === "Ausente" || t === "Cancelado") ??
    false;
  const temOutrosTemas =
    form.temaOcorrencia?.some((t) => t !== "Ausente" && t !== "Cancelado") ??
    false;
  const temTemaValido = temOutrosTemas && !temAusenteOuCancelado;

  async function carregar(forceRefresh = true) {
    setLoading(true);
    setCarregandoReservasCsat(true);
    // Carrega as reservas em paralelo para não bloquear a identificação do cliente.
    const reservasPromise = isTreinador
      ? requisicaoCsat("reservas", undefined, true)
          .then((reservas) => {
            setReservasCsat(reservas);
            setErroReservasCsat("");
          })
          .catch((error) => {
            setErroReservasCsat(
              error instanceof Error
                ? error.message
                : "Não foi possível carregar as reservas de CSAT.",
            );
          })
          .finally(() => setCarregandoReservasCsat(false))
      : Promise.resolve();
    const [ocLista, empLista, usrLista] = await Promise.all([
      listarOcorrencias(forceRefresh),
      listarEmpresas(forceRefresh).then((empresas) => {
        // Libera o botão assim que o cliente chegar, sem esperar histórico e usuários.
        setEmpresasList(empresas);
        return empresas;
      }),
      listarUsuarios().catch((error) => {
        console.error("Erro ao listar usuários no Histórico:", error);
        return [];
      }),
    ]);
    const enriquecidas = atribuirIdsOcorrencias(ocLista, empLista);
    setOcorrencias(enriquecidas);
    setEmpresasList(empLista);
    setUsuariosList(usrLista);
    setLoading(false);
    await reservasPromise;
    return enriquecidas;
  }

  /**
   * Abre o GestaoNotificacaoModal para retentar o envio da notificação de gestão
   * de uma ocorrência que já foi processada mas teve falhas no WhatsApp.
   * Filtra apenas os destinatários que falharam para não reincidir sobre os que já receberam.
   */
  async function reabrirNotificacaoGestao(oc: Ocorrencia) {
    const empresaObjeto = empresasList.find(
      (e) => normalizar(e.nomeEmpresa) === normalizar(oc.empresa),
    );

    if (!empresaObjeto) {
      toast.error("Empresa não encontrada para retentar a notificação.");
      return;
    }

    // Determina o evento a partir do tipo da ocorrência, para reusar a mesma regra de
    // habilitação por tipo de mensagem na busca de destinatários "frescos".
    const evento: EventoNotificacaoGestao = oc.cancelarCliente
      ? "cancelado"
      : oc.suspenderCliente
        ? "suspenso"
        : oc.alerta
          ? "alerta"
          : oc.retornarEsteira
            ? "retorno"
            : oc.retirarAlerta
              ? "alerta_retirado"
              : "conclusao";

    // Filtra só os que falharam (se houver registro) — caso contrário reusa todos
    const falhos = (oc.whatsappDestinatarios ?? []).filter(
      (d) => d.status === "falhou",
    );
    const alvos: { nome: string; telefone: string }[] =
      falhos.length > 0
        ? falhos.map((d) => ({ nome: d.nome, telefone: d.telefone }))
        : await obterDestinatariosGestao(empresaObjeto, evento).then(
            ({ destinatarios }) => destinatarios,
          );

    if (alvos.length === 0) {
      toast.error("Nenhum destinatário encontrado para retentar o envio.");
      return;
    }

    // Reconstrói a mensagem com base no tipo da ocorrência
    let mensagem: string;
    if (evento === "cancelado") {
      mensagem = montarMensagemCanceladoGestao(empresaObjeto, oc.id);
    } else if (evento === "suspenso") {
      mensagem = montarMensagemSuspensaoGestao(empresaObjeto, oc.id);
    } else if (evento === "alerta") {
      mensagem = montarMensagemAlertaGestao(empresaObjeto, oc.id);
    } else if (evento === "retorno") {
      mensagem = montarMensagemRetornoEsteiraGestao(
        empresaObjeto,
        oc.id,
        !!oc.retirarAlerta,
      );
    } else if (evento === "alerta_retirado") {
      mensagem = montarMensagemAlertaRetiradoGestao(empresaObjeto, oc.id);
    } else {
      mensagem = montarMensagemConclusaoEsteiraGestao(empresaObjeto, oc.id);
    }

    setGestaoDestinatarios(alvos);
    setGestaoAvisos([]);
    setGestaoMensagem(mensagem);
    setGestaoOcorrenciaId(oc.id);
    setGestaoOcorrenciaEvento(evento);
    setGestaoConclusaoEmpresaId(
      evento === "conclusao" || evento === "cancelado"
        ? empresaObjeto.id
        : undefined,
    );
    setGestaoConfirmModalOpen(true);
  }

  function podeNotificarTreinamento(oc: Ocorrencia) {
    const empresa = empresasList.find(
      (e) => normalizar(e.nomeEmpresa) === normalizar(oc.empresa),
    );
    return (
      isTreinamentoRealizado(oc) &&
      !oc.temaForaEsteira &&
      !!empresa &&
      !empresa.isOngoing &&
      !isEmpresaInterna(empresa)
    );
  }

  /**
   * Abre o whatsappConfirmModalOpen para retentar o envio da notificação de Esteira
   * (Treinamento) para o cliente.
   */
  async function reabrirNotificacaoEsteira(oc: Ocorrencia) {
    const empresaObjeto = empresasList.find(
      (e) => normalizar(e.nomeEmpresa) === normalizar(oc.empresa),
    );
    if (!empresaObjeto) {
      toast.error("Empresa não encontrada para retentar a notificação.");
      return;
    }

    const falhos = (oc.whatsappDestinatarios ?? []).filter(
      (d) => d.status === "falhou",
    );

    let alvos: { nome: string; telefone: string }[];
    if (falhos.length > 0) {
      alvos = falhos.map((d) => ({ nome: d.nome, telefone: d.telefone }));
    } else if (
      oc.whatsappDestinatarios &&
      oc.whatsappDestinatarios.length > 0
    ) {
      alvos = oc.whatsappDestinatarios.map((d) => ({
        nome: d.nome,
        telefone: d.telefone,
      }));
    } else {
      // Ocorrência sem envio registrado (ex: usuário escolheu "Não enviar" na hora) —
      // busca os contatos do cliente novamente, do mesmo jeito que no envio original.
      alvos = obterDestinatariosCliente(empresaObjeto);
    }

    if (alvos.length === 0) {
      toast.error(
        "O cliente não possui telefone de contato cadastrado para envio do WhatsApp.",
      );
      return;
    }

    const temas = oc.temaOcorrencia ?? [];
    const [year, month, day] = obterDataRealizacaoTreinamento(oc).split("-");
    const dataCompleta = `${day}/${month}/${year}`;

    const temasParaMensagem = temas.filter(
      (t) =>
        t.trim().toLowerCase() !== "inicio" &&
        t.trim().toLowerCase() !== "conclusao",
    );
    const plural = temasParaMensagem.length > 1;
    const textoMensagem = `Olá, *${PLACEHOLDER_NOME}*! 🚀\nSeu treinamento sobre ${plural ? "os temas" : "o tema"} *${temasParaMensagem.join(", ")}* foi registrado com sucesso em *${dataCompleta}*.\n\nConfira acima a sua esteira de evolução atualizada:`;

    setPendingWhatsAppMessage({
      ocorrenciaId: oc.id!,
      // Oferece também os demais números cadastrados, mesmo se o envio
      // anterior tiver sido feito apenas para parte deles.
      destinatarios: [
        ...new Map(
          [...alvos, ...obterDestinatariosCliente(empresaObjeto)].map((d) => [
            d.telefone,
            d,
          ]),
        ).values(),
      ],
      telefonesSelecionados: alvos.map((d) => d.telefone),
      empresaNome: empresaObjeto.nomeEmpresa,
      temas,
      dataStr: dataCompleta,
      empresaObjeto: empresaObjeto,
    });
    setEditedWhatsAppText(textoMensagem);
    setSendConveyorImage(true);
    setWhatsappConfirmModalOpen(true);
  }

  async function salvarNovaAtualizacao() {
    if (!novaDescricaoAtual.trim()) {
      toast.error("Preencha a descrição da atualização.");
      return;
    }
    if (!selecionada?.id) {
      toast.error(
        "Não foi possível localizar a ocorrência para registrar a atualização.",
      );
      return;
    }

    const atualizacoesAntigas = selecionada.atualizacoes ?? [];
    const atualizado = {
      ...selecionada,
      atualizacoes: [
        ...atualizacoesAntigas,
        {
          descricao: novaDescricaoAtual.trim(),
          updatedAt: Date.now(),
          responsavel: formatarNome(userName),
        },
      ],
    };

    setSalvando(true);
    try {
      let atualizadoLocal: Ocorrencia;
      if (selecionada.validacaoTentativaId) {
        const resultado = await adicionarAtualizacaoValidacao(
          selecionada.id,
          novaDescricaoAtual.trim(),
        );
        atualizadoLocal = { ...selecionada, ...resultado };
      } else {
        await salvarOcorrencia(atualizado);
        atualizadoLocal = { ...atualizado, updatedAt: Date.now() };
      }
      setOcorrencias((atuais) =>
        atuais.map((ocorrencia) =>
          ocorrencia.id === atualizado.id ? atualizadoLocal : ocorrencia,
        ),
      );
      setSelecionada(atualizadoLocal);
      setNovaAtualizacaoAberta(false);
      setNovaDescricaoAtual("");
      setNovoResponsavelAtual("");
      toast.success("Atualização incluída!");
    } catch (error) {
      console.error("Erro ao registrar atualização:", error);
      toast.error(
        error instanceof Error
          ? `Não foi possível registrar a atualização: ${error.message}`
          : "Não foi possível registrar a atualização.",
      );
    } finally {
      setSalvando(false);
    }
  }

  async function salvarEdicaoAtualizacao(index: number) {
    if (!editingUpdateText.trim()) {
      toast.error("A descrição da atualização não pode ser vazia.");
      return;
    }

    const copy = [...(selecionada!.atualizacoes ?? [])];
    // Corrigir o texto não muda a data nem o autor do comentário original.
    copy[index] = {
      ...copy[index],
      descricao: editingUpdateText.trim(),
    };

    const atualizado = {
      ...selecionada!,
      atualizacoes: copy,
    };

    setSalvando(true);
    try {
      await salvarOcorrencia(atualizado);
      const novasOcs = await carregar();
      const updatedSelected = novasOcs.find((o) => o.id === selecionada!.id);
      setSelecionada(updatedSelected || atualizado);
      setEditingUpdateIdx(null);
      setEditingUpdateText("");
      toast.success("Atualização editada com sucesso!");
    } catch (error) {
      console.error("Erro ao salvar edição da atualização:", error);
      toast.error("Erro ao salvar as alterações.");
    } finally {
      setSalvando(false);
    }
  }

  async function excluirAtualizacao(index: number) {
    if (!selecionada) return;

    toast("Tem certeza que deseja excluir esta atualização?", {
      action: {
        label: "Excluir",
        onClick: async () => {
          const copy = [...(selecionada.atualizacoes ?? [])];
          copy.splice(index, 1);

          const atualizado = {
            ...selecionada,
            atualizacoes: copy,
          };

          setSalvando(true);
          try {
            await salvarOcorrencia(atualizado);
            const novasOcs = await carregar();
            const updatedSelected = novasOcs.find(
              (o) => o.id === selecionada.id,
            );
            setSelecionada(updatedSelected || atualizado);
            toast.success("Atualização excluída com sucesso!");
          } catch (error) {
            console.error("Erro ao excluir atualização:", error);
            toast.error("Erro ao excluir a atualização.");
          } finally {
            setSalvando(false);
          }
        },
      },
      cancel: { label: "Cancelar", onClick: () => {} },
      duration: 10000,
    });
  }

  function fecharDetalhe() {
    setSelecionada(null);
    setNovaAtualizacaoAberta(false);
    setNovaDescricaoAtual("");
    setNovoResponsavelAtual("");
  }

  async function salvarEdicaoCsat(index: number) {
    if (!selecionada?.id) return;
    setSalvando(true);
    try {
      const dados =
        editingCsatNota > 0
          ? await editarRespostaCsatNota(
              selecionada.id,
              index,
              editingCsatNota,
              editingCsatOpiniao.trim(),
            )
          : await editarRespostaCsat(
              selecionada.id,
              index,
              editingCsatExperiencia,
              editingCsatOpiniao.trim(),
            );
      setSelecionada({
        ...selecionada,
        csatRespostas: dados.csatRespostas,
        treinamentoResultados: dados.treinamentoResultados,
      });
      await carregar(true);
      setEditingCsatIdx(null);
      setEditingCsatOpiniao("");
      setEditingCsatNota(0);
      toast.success("Avaliação do CSAT atualizada com sucesso!");
    } catch (error) {
      console.error("Erro ao editar avaliação do CSAT:", error);
      toast.error(
        error instanceof Error ? error.message : "Erro ao salvar a avaliação.",
      );
    } finally {
      setSalvando(false);
    }
  }

  useEffect(() => {
    carregar(false)
      .catch((error) => {
        console.error("Erro ao sincronizar o histórico:", error);
        toast.error(
          "Não foi possível sincronizar o histórico. Tente atualizar a página.",
        );
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (selecionada) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [selecionada]);

  useEffect(() => {
    if (editandoId) return;

    if (form.tipo === "Treinamento") {
      if (usarTemplate && !form.descricao.trim()) {
        setForm((f) => ({ ...f, descricao: TEMPLATE_TREINAMENTO }));
      }
    } else {
      if (form.descricao === TEMPLATE_TREINAMENTO) {
        setForm((f) => ({ ...f, descricao: "" }));
      }
    }
  }, [form.tipo, form.descricao, editandoId, usarTemplate]);

  useEffect(() => {
    if (editandoId) return;

    if (form.tipo !== "Treinamento") {
      setUsarTemplate(true);
    }
  }, [form.tipo, editandoId]);

  function set(campo: keyof typeof EMPTY, valor: string) {
    setForm((f) => {
      const next = { ...f, [campo]: valor };
      if (campo === "empresa") {
        next.temaOcorrencia = [];
        next.conclusaoUnilateralCapacitacao = false;
        next.cancelarCliente = false;
        setTemasRevisados([]);
        setIsRevisao(false);
        setTemaOcorrenciaOngoingText("");
      }
      if (
        campo === "tipo" &&
        f.tipo !== valor &&
        (f.tipo === "Treinamento" || f.tipo === "Dúvida" || f.tipo === "Solicitação")
      ) {
        // Assuntos e temas de um tipo não valem para outro: sem limpar, seriam gravados junto.
        next.temaOcorrencia = [];
        setBuscaAssunto("");
        setTemasRevisados([]);
        setIsRevisao(false);
        setTemaOcorrenciaOngoingText("");
      }
      if (campo === "tipo" && f.tipo !== valor && valor !== "Problema") {
        next.chamadoAberto = false;
        next.chamadoDescricao = "";
        next.chamadoLink = "";
      }
      if (campo === "tipo" && f.tipo !== valor && valor !== "Follow up final") {
        next.followUpResultadoAnalise = "";
        next.followUpStatusContato = "";
        next.followUpProximaAcao = "";
        next.followUpEncaminharSuporte = false;
      }
      if (campo === "tipo" && valor !== "Informativa") {
        next.conclusaoUnilateralCapacitacao = false;
        next.cancelarCliente = false;
      }
      return next;
    });
  }

  function abrirNovo() {
    origemPainelRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const deptos = getAllowedDepartments();
    const deptoPadrao = deptos.length === 1 ? deptos[0] : "";
    const novoForm = {
      ...EMPTY,
      empresa: empresaFiltro || "",
      responsavel: userName,
      departamento: deptoPadrao,
    };
    setForm(novoForm);
    formSnapshotRef.current = JSON.stringify(novoForm);
    setTemaOcorrenciaOngoingText("");
    setBuscaAssunto("");
    setEditandoId(null);
    setUsarTemplate(true);
    setCalculoScoreResult(null);
    setRespostasScore({ ...INITIAL_SCORE_ANSWERS });
    setDuvidasTemasHistorico([]);
    setNovaDuvidaTemaHistorico("");
    setPainelAberto(true);
    setIsRevisao(false);
    setTemasRevisados([]);
    setTemaForaEsteira(false);
  }

  function abrirValidacao(nomeEmpresa: string) {
    const empresa = empresasList.find(
      (e) => normalizar(e.nomeEmpresa) === normalizar(nomeEmpresa),
    );
    navigate(
      empresa?.id
        ? `/validacao-conhecimento?empresa=${encodeURIComponent(empresa.id)}`
        : "/validacao-conhecimento",
    );
  }

  function abrirEdicao(o: Ocorrencia) {
    if (!podeEditarOcorrencia(role, cargo, o)) {
      toast.error(
        "Somente supervisores podem editar ocorrências do próprio departamento.",
      );
      return;
    }
    if (o.validacaoTentativaId && role !== "master") {
      toast.info(
        "Esta ocorrência registra uma tentativa concluída da Validação do conhecimento e só pode ser editada por um Master.",
        {
          action: {
            label: "Abrir validação",
            onClick: () => abrirValidacao(o.empresa),
          },
        },
      );
      return;
    }
    origemPainelRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const treinamento = lerTemasTreinamento(
      o.temaOcorrencia ?? [],
      o.isRevisao,
    );
    const temas =
      o.tipo === "Treinamento" ? treinamento.temas : (o.temaOcorrencia ?? []);
    let dataFormatada = "";
    let hora = "";

    // Reserva de CSAT ainda pendente: dataOcorrencia é só o instante em que o
    // link foi gerado, não uma data de agendamento real. Deixar vazio pro
    // treinador preencher a data do próximo treinamento do cliente.
    const ehReservaCsatPendente = (o as any).status === "reservada";

    if (
      !ehReservaCsatPendente &&
      o.dataOcorrencia &&
      o.dataOcorrencia > 0 &&
      !isNaN(o.dataOcorrencia)
    ) {
      const d = new Date(o.dataOcorrencia);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      dataFormatada = `${year}-${month}-${day}`;
      hora = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    }

    let dataCriacaoFormatada = "";
    let horaCriacaoFormatada = "";
    if (o.createdAt && o.createdAt > 0 && !isNaN(o.createdAt)) {
      const d = new Date(o.createdAt);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      dataCriacaoFormatada = `${year}-${month}-${day}`;
      horaCriacaoFormatada = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    }

    const formEdicao: OcorrenciaForm = {
      empresa: o.empresa,
      tipo: o.tipo,
      descricao: o.descricao,
      responsavel: o.responsavel,
      departamento: o.departamento ?? "",
      dataOcorrencia: dataFormatada,
      horaOcorrencia: hora,
      temaOcorrencia: temas,
      alerta: o.alerta ?? false,
      retirarAlerta: o.retirarAlerta ?? false,
      alertaResolvidoPorId: o.alertaResolvidoPorId || "",
      alertaOriginalId: o.alertaOriginalId || "",
      gamificacaoPontoId: o.gamificacaoPontoId || "",
      treinamentoDataSolicitacao: o.treinamentoDataSolicitacao || "",
      treinamentoMotivoEspera: motivoEsperaValido(o.treinamentoMotivoEspera)
        ? o.treinamentoMotivoEspera
        : null,
      treinamentoTempoAgenda: o.treinamentoTempoAgenda || "",
      treinamentoSolicitante: o.treinamentoSolicitante || "CS",
      treinamentoNotas: o.treinamentoNotas
        ? o.treinamentoNotas.map(String)
        : [],
      treinamentoResultados: o.treinamentoResultados ?? [],
      treinamentoResultadosNotas: notasDosResultados(o),
      createdAt: dataCriacaoFormatada,
      horaCriacao: horaCriacaoFormatada,
      retornarEsteira: o.retornarEsteira ?? false,
      suspenderCliente: o.suspenderCliente ?? false,
      cancelarCliente: o.cancelarCliente ?? false,
      csatSuporte: o.csatSuporte ?? "",
      csatSuporteNota: notaCsatValida(o.csatSuporteNota)
        ? o.csatSuporteNota
        : null,
      chamadoAberto: o.chamadoAberto ?? false,
      chamadoDescricao: o.chamadoDescricao ?? "",
      chamadoLink: o.chamadoLink ?? "",
      followUpResultadoAnalise: o.followUpResultadoAnalise ?? "",
      followUpStatusContato: o.followUpStatusContato ?? "",
      followUpProximaAcao: o.followUpProximaAcao ?? "",
      followUpEncaminharSuporte: o.followUpEncaminharSuporte ?? false,
      conclusaoUnilateralCapacitacao: o.conclusaoUnilateralCapacitacao ?? false,
    };
    setForm(formEdicao);
    formSnapshotRef.current = JSON.stringify(formEdicao);
    setTemaOcorrenciaOngoingText(temas.join(", "));
    setBuscaAssunto("");
    setEditandoId(o.id ?? null);
    setCalculoScoreResult(null);
    setRespostasScore({ ...INITIAL_SCORE_ANSWERS });
    setDuvidasTemasHistorico([]);
    setNovaDuvidaTemaHistorico("");
    setPainelAberto(true);
    setIsRevisao(o.tipo === "Treinamento" && treinamento.isRevisao);
    setTemasRevisados(
      o.tipo === "Treinamento" ? treinamento.temasRevisados : [],
    );
    setTemaForaEsteira(o.temaForaEsteira ?? false);
  }

  function cancelar(opts?: { skipConfirmacao?: boolean }) {
    if (salvando && !opts?.skipConfirmacao) return;
    const houveAlteracao = JSON.stringify(form) !== formSnapshotRef.current;
    if (!opts?.skipConfirmacao && houveAlteracao) {
      setConfirmarDescarteAberto(true);
      return;
    }
    setConfirmarDescarteAberto(false);
    setTemasRevisados([]);
    setPainelAberto(false);
    setForm({ ...EMPTY });
    setTemaOcorrenciaOngoingText("");
    setBuscaAssunto("");
    setEditandoId(null);
    setUsarTemplate(true);
    setCalculoScoreResult(null);
    setRespostasScore({ ...INITIAL_SCORE_ANSWERS });
    setDuvidasTemasHistorico([]);
    setNovaDuvidaTemaHistorico("");
    setIsRevisao(false);
    setTemaForaEsteira(false);
    const destinoFoco = origemPainelRef.current?.isConnected
      ? origemPainelRef.current
      : novaOcorrenciaRef.current;
    destinoFoco?.focus({ preventScroll: true });
  }

  function normalizar(str: string) {
    return str.trim().toLowerCase().replace(/&amp;/g, "&").replace(/\s+/g, " ");
  }

  async function salvar() {
    if (salvando || salvarEmAndamentoRef.current) return;
    salvarEmAndamentoRef.current = true;
    try {
      await salvarFormulario();
    } catch (error) {
      console.error("Erro ao salvar ocorrência:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar a ocorrência. Tente novamente.",
      );
    } finally {
      salvarEmAndamentoRef.current = false;
      setSalvando(false);
    }
  }

  async function salvarFormulario() {
    const ocorrenciaOriginalParaPermissao = editandoId
      ? ocorrencias.find((ocorrencia) => ocorrencia.id === editandoId)
      : undefined;
    if (
      editandoId &&
      !reservaEditando &&
      (!ocorrenciaOriginalParaPermissao ||
        !podeEditarOcorrencia(role, cargo, ocorrenciaOriginalParaPermissao))
    ) {
      toast.error(
        "Somente supervisores podem editar ocorrências do próprio departamento.",
      );
      return;
    }
    if (
      reservaEditando &&
      (form.empresa !== reservaEditando.empresa ||
        form.tipo !== "Treinamento" ||
        form.departamento !== "Treinamento")
    ) {
      toast.error(
        "A reserva de CSAT deve ser registrada como treinamento do cliente original.",
      );
      return;
    }
    const responsavelFinal = formatarNome(
      editandoId ? form.responsavel : userName,
    );

    if (
      !editandoValidacao &&
      form.tipo === "Treinamento" &&
      (form.temaOcorrencia ?? []).some(isTemaRegistradoPelaValidacao)
    ) {
      toast.error(
        "Validação do conhecimento e Certificado Systemsat são registrados pelo módulo Validação do conhecimento. A esteira avança apenas após aprovação na avaliação (80% ou mais).",
      );
      return;
    }

    if (
      !form.empresa.trim() ||
      (!form.tipo && !editandoImportadaSsx) ||
      !form.departamento ||
      !form.descricao.trim()
    ) {
      toast.error("Preencha empresa, tipo, departamento e descrição.");
      return;
    }

    const empresaObjeto = empresasList.find(
      (e) => normalizar(e.nomeEmpresa) === normalizar(form.empresa),
    );

    const ocorrenciaOriginal = editandoId
      ? ocorrencias.find((o) => o.id === editandoId) || reservaEditando
      : null;
    const origemTreinamento = reservaEditando ? null : ocorrenciaOriginal;
    const concluirUnilateralmente =
      !reservaEditando &&
      (role === "master" || role === "treinador" || role === "cs") &&
      form.tipo === "Informativa" &&
      form.conclusaoUnilateralCapacitacao === true &&
      ocorrenciaOriginal?.conclusaoUnilateralCapacitacao !== true;
    // Cancelar o cliente pela Informativa (antes era o checkbox do cadastro na Home).
    // Master, Treinador e CS. O cancelamento é definitivo: não há reativação
    // (ver também server/src/domain/regrasAcessoDados.ts e salvarEmpresas).
    const podeCancelarCliente =
      !reservaEditando &&
      (role === "master" || role === "treinador" || role === "cs");
    const podeAlterarCancelamento =
      podeCancelarCliente && form.tipo === "Informativa";
    const cancelarClienteAgora =
      podeAlterarCancelamento &&
      form.cancelarCliente === true &&
      ocorrenciaOriginal?.cancelarCliente !== true;

    if (!empresaObjeto) {
      toast.error(
        "A empresa especificada não foi encontrada. Selecione uma empresa cadastrada válida.",
      );
      return;
    }
    if (concluirUnilateralmente && !empresaObjeto.id) {
      toast.error(
        "Selecione um cadastro válido para concluir a capacitação unilateralmente.",
      );
      return;
    }
    if (bloquearTreinamentoSuspenso(empresaObjeto, form, origemTreinamento)) {
      toast.error(MENSAGEM_TREINAMENTO_SUSPENSO);
      return;
    }
    if (cancelarClienteAgora && concluirUnilateralmente) {
      toast.error(
        "Escolha só uma ação: cancelar o cliente ou concluir a capacitação unilateralmente.",
      );
      return;
    }
    if (cancelarClienteAgora && !empresaObjeto.id) {
      toast.error("Selecione um cadastro válido para cancelar o cliente.");
      return;
    }
    // Cancelar ou concluir unilateralmente tira o cliente dos Suspensos: a suspensão é
    // encerrada junto, e esta ocorrência não suspende nem "retorna à esteira".
    const encerraSuspensaoNestaOcorrencia =
      (cancelarClienteAgora && !empresaObjeto.isCancelled) ||
      concluirUnilateralmente;
    const historicoEmpresaObjeto = ocorrencias.filter(
      (o) =>
        o.id !== editandoId &&
        normalizar(o.empresa) === normalizar(empresaObjeto.nomeEmpresa),
    );
    const camposEncerrarSuspensao = encerraSuspensaoNestaOcorrencia
      ? alteracoesEncerrarSuspensao(empresaObjeto, historicoEmpresaObjeto)
      : null;

    // Empresas internas (ex.: Systemsat) permitem registrar ocorrências para
    // fins de histórico, mas não devem disparar automações de esteira/WhatsApp
    // nem notificações de gestão, já que não são clientes reais.
    const empresaInterna = isEmpresaInterna(empresaObjeto);

    const CanceladoOuAusente = (form.temaOcorrencia ?? []).some(
      (t) =>
        t.trim().toLowerCase() === "cancelado" ||
        t.trim().toLowerCase() === "ausente",
    );

    if (form.tipo === "Treinamento") {
      if (normalizarTemasTreinamento(form.temaOcorrencia ?? []).length === 0) {
        toast.error("Selecione ao menos um tema de treinamento.");
        return;
      }
      if (!form.treinamentoDataSolicitacao) {
        toast.error("Preencha a data de solicitação.");
        return;
      }
      if (!CanceladoOuAusente && !form.treinamentoTempoAgenda?.trim()) {
        toast.error("Preencha o tempo de agenda.");
        return;
      }
      if (!form.treinamentoSolicitante) {
        toast.error("Selecione quem solicitou o treinamento.");
        return;
      }

      const rawResultados = form.treinamentoResultados ?? [];
      const hasInvalidResultado = rawResultados.some(
        (r) => r !== "Bom" && r !== "Ruim",
      );
      if (hasInvalidResultado) {
        toast.error(
          "Selecione de 1 a 5 estrelas em cada resultado de CSAT adicionado.",
        );
        return;
      }
    }

    if (form.tipo === "Checkpoint" && !form.dataOcorrencia) {
      toast.error("A data do checkpoint é obrigatória.");
      return;
    }

    if (form.tipo === "Dúvida" && (form.temaOcorrencia ?? []).length === 0) {
      toast.error("Selecione ao menos um assunto da dúvida.");
      return;
    }

    if (
      form.tipo === "Problema" &&
      form.chamadoAberto &&
      !form.chamadoDescricao?.trim()
    ) {
      toast.error(
        "Descreva qual o problema que está sendo resolvido pelo chamado.",
      );
      return;
    }

    if (form.tipo === "Follow up final") {
      if (!form.followUpResultadoAnalise) {
        toast.error("Selecione o resultado da análise de aplicação.");
        return;
      }
      if (!form.followUpStatusContato) {
        toast.error("Selecione o status do contato.");
        return;
      }
      if (
        form.followUpStatusContato === "Contato bem-sucedido" &&
        !form.followUpProximaAcao
      ) {
        toast.error("Selecione a próxima ação.");
        return;
      }
    }

    const isOngoing = empresaObjeto.isOngoing ?? false;
    // Mesma regra do botão "Calcular Score do Cliente": não exige score de quem já
    // está na esteira "Clientes concluídos" (ver isSelectedEmpresaConcluida).
    const isConcluida =
      !empresaObjeto.isOngoing &&
      !empresaObjeto.isSuspended &&
      !empresaObjeto.isCancelled &&
      empresaObjeto.conclusaoUnilateralCapacitacao !== true &&
      !!empresaObjeto.dataFinalizacao?.trim() &&
      !!empresaObjeto.dataFollowUpFinal?.trim();

    if (
      isTreinador &&
      !editandoId &&
      form.tipo === "Treinamento" &&
      !calculoScoreResult &&
      !isOngoing &&
      !isConcluida &&
      !CanceladoOuAusente
    ) {
      toast.error(
        "O cálculo de score é obrigatório para ocorrências do tipo Treinamento.",
      );
      return;
    }

    let timestamp = 0;
    if (form.dataOcorrencia) {
      const [year, month, day] = form.dataOcorrencia.split("-").map(Number);
      const [hours, minutes] = (form.horaOcorrencia || "00:00")
        .split(":")
        .map(Number);
      timestamp = new Date(year, month - 1, day, hours, minutes).getTime();
    } else if (form.tipo === "Gol") {
      timestamp = Date.now();
    }

    const novaDescricao = form.descricao.trim();

    // Dado antigo (modelo de nota 1 a 5): preservado como está no registro
    // original quando em edição, já que o formulário não permite mais editá-lo.
    const computedMedia: number | null =
      ocorrenciaOriginal?.treinamentoNotaMedia ?? null;
    const validNotas: number[] = ocorrenciaOriginal?.treinamentoNotas ?? [];
    // Bom/Ruim continua sendo gravado (derivado das estrelas) para os indicadores existentes.
    const notasForm = notasDoForm(form);
    const resultadosComNota = (form.treinamentoResultados ?? [])
      .map((resultado, i) => ({ resultado, nota: notasForm[i] }))
      .filter(
        (item): item is { resultado: "Bom" | "Ruim"; nota: number | null } =>
          item.resultado === "Bom" || item.resultado === "Ruim",
      );
    const validResultados = resultadosComNota.map((item) => item.resultado);
    const notasResultados = resultadosComNota.map((item) =>
      notaCsatValida(item.nota) ? item.nota : null,
    );
    const csatSuporteNota =
      form.departamento === "Suporte" && notaCsatValida(form.csatSuporteNota)
        ? form.csatSuporteNota
        : undefined;

    // Marca individualmente os temas revisados, inclusive nas agendas mistas.
    const treinamento = prepararTemasTreinamento(
      form.temaOcorrencia ?? [],
      temasRevisados,
      isRevisao,
    );
    const temaOcorrenciaFinal =
      form.tipo === "Treinamento"
        ? treinamento.temaOcorrencia
        : (form.temaOcorrencia ?? []);

    let finalCreatedAt: number | undefined = undefined;
    if (role === "master" && form.createdAt) {
      const [year, month, day] = form.createdAt.split("-").map(Number);
      const originalTime = ocorrenciaOriginal?.createdAt
        ? new Date(ocorrenciaOriginal.createdAt)
        : new Date();
      const [hours, minutes] = form.horaCriacao
        ? form.horaCriacao.split(":").map(Number)
        : [originalTime.getHours(), originalTime.getMinutes()];
      finalCreatedAt = new Date(
        year,
        month - 1,
        day,
        hours,
        minutes,
        form.horaCriacao ? 0 : originalTime.getSeconds(),
        form.horaCriacao ? 0 : originalTime.getMilliseconds(),
      ).getTime();
    } else if (ocorrenciaOriginal?.createdAt) {
      finalCreatedAt = ocorrenciaOriginal.createdAt;
    } else if (form.tipo === "Treinamento") {
      // Mantém a realização consistente com a pergunta, inclusive se o modal atravessar a meia-noite.
      finalCreatedAt = obterInstanteRealizacaoTreinamento({});
    }

    const dataRealizacaoStr =
      form.tipo === "Treinamento"
        ? obterDataRealizacaoTreinamento({ createdAt: finalCreatedAt })
        : "";

    const avaliacaoEspera = avaliarMotivoEsperaTreinamento({
      tipo: form.tipo,
      temas: form.temaOcorrencia,
      solicitacao: form.treinamentoDataSolicitacao,
      realizacao: dataRealizacaoStr,
      motivo: form.treinamentoMotivoEspera,
    });
    if (
      form.tipo === "Treinamento" &&
      !CanceladoOuAusente &&
      avaliacaoEspera.dias === null
    ) {
      toast.error(
        "Confira as datas: a solicitação deve ser válida e não pode ser posterior à realização do treinamento.",
      );
      return;
    }
    let motivoEspera = avaliacaoEspera.motivo;
    // A espera depende só das datas. Numa edição que não mexe na solicitação nem na
    // realização, o motivo fica como estava (inclusive "não informado"); se uma data
    // mudar, a pergunta volta — em nome do treinador quando quem edita é outra pessoa.
    // A conclusão de reserva do CSAT registra o treinamento agora e continua perguntando.
    const editorEhResponsavel =
      normalizar(formatarNome(userName)) === normalizar(responsavelFinal);
    const datasEsperaInalteradas =
      !!editandoId &&
      !reservaEditando &&
      !!ocorrenciaOriginal &&
      (ocorrenciaOriginal.treinamentoDataSolicitacao || "") ===
        (form.treinamentoDataSolicitacao || "") &&
      obterDataRealizacaoTreinamento(ocorrenciaOriginal) === dataRealizacaoStr;
    if (
      avaliacaoEspera.precisaConfirmar &&
      avaliacaoEspera.dias !== null &&
      datasEsperaInalteradas
    ) {
      motivoEspera = motivoEsperaValido(
        ocorrenciaOriginal?.treinamentoMotivoEspera,
      )
        ? ocorrenciaOriginal.treinamentoMotivoEspera
        : null;
    } else if (
      avaliacaoEspera.precisaConfirmar &&
      avaliacaoEspera.dias !== null
    ) {
      motivoEspera = await perguntarMotivoEspera(
        avaliacaoEspera.dias,
        editorEhResponsavel ? undefined : responsavelFinal,
      );
      if (!motivoEsperaValido(motivoEspera)) return;
      setForm((anterior) => ({
        ...anterior,
        treinamentoMotivoEspera: motivoEspera,
      }));
    }

    const base: Ocorrencia = {
      ...form,
      createdAt: finalCreatedAt,
      empresa: form.empresa.trim(),
      descricao: novaDescricao,
      responsavel: responsavelFinal,
      dataOcorrencia: timestamp,
      treinamentoMotivoEspera: motivoEspera,
      atualizacoes: ocorrenciaOriginal?.atualizacoes ?? [],
      scoreCalculado: calculoScoreResult
        ? calculoScoreResult.isNeutro
          ? null
          : calculoScoreResult.score
        : ocorrenciaOriginal?.scoreCalculado,
      scoreAnswers: calculoScoreResult
        ? calculoScoreResult.isNeutro
          ? null
          : respostasScore
        : ocorrenciaOriginal?.scoreAnswers,
      scoreAjustePercepcao: calculoScoreResult
        ? (calculoScoreResult.ajustePercepcao ?? null)
        : ocorrenciaOriginal?.scoreAjustePercepcao,
      temaOcorrencia: temaOcorrenciaFinal,
      isRevisao:
        form.tipo === "Treinamento" ? treinamento.isRevisao : undefined,
      conclusaoUnilateralCapacitacao:
        role === "master" || role === "treinador" || role === "cs"
          ? form.tipo === "Informativa" &&
            form.conclusaoUnilateralCapacitacao === true
          : ocorrenciaOriginal?.conclusaoUnilateralCapacitacao || undefined,
      cancelarCliente: podeCancelarCliente
        ? form.tipo === "Informativa" && form.cancelarCliente === true
        : ocorrenciaOriginal?.cancelarCliente,
      ...(encerraSuspensaoNestaOcorrencia
        ? { suspenderCliente: false, retornarEsteira: false }
        : {}),
      temaForaEsteira:
        form.tipo === "Treinamento" ? temaForaEsteira : undefined,
      csatSuporte:
        csatSuporteNota !== undefined
          ? resultadoDaNota(csatSuporteNota)
          : form.departamento === "Suporte" && form.csatSuporte
            ? form.csatSuporte
            : undefined,
      csatSuporteNota,
      chamadoAberto:
        form.tipo === "Problema" ? (form.chamadoAberto ?? false) : undefined,
      chamadoDescricao:
        form.tipo === "Problema" && form.chamadoAberto
          ? form.chamadoDescricao?.trim()
          : undefined,
      chamadoLink:
        form.tipo === "Problema" && form.chamadoAberto
          ? form.chamadoLink?.trim() || undefined
          : undefined,
      followUpResultadoAnalise:
        form.tipo === "Follow up final"
          ? form.followUpResultadoAnalise || undefined
          : undefined,
      followUpStatusContato:
        form.tipo === "Follow up final"
          ? form.followUpStatusContato || undefined
          : undefined,
      followUpProximaAcao:
        form.tipo === "Follow up final" &&
        form.followUpStatusContato === "Contato bem-sucedido"
          ? form.followUpProximaAcao || undefined
          : undefined,
      followUpEncaminharSuporte:
        form.tipo === "Follow up final" &&
        form.followUpStatusContato === "Contato bem-sucedido" &&
        form.followUpProximaAcao !== "Reforço de treinamento"
          ? (form.followUpEncaminharSuporte ?? false)
          : undefined,
      ...(form.tipo === "Treinamento"
        ? {
            treinamentoDataSolicitacao: form.treinamentoDataSolicitacao,
            treinamentoTempoAgenda: form.treinamentoTempoAgenda,
            treinamentoSolicitante: form.treinamentoSolicitante,
            // Modelo antigo (nota 1-5): preservado sem alteração, ver acima.
            treinamentoNotas: validNotas.length > 0 ? validNotas : undefined,
            treinamentoNotaMedia: computedMedia,
            // Modelo atual (Bom/Ruim)
            treinamentoResultados:
              validResultados.length > 0 ? validResultados : undefined,
            treinamentoResultadosNotas: notasResultados.some((n) => n !== null)
              ? notasResultados
              : undefined,
          }
        : {
            treinamentoDataSolicitacao: undefined,
            treinamentoTempoAgenda: undefined,
            treinamentoSolicitante: undefined,
            treinamentoNotas: undefined,
            treinamentoNotaMedia: undefined,
            treinamentoResultados: undefined,
            treinamentoResultadosNotas: undefined,
            gamificacaoPontoId: undefined,
          }),
    };

    if (editandoValidacao && editandoId && ocorrenciaOriginal) {
      // Sem efeitos colaterais do fluxo comum (score, esteira, alertas, WhatsApp): a
      // avaliação já foi registrada; aqui só se corrigem os dados da ocorrência.
      const treinadorResponsavel = usuariosList.find(
        (u) =>
          (u.role === "master" || u.role === "treinador") &&
          formatarNome(u.nome).toLowerCase() ===
            formatarNome(responsavelFinal).toLowerCase(),
      );
      setSalvando(true);
      await editarOcorrenciaValidacao(
        editandoId,
        {
          descricao: base.descricao,
          departamento: base.departamento,
          responsavel: base.responsavel,
          dataOcorrencia: base.dataOcorrencia ?? 0,
          createdAt: base.createdAt ?? ocorrenciaOriginal.createdAt ?? 0,
          treinamentoDataSolicitacao: base.treinamentoDataSolicitacao ?? "",
          treinamentoTempoAgenda: (base.treinamentoTempoAgenda ?? "").trim(),
          treinamentoSolicitante: base.treinamentoSolicitante ?? "",
          treinamentoMotivoEspera: motivoEsperaValido(motivoEspera)
            ? motivoEspera
            : null,
          treinamentoResultados: validResultados,
        },
        {
          treinadorId: treinadorResponsavel?.uid,
          updatedAtEsperado: ocorrenciaOriginal.updatedAt,
        },
      );
      await carregar();
      cancelar({ skipConfirmacao: true });
      toast.success("Ocorrência atualizada!");
      return;
    }

    if (exigeClienteAtivoParaTreinamento(form, origemTreinamento)) {
      if (!empresaObjeto.id) {
        toast.error(
          "Selecione um cliente cadastrado válido para registrar o treinamento.",
        );
        return;
      }
      // Confere o cadastro atual antes de qualquer ponto, cálculo ou notificação.
      setSalvando(true);
      await validarClienteParaNovoTreinamento(
        empresaObjeto.id,
        empresaObjeto.nomeEmpresa,
      );
    }
    setSalvando(true);

    if (calculoScoreResult) {
      const antigoScore = empresaObjeto.score;
      const antigoTipo = empresaObjeto.tipo;
      const novoScore = calculoScoreResult.score;
      const novoTipo = calculoScoreResult.tipo;

      // Atualiza só o score: não sobrescreve uma suspensão feita em outra sessão.
      await salvarEmpresas({
        id: empresaObjeto.id,
        score: novoScore,
        tipo: novoTipo,
        scoreAnswers: calculoScoreResult.isNeutro ? null : respostasScore,
        scoreContadoresPerda: calculoScoreResult.isNeutro
          ? undefined
          : calculoScoreResult.contadores,
        scoreAjustePercepcao: calculoScoreResult.ajustePercepcao ?? null,
        duvidasTemasAnteriores: calculoScoreResult.isNeutro
          ? empresaObjeto.duvidasTemasAnteriores
          : duvidasTemasHistorico,
        updatedAt: Date.now(),
      });

      // Gera a ocorrência se for o primeiro cálculo OU se o tipo mudou (desde que não seja marcado como Neutro).
      const isPrimeiroCalculo = typeof antigoScore !== "number";
      const tipoMudou = antigoTipo !== novoTipo;
      const deveGerarOcorrencia =
        (isPrimeiroCalculo || tipoMudou) && !calculoScoreResult.isNeutro;

      if (deveGerarOcorrencia) {
        const ajusteTexto = descreverAjustePercepcao(
          calculoScoreResult.ajustePercepcao,
        );
        const linhaAjustePercepcao = ajusteTexto ? `\n${ajusteTexto}` : "";
        let descMudanca: string;
        if (isPrimeiroCalculo) {
          const marcadas = descreverRespostas(respostasScore);
          const marcadasTexto =
            marcadas.length > 0
              ? "\n\nRespostas marcadas:\n" + marcadas.join("\n")
              : "";
          descMudanca = `Cálculo inicial de score: ${novoTipo || "Neutro"}

Score atual: ${novoScore !== null ? novoScore : "Neutro"}${linhaAjustePercepcao}${marcadasTexto}`;
        } else {
          let mudancasTexto = "";
          if (empresaObjeto.scoreAnswers) {
            const mudancas = descreverMudancas(
              empresaObjeto.scoreAnswers,
              respostasScore,
            );
            if (mudancas.length > 0) {
              mudancasTexto =
                "\n\nAlterações detalhadas:\n" + mudancas.join("\n");
            }
          }

          descMudanca = `Mudança de score de ${antigoTipo || "Sem tipo"} para ${novoTipo || "Neutro"}

Score antigo: ${antigoScore !== null && antigoScore !== undefined ? antigoScore : "Sem score"}
Score atual: ${novoScore !== null ? novoScore : "Neutro"}${linhaAjustePercepcao}${mudancasTexto}`;
        }

        await salvarOcorrencia({
          empresa: form.empresa,
          tipo: "Mudança de score",
          descricao: descMudanca,
          responsavel: responsavelFinal,
          departamento: form.departamento || "CS",
          dataOcorrencia: 0,
        });
      }
    }

    // Se a ocorrência foi desmarcada como retirarAlerta mas tinha um alertaOriginalId vinculado
    if (
      editandoId &&
      !form.retirarAlerta &&
      ocorrenciaOriginal?.alertaOriginalId
    ) {
      const origDoc = ocorrencias.find(
        (o) => o.id === ocorrenciaOriginal.alertaOriginalId,
      );
      if (origDoc) {
        await salvarOcorrencia({
          ...origDoc,
          alertaResolvidoPorId: "",
        });
      }
      base.alertaOriginalId = "";
    }

    // Se a ocorrência foi desmarcada como alerta mas tinha um alertaResolvidoPorId vinculado
    if (
      editandoId &&
      !form.alerta &&
      ocorrenciaOriginal?.alertaResolvidoPorId
    ) {
      const resDoc = ocorrencias.find(
        (o) => o.id === ocorrenciaOriginal.alertaResolvidoPorId,
      );
      if (resDoc) {
        await salvarOcorrencia({
          ...resDoc,
          alertaOriginalId: "",
        });
      }
      base.alertaResolvidoPorId = "";
    }

    let pontoId = base.gamificacaoPontoId;
    // Fluxo normal (não é conclusão de reserva CSAT): o lançamento de ponto vai na mesma
    // transação do Firestore que grava a ocorrência (ver salvarOcorrencia/aplicarLancamentoPonto),
    // para os dois nunca ficarem dessincronizados se um dos dois falhar. A conclusão de
    // reserva CSAT (reservaEditando) continua tratada à parte, pelo endpoint do servidor.
    let acaoLancamentoPonto: AcaoLancamentoPonto | undefined;
    const descontoSuporteJaTratado =
      descontoSuporteJaProcessado(ocorrenciaOriginal);
    const qualificaParaDescontoSuporte = qualificaDescontoSuporte(
      empresaObjeto,
      form.tipo,
      form.departamento,
    );
    const removerDescontoSuporteId = deveRemoverDescontoSuporte(
      ocorrenciaOriginal,
      form.tipo,
      qualificaParaDescontoSuporte,
    )
      ? ocorrenciaOriginal?.gamificacaoDescontoPontoId
      : undefined;

    if (form.tipo === "Treinamento" && user?.uid) {
      const isZeroPoints = (form.temaOcorrencia ?? []).some(
        (t) =>
          t.trim().toLowerCase() === "cancelado" ||
          t.trim().toLowerCase() === "ausente",
      );
      // Valor de "Treinamento realizado" configurado pelo Master; numa edição, o valor
      // já lançado é mantido (mudar a configuração não reescreve o passado).
      const [configPontuacao, pontosAnteriores] = await Promise.all([
        obterConfigPontuacao().catch(() => lerConfigPontuacao(undefined)),
        pontoId
          ? listarLancamentosPontos()
              .then((lista) => lista.find((p) => p.id === pontoId)?.pontos)
              .catch(() => undefined)
          : Promise.resolve(undefined),
      ]);
      const pontosAAplicar = pontosTreinamento(configPontuacao, isZeroPoints, pontosAnteriores);

      const formatarDataInput = (dataStr: string) => {
        if (!dataStr) return "";
        const [y, m, d] = dataStr.split("-");
        return `${d}/${m}/${y}`;
      };

      const dataSol = formatarDataInput(form.treinamentoDataSolicitacao || "");
      const dataReal = formatarDataInput(dataRealizacaoStr);

      let finalDescricao = `Empresa: ${form.empresa.trim()} | Tema: ${(form.temaOcorrencia ?? []).join(", ")} | Solicitado: ${dataSol} | Realizado: ${dataReal} | Tempo: ${(form.treinamentoTempoAgenda || "").trim()} | Solicitante: ${form.treinamentoSolicitante || ""}`;

      if (validNotas.length > 0) {
        finalDescricao += ` | Notas: [${validNotas.join(", ")}] (Média: ${computedMedia})`;
      }

      if (validResultados.length > 0) {
        const bons = validResultados.filter((r) => r === "Bom").length;
        const ruins = validResultados.filter((r) => r === "Ruim").length;
        finalDescricao += ` | Resultados: [${validResultados.join(", ")}] (Bons: ${bons}, Ruins: ${ruins})`;
      }

      if (novaDescricao) {
        finalDescricao += ` | Obs: ${novaDescricao}`;
      }

      let finalTreinadorId = user.uid;
      let finalTreinadorNome =
        formatarNome(userName) || user.email || "Treinador";

      if (usuariosList.length > 0 && responsavelFinal) {
        const trainerObj = usuariosList.find(
          (u) =>
            formatarNome(u.nome).toLowerCase() ===
            formatarNome(responsavelFinal).toLowerCase(),
        );
        if (trainerObj) {
          finalTreinadorId = trainerObj.uid;
          finalTreinadorNome =
            formatarNome(trainerObj.nome) || trainerObj.email || "Treinador";
        }
      }

      const lancamentoDados = {
        treinadorId: finalTreinadorId,
        treinadorNome: finalTreinadorNome,
        tipoAcao: "treinamento" as const,
        pontos: pontosAAplicar,
        descricao: finalDescricao,
        criadoPorId: user.uid,
        criadoPorNome: formatarNome(userName) || user.email || "Sistema",
        treinamentoEmpresa: form.empresa.trim(),
        treinamentoTema: (form.temaOcorrencia ?? []).join(", "),
        treinamentoDataSolicitacao: form.treinamentoDataSolicitacao || "",
        treinamentoMotivoEspera: motivoEspera,
        treinamentoDataRealizacao: dataRealizacaoStr,
        treinamentoTempoAgenda: (form.treinamentoTempoAgenda || "").trim(),
        treinamentoSolicitante: form.treinamentoSolicitante || "",
        treinamentoNotas: validNotas,
        treinamentoNotaMedia: computedMedia,
        treinamentoResultados: validResultados,
      };

      const dadosComData = {
        ...lancamentoDados,
        ...(finalCreatedAt !== undefined
          ? { dataLancamento: finalCreatedAt }
          : {}),
      };

      if (reservaEditando) {
        // Conclusão de reserva CSAT: o endpoint do servidor é quem grava a ocorrência,
        // então o lançamento de ponto não pode ir na mesma transação daqui — segue
        // sendo criado/atualizado à parte, como antes.
        if (pontoId) {
          try {
            await atualizarLancamentoPonto(pontoId, dadosComData);
          } catch (error) {
            console.error("Erro ao atualizar lançamento de ponto:", error);
            pontoId = await salvarLancamentoPonto(dadosComData);
          }
        } else {
          pontoId = await salvarLancamentoPonto(dadosComData);
        }
        base.gamificacaoPontoId = pontoId;
      } else {
        acaoLancamentoPonto = pontoId
          ? { acao: "atualizar", id: pontoId, dados: dadosComData }
          : { acao: "criar", dados: dadosComData };
      }
    } else if (ocorrenciaOriginal?.gamificacaoPontoId) {
      if (reservaEditando) {
        try {
          await removerLancamentoPonto(ocorrenciaOriginal.gamificacaoPontoId);
        } catch (error) {
          console.error("Erro ao remover lançamento de ponto anterior:", error);
        }
        base.gamificacaoPontoId = "";
      } else {
        acaoLancamentoPonto = {
          acao: "remover",
          id: ocorrenciaOriginal.gamificacaoPontoId,
        };
      }
    }

    let savedId: string;
    const opcoesConclusaoUnilateral =
      concluirUnilateralmente && empresaObjeto.id
        ? {
            empresaId: empresaObjeto.id,
            dataFinalizacao: FORMATAR_DATA_BRASILIA.format(
              finalCreatedAt ?? Date.now(),
            ),
            encerrarSuspensao: camposEncerrarSuspensao,
          }
        : undefined;
    let cancelamentoAplicado = false;
    const reverterConclusaoUnilateralmente =
      !!editandoId &&
      (role === "master" || role === "treinador" || role === "cs") &&
      ocorrenciaOriginal?.conclusaoUnilateralCapacitacao === true &&
      base.conclusaoUnilateralCapacitacao !== true;
    try {
      if (reservaEditando) {
        savedId = (
          await requisicaoCsat(
            `reservas/${reservaEditando.id}/concluir`,
            base,
            true,
          )
        ).id;
      } else {
        const resultado = await salvarOcorrencia(
          editandoId ? { ...base, id: editandoId } : base,
          {
            empresaId: empresaObjeto.id,
            ...(editandoId
              ? { updatedAtEsperado: ocorrenciaOriginal?.updatedAt }
              : {}),
            ...(acaoLancamentoPonto
              ? { lancamentoPonto: acaoLancamentoPonto }
              : {}),
            ...(!reservaEditando && removerDescontoSuporteId
              ? { removerDescontoSuporteId }
              : {}),
            ...(opcoesConclusaoUnilateral
              ? {
                  concluirEsteiraUnilateralmente: opcoesConclusaoUnilateral,
                }
              : {}),
            ...(reverterConclusaoUnilateralmente
              ? { reverterConclusaoUnilateralmente: true }
              : {}),
            ...(cancelarClienteAgora && empresaObjeto.id
              ? {
                  cancelamentoCliente: {
                    empresaId: empresaObjeto.id,
                    encerrarSuspensao: camposEncerrarSuspensao,
                  },
                }
              : {}),
          },
        );
        savedId = resultado.id;
        cancelamentoAplicado = resultado.cancelamentoAplicado;
        if (acaoLancamentoPonto) pontoId = resultado.gamificacaoPontoId;
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar a ocorrência.",
      );
      return;
    }

    // Notificações automáticas (best-effort — erros não bloqueiam o fluxo)
    // Alerta: notifica quando a ocorrência *vira* alerta, seja ao criar ou ao editar.
    // Comparar com o estado anterior evita renotificar a cada salvamento de uma
    // ocorrência que já era alerta.
    if (form.alerta && !ocorrenciaOriginal?.alerta && !empresaInterna) {
      const empresaObjetoAlerta = empresasList.find(
        (e) => normalizar(e.nomeEmpresa) === normalizar(form.empresa),
      );
      if (empresaObjetoAlerta) {
        obterDestinatariosGestao(empresaObjetoAlerta, "alerta")
          .then(async ({ destinatarios, avisos }) => {
            if (destinatarios.length === 0) {
              // Nenhum destinatário de gestão encontrado — registra a falha na
              // ocorrência para que fique visível no Histórico, em vez de
              // deixar o envio silenciosamente sem status.
              try {
                await salvarOcorrencia({
                  id: savedId,
                  whatsappStatus: "sem_destinatario",
                  whatsappEnviadoEm: Date.now(),
                  whatsappDestinatarios: [],
                } as Ocorrencia);
                await carregar();
              } catch (error) {
                console.error(
                  "Erro ao registrar falha de notificação de gestão (sem destinatários):",
                  error,
                );
              }
              return;
            }
            setGestaoDestinatarios(destinatarios);
            setGestaoAvisos(avisos);
            setGestaoMensagem(
              montarMensagemAlertaGestao(empresaObjetoAlerta, savedId),
            );
            setGestaoOcorrenciaId(savedId);
            setGestaoOcorrenciaEvento("alerta");
            setGestaoConfirmModalOpen(true);
          })
          .catch((err) =>
            console.error(
              "[notificações] Falha ao montar destinatários de alerta:",
              err,
            ),
          );
      }
    }

    // Chamado aberto (tipo Problema): notifica apenas o CS Responsável — só na
    // criação, para não reenviar a cada edição da mesma ocorrência.
    if (
      !editandoId &&
      !empresaInterna &&
      form.tipo === "Problema" &&
      form.chamadoAberto &&
      form.chamadoDescricao?.trim() &&
      empresaObjeto
    ) {
      obterDestinatarioCSChamado(empresaObjeto)
        .then(async ({ destinatarios, avisos }) => {
          if (destinatarios.length === 0) {
            try {
              await salvarOcorrencia({
                id: savedId,
                chamadoWhatsappStatus: "sem_destinatario",
                chamadoWhatsappEnviadoEm: Date.now(),
                chamadoWhatsappDestinatarios: [],
              } as Ocorrencia);
              await carregar();
            } catch (error) {
              console.error(
                "Erro ao registrar falha de notificação de chamado (sem destinatários):",
                error,
              );
            }
            return;
          }
          setChamadoDestinatarios(destinatarios);
          setChamadoAvisos(avisos);
          setChamadoMensagem(
            montarMensagemChamadoAbertoCS(
              empresaObjeto,
              form.chamadoDescricao!.trim(),
              savedId,
              form.chamadoLink?.trim() || undefined,
            ),
          );
          setChamadoOcorrenciaId(savedId);
          setChamadoConfirmModalOpen(true);
        })
        .catch((err) =>
          console.error(
            "[notificações] Falha ao montar destinatário de chamado aberto:",
            err,
          ),
        );
    }

    // Contato com o Suporte ou com o Treinamento para tirar dúvida, e intervalo longo
    // entre agendas, reduzem temporariamente o score do cliente (best-effort, só na
    // criação). Regras compartilhadas com o resumo de atendimento da tela Conversas.
    if (!editandoId && empresaObjeto) {
      const avisosScore = await aplicarReducoesScoreNovaOcorrencia(
        {
          id: savedId,
          empresa: form.empresa,
          tipo: form.tipo,
          departamento: form.departamento,
          dataOcorrencia: base.dataOcorrencia,
          responsavel: responsavelFinal,
        },
        empresaObjeto,
        ocorrencias,
      );
      avisosScore.forEach((aviso) => toast.warning(aviso));
    }

    // Dúvida reclassificada (ex.: para Solicitação): devolve ao cliente o ponto de
    // score que a dúvida tinha retirado. A redução fica no cliente original da ocorrência.
    if (
      editandoId &&
      ocorrenciaOriginal &&
      ocorrenciaGeraReducaoDuvida(
        ocorrenciaOriginal.tipo,
        ocorrenciaOriginal.departamento,
      ) &&
      !ocorrenciaGeraReducaoDuvida(form.tipo, form.departamento)
    ) {
      const empresaDaReducao = empresasList.find(
        (e) =>
          normalizar(e.nomeEmpresa) === normalizar(ocorrenciaOriginal.empresa),
      );
      if (empresaDaReducao?.id) {
        try {
          const devolvido = await removerReducaoDuvidaDaOcorrencia(
            empresaDaReducao.id,
            editandoId,
          );
          if (devolvido) {
            toast.info(
              "A ocorrência deixou de ser dúvida: a redução de score do cliente foi retirada.",
            );
          }
        } catch (error) {
          console.error("Erro ao retirar a redução de score da dúvida:", error);
          toast.warning(
            "Ocorrência salva, mas não foi possível devolver o ponto de score do cliente. Confira o score do cliente.",
          );
        }
      }
    }

    // Outro tipo reclassificado como Dúvida: aplica a redução que a dúvida teria gerado na
    // criação. Os 15 dias contam da data do contato, não do momento da edição.
    if (
      editandoId &&
      ocorrenciaOriginal &&
      empresaObjeto &&
      !ocorrenciaGeraReducaoDuvida(
        ocorrenciaOriginal.tipo,
        ocorrenciaOriginal.departamento,
      ) &&
      ocorrenciaGeraReducaoDuvida(form.tipo, form.departamento) &&
      !empresaObjeto.scoreAjustesTemporarios?.some(
        (a) =>
          a.ocorrenciaId === editandoId &&
          MOTIVOS_REDUCAO_SCORE_DUVIDA.includes(a.motivo),
      )
    ) {
      try {
        const resultado = await aplicarReducaoDuvida(
          {
            id: editandoId,
            empresa: form.empresa,
            tipo: form.tipo,
            departamento: form.departamento,
            dataOcorrencia: base.dataOcorrencia ?? 0,
            responsavel: responsavelFinal,
          },
          empresaObjeto,
          base.dataOcorrencia ||
            ocorrenciaOriginal.dataOcorrencia ||
            ocorrenciaOriginal.createdAt ||
            Date.now(),
        );
        if (resultado === "aplicada") {
          toast.info(
            "A ocorrência passou a ser dúvida: o score do cliente foi reduzido em 1 ponto por 15 dias a partir da data do contato.",
          );
        } else if (resultado === "vencida") {
          toast.info(
            "A ocorrência passou a ser dúvida, mas o contato tem mais de 15 dias: o score do cliente não foi reduzido.",
          );
        }
      } catch (error) {
        console.error("Erro ao aplicar a redução de score da dúvida:", error);
        toast.warning(
          "Ocorrência salva, mas não foi possível aplicar a redução de score da dúvida. Confira o score do cliente.",
        );
      }
    }

    // A reserva CSAT é gravada pelo servidor, então a reversão do desconto é
    // feita à parte nesse fluxo; ocorrências comuns removem o ponto na transação
    // que atualiza a ocorrência.
    if (reservaEditando && removerDescontoSuporteId) {
      try {
        await removerLancamentoPonto(removerDescontoSuporteId);
        await salvarOcorrencia({
          id: savedId,
          gamificacaoDescontoPontoId: "",
        } as Ocorrencia);
      } catch (error) {
        console.error(
          "Erro ao reverter desconto de gamificação por contato com Suporte:",
          error,
        );
        toast.warning(
          "A ocorrência foi salva, mas não foi possível remover o desconto de gamificação. Atualize a página e tente novamente.",
        );
      }
    }

    if (qualificaParaDescontoSuporte && !descontoSuporteJaTratado) {
      await aplicarDescontoSuporte(
        {
          id: savedId,
          empresa: form.empresa,
          tipo: form.tipo,
          departamento: form.departamento,
          dataOcorrencia: base.dataOcorrencia,
          responsavel: responsavelFinal,
        },
        empresaObjeto!,
        usuariosList,
        { uid: user?.uid || "", nome: userName, email: user?.email || "" },
      );
    }

    // Follow up final que conclui a esteira (ver bloco mais abaixo): também encerra a
    // suspensão, então esta ocorrência não suspende o cliente.
    const concluiPorFollowUp =
      form.tipo === "Follow up final" &&
      !!base.followUpEncaminharSuporte &&
      !!empresaObjeto.id &&
      !empresaObjeto.dataFollowUpFinal &&
      !!empresaObjeto.dataFinalizacao?.trim();

    if (form.retornarEsteira && !encerraSuspensaoNestaOcorrencia) {
      try {
        // Ao retornar da esteira Suspensos, soma o tempo congelado ao acumulado
        // para que os dias suspensos não voltem a contar em calcularDiasNaEsteira.
        // Mesma contagem da coluna "Dias suspenso" da Home: a partir da
        // ocorrência de suspensão, ou da dataSuspensao quando não há ocorrência.
        // A ocorrência de retorno que está sendo salva fica de fora, senão ela
        // anularia a suspensão que está encerrando.
        const nomeEmpresa = empresaObjeto.nomeEmpresa.trim().toLowerCase();
        const diasSuspensoAcumulado =
          (empresaObjeto.diasSuspensoAcumulado || 0) +
          calcularDiasSuspensaoAtual(
            empresaObjeto,
            ocorrencias.filter(
              (o) =>
                o.id !== savedId &&
                o.empresa.trim().toLowerCase() === nomeEmpresa,
            ),
          );

        // Grava só os campos alterados: `empresaObjeto` é o retrato do início do
        // salvar() e espalhá-lo desfaria score/reduções gravados mais acima.
        await salvarEmpresas({
          id: empresaObjeto.id,
          ...(!!form.alerta !== !!empresaObjeto.alerta || form.retirarAlerta
            ? { alerta: !!form.alerta }
            : {}),
          isSuspended: false,
          dataSuspensao: undefined,
          diasSuspensoAcumulado,
        });
      } catch (error) {
        console.error("Erro ao remover suspensão da empresa:", error);
      }
    } else if (
      form.suspenderCliente &&
      !empresaObjeto.isSuspended &&
      !encerraSuspensaoNestaOcorrencia &&
      !concluiPorFollowUp &&
      !encerraSuspensao(empresaObjeto)
    ) {
      try {
        const hoje = new Date();
        const dataSuspensao = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;

        const alteracoesSuspensao: Partial<Empresa> = {
          ...(!!form.alerta !== !!empresaObjeto.alerta || form.retirarAlerta
            ? { alerta: !!form.alerta }
            : {}),
          isSuspended: true,
          dataSuspensao,
        };
        const empresaSuspensa: Empresa = {
          ...empresaObjeto,
          ...alteracoesSuspensao,
        };

        await salvarEmpresas({ id: empresaObjeto.id, ...alteracoesSuspensao });

        // Notifica Supervisor + CS Responsável sobre a suspensão originada pela ocorrência
        obterDestinatariosGestao(empresaSuspensa, "suspenso")
          .then(async ({ destinatarios, avisos }) => {
            if (destinatarios.length === 0) {
              // Nenhum destinatário de gestão encontrado — registra a falha na
              // ocorrência para que fique visível no Histórico, em vez de
              // deixar o envio silenciosamente sem status.
              try {
                await salvarOcorrencia({
                  id: savedId,
                  whatsappStatus: "sem_destinatario",
                  whatsappEnviadoEm: Date.now(),
                  whatsappDestinatarios: [],
                } as Ocorrencia);
                await carregar();
              } catch (error) {
                console.error(
                  "Erro ao registrar falha de notificação de gestão (sem destinatários):",
                  error,
                );
              }
              return;
            }
            setGestaoDestinatarios(destinatarios);
            setGestaoAvisos(avisos);
            setGestaoMensagem(
              montarMensagemSuspensaoGestao(empresaSuspensa, savedId),
            );
            setGestaoOcorrenciaId(savedId);
            setGestaoOcorrenciaEvento("suspenso");
            setGestaoConfirmModalOpen(true);
          })
          .catch((err) =>
            console.error(
              "[notificações] Falha ao montar destinatários de suspensão:",
              err,
            ),
          );
      } catch (error) {
        console.error(
          "Erro ao suspender empresa a partir da ocorrência:",
          error,
        );
      }
    } else if (!!form.alerta !== !!empresaObjeto.alerta || form.retirarAlerta) {
      try {
        await salvarEmpresas({
          id: empresaObjeto.id,
          alerta: !!form.alerta,
        });
      } catch (error) {
        console.error(
          "Erro ao sincronizar status de alerta na empresa:",
          error,
        );
      }
    }

    // Cliente cancelado por esta ocorrência (gravado na transação acima): notifica
    // Supervisor + CS + Comercial, como fazia o checkbox do cadastro na Home.
    if (cancelarClienteAgora && cancelamentoAplicado && !empresaInterna) {
      const empresaCancelada: Empresa = {
        ...empresaObjeto,
        ...(camposEncerrarSuspensao ?? {}),
        isCancelled: true,
      };
      obterDestinatariosGestao(empresaCancelada, "cancelado")
        .then(({ destinatarios, avisos }) => {
          if (destinatarios.length === 0) return;
          setGestaoDestinatarios(destinatarios);
          setGestaoAvisos(avisos);
          setGestaoMensagem(
            montarMensagemCanceladoGestao(empresaCancelada, savedId),
          );
          setGestaoOcorrenciaId(savedId);
          setGestaoOcorrenciaEvento("cancelado");
          setGestaoConclusaoEmpresaId(empresaObjeto.id);
          setGestaoConfirmModalOpen(true);
        })
        .catch((err) =>
          console.error(
            "[notificações] Falha ao montar destinatários de cancelamento:",
            err,
          ),
        );
    }

    // Follow up final com "Encaminhar pro suporte": preenche dataFollowUpFinal com
    // a data deste registro, concluindo o acompanhamento (ver clienteConcluido() na
    // Home). Não sobrescreve se o campo já estiver preenchido (idempotente ao reeditar).
    if (
      form.tipo === "Follow up final" &&
      base.followUpEncaminharSuporte &&
      empresaObjeto.id &&
      !empresaObjeto.dataFollowUpFinal
    ) {
      try {
        const hoje = new Date();
        const dataFollowUpFinal = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
        // Com a data de finalização já preenchida, o cliente fica concluído e sai dos
        // Suspensos (ver utils/suspensaoCliente.ts).
        const encerrarSuspensaoFollowUp = concluiPorFollowUp
          ? alteracoesEncerrarSuspensao(empresaObjeto, historicoEmpresaObjeto)
          : null;
        await salvarEmpresas({
          id: empresaObjeto.id,
          dataFollowUpFinal,
          ...(encerrarSuspensaoFollowUp ?? {}),
        });
      } catch (error) {
        console.error(
          "Erro ao preencher a data de follow up final da empresa:",
          error,
        );
      }
    }

    // Retorno à esteira e retirada do alerta: avisa a gestão que o cliente saiu da
    // suspensão/do alerta. Só dispara quando a ocorrência *passa* a marcar a ação e o
    // cliente de fato estava suspenso/em alerta — reeditar a mesma ocorrência, ou marcar
    // a ação num cliente que já não estava nessa situação, não renotifica. Quando as duas
    // coisas acontecem na mesma ocorrência, vai uma única mensagem.
    const retornouEsteira =
      !!form.retornarEsteira &&
      !encerraSuspensaoNestaOcorrencia &&
      !ocorrenciaOriginal?.retornarEsteira &&
      !!empresaObjeto.isSuspended;
    const alertaRetirado =
      !!form.retirarAlerta &&
      !ocorrenciaOriginal?.retirarAlerta &&
      !!empresaObjeto.alerta;
    if ((retornouEsteira || alertaRetirado) && !empresaInterna) {
      const evento: EventoNotificacaoGestao = retornouEsteira
        ? "retorno"
        : "alerta_retirado";
      obterDestinatariosGestao(empresaObjeto, evento)
        .then(async ({ destinatarios, avisos }) => {
          if (destinatarios.length === 0) {
            try {
              await salvarOcorrencia({
                id: savedId,
                whatsappStatus: "sem_destinatario",
                whatsappEnviadoEm: Date.now(),
                whatsappDestinatarios: [],
              } as Ocorrencia);
              await carregar();
            } catch (error) {
              console.error(
                "Erro ao registrar falha de notificação de gestão (sem destinatários):",
                error,
              );
            }
            return;
          }
          setGestaoDestinatarios(destinatarios);
          setGestaoAvisos(avisos);
          setGestaoMensagem(
            retornouEsteira
              ? montarMensagemRetornoEsteiraGestao(
                  empresaObjeto,
                  savedId,
                  alertaRetirado,
                )
              : montarMensagemAlertaRetiradoGestao(empresaObjeto, savedId),
          );
          setGestaoOcorrenciaId(savedId);
          setGestaoOcorrenciaEvento(evento);
          setGestaoConfirmModalOpen(true);
        })
        .catch((err) =>
          console.error(
            "[notificações] Falha ao montar destinatários de retorno/retirada de alerta:",
            err,
          ),
        );
    }

    if (pontoId) {
      try {
        await atualizarLancamentoPonto(pontoId, {
          ocorrenciaId: savedId,
          isAlerta: form.alerta || false,
        });
      } catch (error) {
        console.error(
          "Erro ao vincular ocorrência ao ponto de gamificação:",
          error,
        );
      }
    }

    // Vincula a ocorrência de resolução ao último alerta ativo da empresa (funciona para novo ou edição se ainda não vinculado)
    if (form.retirarAlerta && !base.alertaOriginalId) {
      const alertaOriginal = ocorrencias
        .filter(
          (o) =>
            normalizar(o.empresa) === normalizar(form.empresa) &&
            o.alerta === true &&
            !o.alertaResolvidoPorId &&
            o.id !== savedId,
        )
        .sort(
          (a, b) =>
            (b.dataOcorrencia || b.createdAt || 0) -
            (a.dataOcorrencia || a.createdAt || 0),
        )[0];

      if (alertaOriginal) {
        // Atualiza a ocorrência de alerta original para apontar para esta resolução
        await salvarOcorrencia({
          ...alertaOriginal,
          alertaResolvidoPorId: savedId,
        });

        // Atualiza esta ocorrência de resolução para apontar para o alerta original
        const resolutionOcorrencia = {
          ...base,
          id: savedId,
          alertaOriginalId: alertaOriginal.id,
        };
        await salvarOcorrencia(resolutionOcorrencia);
      }
    }

    // Avança a esteira apenas pelos temas novos, excluindo os revisados.
    if (
      form.tipo === "Treinamento" &&
      treinamento.temasNovos.length > 0 &&
      !isSelectedEmpresaOngoing &&
      !temaForaEsteira &&
      !empresaInterna &&
      empresaObjeto
    ) {
      const temasValidos = treinamento.temasNovos;

      if (temasValidos.length > 0) {
        const normTema = (s: string) =>
          s
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");

        const linhasTema = (empresaObjeto.temaText || "")
          .split("\n")
          .map((l) => l.trim());
        const linhasData = (empresaObjeto.dataText || "")
          .split("\n")
          .map((l) => l.trim());
        const linhasReagendamentos = (empresaObjeto.reagendamentosText || "")
          .split("\n")
          .map((valor) => Number(valor) || 0);

        // Garante que dataText tem o mesmo número de linhas que temaText
        while (linhasData.length < linhasTema.length) linhasData.push("");
        while (linhasReagendamentos.length < linhasTema.length) {
          linhasReagendamentos.push(0);
        }

        // Formata data da ocorrência como dd/mm
        let dataStr = "";
        if (dataRealizacaoStr) {
          const [, m, d] = dataRealizacaoStr.split("-");
          dataStr = `${d}/${m}`;
        } else {
          const now = new Date();
          const d = String(now.getDate()).padStart(2, "0");
          const m = String(now.getMonth() + 1).padStart(2, "0");
          dataStr = `${d}/${m}`;
        }

        const temasValidosNorm = temasValidos.map(normTema);

        // Encontra os índices originais dos temas ensinados (em ordem crescente)
        const indicesEnsinados: number[] = [];
        linhasTema.forEach((tema, idx) => {
          if (temasValidosNorm.includes(normTema(tema))) {
            indicesEnsinados.push(idx);
          }
        });

        if (indicesEnsinados.length > 0) {
          const { newTemas, newDatas, newReagendamentos, ultimoIndice } =
            reordenarTemasEnsinados(
              linhasTema,
              linhasData,
              indicesEnsinados,
              dataStr,
              empresaObjeto.currentPhase,
              linhasReagendamentos,
              {
                validacaoAprovada: empresaTemValidacaoAprovada(
                  ocorrencias,
                  empresaObjeto.nomeEmpresa,
                ),
              },
            );
          const novoTemaText = newTemas.join("\n");
          const novoDataText = newDatas.join("\n");

          // Conclusão da esteira: último tema atingido pela primeira vez através desta
          // ocorrência. Cliente Ongoing não tem esteira a concluir, então não notifica
          // (mesma regra da conclusão manual em Esteira.tsx).
          const concluiuAgora =
            newTemas.length > 0 &&
            ultimoIndice === newTemas.length - 1 &&
            !empresaObjeto.dataFinalizacao &&
            !empresaObjeto.isOngoing;

          // Grava só os campos da esteira. `empresaObjeto` é o retrato do início do
          // salvar(): espalhá-lo aqui desfaria o que foi gravado mais acima neste
          // mesmo salvar() — suspensão, alerta, score e reduções temporárias.
          const alteracoesEsteira: Partial<Empresa> = {
            temaText: novoTemaText,
            dataText: novoDataText,
            reagendamentosText: newReagendamentos.join("\n"),
            currentPhase: Math.max(
              empresaObjeto.currentPhase ?? 0,
              ultimoIndice,
            ),
            ...(concluiuAgora ? { dataFinalizacao: dataRealizacaoStr } : {}),
          };
          const empresaAtualizadaEsteira: Empresa = {
            ...empresaObjeto,
            ...alteracoesEsteira,
          };

          await salvarEmpresas({ id: empresaObjeto.id, ...alteracoesEsteira });

          if (concluiuAgora) {
            obterDestinatariosGestao(empresaAtualizadaEsteira, "conclusao")
              .then(async ({ destinatarios, avisos }) => {
                if (destinatarios.length === 0) {
                  // Nenhum destinatário de gestão encontrado — registra a falha na
                  // ocorrência para que fique visível no Histórico, em vez de
                  // deixar o envio silenciosamente sem status.
                  try {
                    await salvarOcorrencia({
                      id: savedId,
                      whatsappStatus: "sem_destinatario",
                      whatsappEnviadoEm: Date.now(),
                      whatsappDestinatarios: [],
                    } as Ocorrencia);
                    await carregar();
                  } catch (error) {
                    console.error(
                      "Erro ao registrar falha de notificação de gestão (sem destinatários):",
                      error,
                    );
                  }
                }
                setGestaoConclusaoEmpresaId(empresaAtualizadaEsteira.id);
                setGestaoDestinatarios(destinatarios);
                setGestaoAvisos(avisos);
                setGestaoMensagem(
                  montarMensagemConclusaoEsteiraGestao(
                    empresaAtualizadaEsteira,
                    savedId,
                  ),
                );
                setGestaoOcorrenciaId(savedId);
                setGestaoOcorrenciaEvento("conclusao");
                setGestaoConfirmModalOpen(true);
              })
              .catch((err) => {
                console.error(
                  "[notificações] Falha ao montar destinatários de conclusão:",
                  err,
                );
                toast.error(
                  "Não foi possível preparar o aviso de conclusão. Reenvie pelos detalhes do cliente.",
                );
              });
          }
        }
      }
    }

    // Fluxo de Disparo do WhatsApp — só oferece o envio ao criar a ocorrência.
    // Em edições (ex.: apenas corrigir data/hora), não repete a oferta para não
    // sobrescrever o status de envio já registrado na criação original.
    // Registrar uma ocorrência reservada para CSAT conta como criação: o
    // registro ainda não teve essa oferta, mesmo abrindo em modo de edição.
    // A notificação inclui todos os temas realizados; apenas os novos avançam
    // a esteira. Usa a mesma regra do botão de envio nos detalhes da ocorrência.
    const temasValidos = treinamento.temaOcorrencia.filter(isTemaTreinamento);

    if ((!editandoId || reservaEditando) && podeNotificarTreinamento(base)) {
      const destinatarios = obterDestinatariosCliente(empresaObjeto);

      if (destinatarios.length === 0) {
        toast.warning(
          "Ocorrência registrada! No entanto, o cliente não possui telefone de contato cadastrado para envio do WhatsApp.",
        );
        try {
          await salvarOcorrencia({
            id: savedId,
            whatsappStatus: "sem_destinatario",
            whatsappEnviadoEm: Date.now(),
            whatsappDestinatarios: [],
          } as Ocorrencia);
        } catch (error) {
          console.error(
            "Erro ao registrar falha de envio do WhatsApp (sem telefone):",
            error,
          );
        }
        await carregar();
        setSalvando(false);
        cancelar({ skipConfirmacao: true });
        toast.success(
          editandoId && !reservaEditando
            ? "Ocorrência atualizada!"
            : "Ocorrência registrada!",
        );
      } else {
        // Encontra o novo temaText e dataText (que foram atualizados logo acima)
        let novoTemaText = empresaObjeto.temaText;
        let novoDataText = empresaObjeto.dataText;
        let novoReagendamentosText = empresaObjeto.reagendamentosText || "";
        let ultimoIndice = empresaObjeto.currentPhase ?? 0;

        const normTema = (s: string) =>
          s
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
        const linhasTema = (empresaObjeto.temaText || "")
          .split("\n")
          .map((l) => l.trim());
        const linhasData = (empresaObjeto.dataText || "")
          .split("\n")
          .map((l) => l.trim());
        const linhasReagendamentos = (empresaObjeto.reagendamentosText || "")
          .split("\n")
          .map((valor) => Number(valor) || 0);
        while (linhasData.length < linhasTema.length) linhasData.push("");
        while (linhasReagendamentos.length < linhasTema.length) {
          linhasReagendamentos.push(0);
        }

        let dataStr = "";
        if (dataRealizacaoStr) {
          const [, m, d] = dataRealizacaoStr.split("-");
          dataStr = `${d}/${m}`;
        } else {
          const now = new Date();
          const d = String(now.getDate()).padStart(2, "0");
          const m = String(now.getMonth() + 1).padStart(2, "0");
          dataStr = `${d}/${m}`;
        }

        const temasValidosNorm = treinamento.temasNovos.map(normTema);
        const indicesEnsinados: number[] = [];
        linhasTema.forEach((tema, idx) => {
          if (temasValidosNorm.includes(normTema(tema))) {
            indicesEnsinados.push(idx);
          }
        });

        if (indicesEnsinados.length > 0 && !temaForaEsteira) {
          const reordenado = reordenarTemasEnsinados(
            linhasTema,
            linhasData,
            indicesEnsinados,
            dataStr,
            empresaObjeto.currentPhase,
            linhasReagendamentos,
            {
              validacaoAprovada: empresaTemValidacaoAprovada(
                ocorrencias,
                empresaObjeto.nomeEmpresa,
              ),
            },
          );
          ultimoIndice = reordenado.ultimoIndice;
          novoTemaText = reordenado.newTemas.join("\n");
          novoDataText = reordenado.newDatas.join("\n");
          novoReagendamentosText = reordenado.newReagendamentos.join("\n");
        }

        const empresaAtualizada: Empresa = {
          ...empresaObjeto,
          ...(calculoScoreResult
            ? {
                score: calculoScoreResult.score,
                tipo: calculoScoreResult.tipo,
                scoreAnswers: calculoScoreResult.isNeutro
                  ? null
                  : respostasScore,
                scoreContadoresPerda: calculoScoreResult.isNeutro
                  ? undefined
                  : calculoScoreResult.contadores,
                scoreAjustePercepcao: calculoScoreResult.ajustePercepcao ?? null,
                duvidasTemasAnteriores: calculoScoreResult.isNeutro
                  ? empresaObjeto.duvidasTemasAnteriores
                  : duvidasTemasHistorico,
              }
            : {}),
          temaText: novoTemaText,
          dataText: novoDataText,
          reagendamentosText: novoReagendamentosText,
          currentPhase: Math.max(empresaObjeto.currentPhase ?? 0, ultimoIndice),
          updatedAt: Date.now(),
        };

        const [year, month, day] = dataRealizacaoStr.split("-");
        const dataCompleta = `${day}/${month}/${year}`;
        const temasParaMensagem = temasValidos.filter(
          (t) => normTema(t) !== "inicio" && normTema(t) !== "conclusao",
        );
        const plural = temasParaMensagem.length > 1;
        // O marcador {nome} é trocado pelo nome de cada contato no envio, de forma
        // que cada destinatário receba a saudação com o próprio nome.
        const textoMensagem = `Olá, *${PLACEHOLDER_NOME}*! 🚀\nSeu treinamento sobre ${plural ? "os temas" : "o tema"} *${temasParaMensagem.join(", ")}* foi registrado com sucesso em *${dataCompleta}*.\n\nConfira acima a sua esteira de evolução atualizada:`;

        setPendingWhatsAppMessage({
          ocorrenciaId: savedId,
          destinatarios,
          telefonesSelecionados: destinatarios.map((d) => d.telefone),
          empresaNome: empresaObjeto.nomeEmpresa,
          temas: temasValidos,
          dataStr: dataCompleta,
          empresaObjeto: empresaAtualizada,
        });
        setEditedWhatsAppText(textoMensagem);
        setSendConveyorImage(true);
        setWhatsappConfirmModalOpen(true);
        setSalvando(false);
      }
    } else {
      await carregar();
      setSalvando(false);
      cancelar({ skipConfirmacao: true });
      toast.success(
        editandoId && !reservaEditando
          ? "Ocorrência atualizada!"
          : "Ocorrência registrada!",
      );
    }
  }

  async function excluir(id: string) {
    toast("Deseja excluir esta ocorrência?", {
      action: {
        label: "Excluir",
        onClick: async () => {
          const oc = ocorrencias.find((o) => o.id === id);
          if (oc) {
            const ehMudancaScore = oc.tipo === "Mudança de score";
            const temScore = oc.scoreCalculado !== undefined;

            const empresaObjeto = empresasList.find(
              (e) => normalizar(e.nomeEmpresa) === normalizar(oc.empresa),
            );

            if ((ehMudancaScore || temScore) && empresaObjeto) {
              await salvarEmpresas({
                ...empresaObjeto,
                score: null as any,
                scoreAnswers: null as any,
                tipo: "",
                updatedAt: Date.now(),
              });
            }

            // Redução temporária de score vinculada a esta ocorrência (contato
            // com Suporte/Treinamento): excluir a ocorrência também retira a redução.
            if (
              empresaObjeto?.scoreAjustesTemporarios?.some(
                (a) => a.ocorrenciaId === id,
              )
            ) {
              try {
                await salvarEmpresas({
                  id: empresaObjeto.id,
                  scoreAjustesTemporarios:
                    empresaObjeto.scoreAjustesTemporarios.filter(
                      (a) => a.ocorrenciaId !== id,
                    ),
                });
              } catch (error) {
                console.error(
                  "Erro ao remover redução de score associada:",
                  error,
                );
              }
            }

            // Se for um alerta com resolução vinculada, limpa a referência na resolução
            if (oc.alerta && oc.alertaResolvidoPorId) {
              const resDoc = ocorrencias.find(
                (o) => o.id === oc.alertaResolvidoPorId,
              );
              if (resDoc) {
                await salvarOcorrencia({
                  ...resDoc,
                  alertaOriginalId: "",
                });
              }
            }

            // Se for uma resolução de alerta, limpa a referência no alerta original
            if (oc.retirarAlerta && oc.alertaOriginalId) {
              const origDoc = ocorrencias.find(
                (o) => o.id === oc.alertaOriginalId,
              );
              if (origDoc) {
                await salvarOcorrencia({
                  ...origDoc,
                  alertaResolvidoPorId: "",
                });
              }
            }

            if (oc.tipo === "Treinamento" && oc.gamificacaoPontoId) {
              try {
                await removerLancamentoPonto(oc.gamificacaoPontoId);
              } catch (error) {
                console.error(
                  "Erro ao remover ponto da gamificação associado:",
                  error,
                );
              }
            }

            // Desconto de pontos por contato com o Suporte: excluir a
            // ocorrência devolve o ponto ao treinador removendo o lançamento.
            if (oc.gamificacaoDescontoPontoId) {
              try {
                await removerLancamentoPonto(oc.gamificacaoDescontoPontoId);
              } catch (error) {
                console.error(
                  "Erro ao remover desconto de gamificação associado:",
                  error,
                );
              }
            }
          }
          await removerOcorrencia(id);
          await carregar();
          toast.success("Ocorrência removida.");
        },
      },
      cancel: { label: "Cancelar", onClick: () => {} },
      duration: 10000,
    });
  }

  async function removerReducaoAtiva(
    empresa: Empresa,
    ajuste: NonNullable<Empresa["scoreAjustesTemporarios"]>[number],
  ) {
    if (role !== "master") return;
    toast(
      "Remover apenas esta redução de score? A ocorrência não será excluída.",
      {
        action: {
          label: "Remover",
          onClick: async () => {
            try {
              await salvarEmpresas({
                id: empresa.id,
                scoreAjustesTemporarios: (
                  empresa.scoreAjustesTemporarios || []
                ).filter((a) => a.criadoEm !== ajuste.criadoEm),
              });
              await carregar();
              toast.success("Redução de score removida.");
            } catch (error) {
              console.error("Erro ao remover redução de score:", error);
              toast.error("Erro ao remover redução de score.");
            }
          },
        },
        cancel: { label: "Cancelar", onClick: () => {} },
        duration: 10000,
      },
    );
  }

  const getAllowedTypes = () => {
    const permitidos = tabulacoesTipos
      .filter((tema) => temaDisponivelParaPerfil(tema, role))
      .map((tema) => tema.nome);
    return editandoImportadaSsx
      ? permitidos.filter((tipo) =>
          ["Problema", "Dúvida", "Solicitação"].includes(tipo),
        )
      : permitidos;
  };

  const getAllowedDepartments = () =>
    editandoImportadaSsx ? ["Suporte"] : departamentosDoPerfil(role);

  const obterFiltradas = (
    ignoreTipo = false,
    ignoreDepto = false,
    ignoreAssuntoDuvida = false,
  ) => {
    return ocorrencias.filter((o) => {
      const texto = busca.toLowerCase();

      const textoSemEspacos = texto.trim();
      const matchesText =
        normalizar(o.empresa).includes(normalizar(texto)) ||
        o.tipo.toLowerCase().includes(texto) ||
        o.descricao.toLowerCase().includes(texto) ||
        o.responsavel.toLowerCase().includes(texto);

      let matchesId = false;
      if (o.idSeqFormatted) {
        const idLower = o.idSeqFormatted.toLowerCase();
        if (
          idLower === textoSemEspacos ||
          idLower.replace("#", "") === textoSemEspacos
        ) {
          matchesId = true;
        }
        if (textoSemEspacos.startsWith("#")) {
          const queryNum = textoSemEspacos.replace("#", "");
          const cleanId = idLower.replace("#", "");
          if (cleanId.length > 2) {
            const companyPrefix = cleanId.substring(0, cleanId.length - 2);
            if (companyPrefix === queryNum) {
              matchesId = true;
            }
          }
        }
      }

      const isIdQuery =
        textoSemEspacos.startsWith("#") &&
        /^\d+$/.test(textoSemEspacos.substring(1));
      const bateBusca = isIdQuery ? matchesId : matchesText || matchesId;

      const empresaOk =
        !empresaFiltro || normalizar(o.empresa) === normalizar(empresaFiltro);

      const tipoOk =
        ignoreTipo ||
        filtroTipo.length === 0 ||
        filtroTipo.some((valor) => ocorrenciaCombinaTipo(o, valor));

      const deptoOk =
        ignoreDepto || !filtroDepto || o.departamento === filtroDepto;
      const assuntoDuvidaOk =
        ignoreAssuntoDuvida ||
        !filtroAssuntoDuvida ||
        (o.tipo === "Dúvida" &&
          (o.temaOcorrencia ?? []).includes(filtroAssuntoDuvida));

      const timestamp = getOcorrenciaTimestamp(o);
      let dataOk = true;

      if (dataInicio && timestamp > 0) {
        const [y, m, d] = dataInicio.split("-").map(Number);
        const startOfDay = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
        dataOk = dataOk && timestamp >= startOfDay;
      } else if (dataInicio) {
        dataOk = false;
      }

      if (dataFim && timestamp > 0) {
        const [y, m, d] = dataFim.split("-").map(Number);
        const endOfDay = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
        dataOk = dataOk && timestamp <= endOfDay;
      } else if (dataFim) {
        dataOk = false;
      }

      let expedienteOk = true;
      if (expedienteFiltro && timestamp > 0) {
        const dateObj = new Date(timestamp);
        const hour = dateObj.getHours();
        const day = dateObj.getDay();
        const isWeekend = day === 0 || day === 6;
        const isFora = isWeekend || hour >= 18 || hour < 9;
        if (expedienteFiltro === "dentro") {
          expedienteOk = !isFora;
        } else if (expedienteFiltro === "fora") {
          expedienteOk = isFora;
        }
      }

      return (
        bateBusca &&
        empresaOk &&
        tipoOk &&
        assuntoDuvidaOk &&
        deptoOk &&
        dataOk &&
        expedienteOk &&
        (!filtroFavoritas || o.favorita === true)
      );
    });
  };

  const filtradas = useMemo(() => {
    return obterFiltradas(false, false).sort((a, b) => {
      const tA = getOcorrenciaTimestamp(a);
      const tB = getOcorrenciaTimestamp(b);
      return ordenacaoData === "desc" ? tB - tA : tA - tB;
    });
  }, [
    ocorrencias,
    busca,
    filtroTipo,
    filtroAssuntoDuvida,
    filtroDepto,
    dataInicio,
    dataFim,
    empresaFiltro,
    expedienteFiltro,
    filtroFavoritas,
    ordenacaoData,
  ]);

  const filtradasSemTipo = useMemo(
    () => obterFiltradas(true, false),
    [
      ocorrencias,
      busca,
      filtroAssuntoDuvida,
      filtroDepto,
      dataInicio,
      dataFim,
      empresaFiltro,
      expedienteFiltro,
      filtroFavoritas,
    ],
  );
  const filtradasSemDepto = useMemo(
    () => obterFiltradas(false, true),
    [
      ocorrencias,
      busca,
      filtroTipo,
      filtroAssuntoDuvida,
      dataInicio,
      dataFim,
      empresaFiltro,
      expedienteFiltro,
      filtroFavoritas,
    ],
  );

  // O gráfico de assuntos permite trocar de assunto sem restringir as colunas
  // às ocorrências que também continham o assunto anteriormente selecionado.
  const filtradasSemAssuntoDuvida = useMemo(
    () => obterFiltradas(true, false, true),
    [
      ocorrencias,
      busca,
      filtroDepto,
      dataInicio,
      dataFim,
      empresaFiltro,
      expedienteFiltro,
      filtroFavoritas,
    ],
  );

  const selectedEmpresaObj = empresasList.find(
    (e) => normalizar(e.nomeEmpresa) === normalizar(form.empresa),
  );
  const isSelectedEmpresaOngoing = selectedEmpresaObj?.isOngoing ?? false;
  // Esteira "Clientes concluídos" da Home: já tem data de finalização e follow up
  // final registrados (e não é conclusão unilateral, que é outra esteira). Não faz
  // sentido calcular score de novo para quem já concluiu o acompanhamento.
  const isSelectedEmpresaConcluida =
    !selectedEmpresaObj?.isOngoing &&
    !selectedEmpresaObj?.isSuspended &&
    !selectedEmpresaObj?.isCancelled &&
    selectedEmpresaObj?.conclusaoUnilateralCapacitacao !== true &&
    !!selectedEmpresaObj?.dataFinalizacao?.trim() &&
    !!selectedEmpresaObj?.dataFollowUpFinal?.trim();
  const treinamentoIndisponivel = bloquearTreinamentoSuspenso(
    selectedEmpresaObj,
    { tipo: "Treinamento", empresa: form.empresa },
    editandoId && !reservaEditando
      ? ocorrencias.find((o) => o.id === editandoId)
      : null,
  );

  const tipoChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    tipos.forEach((t) => {
      counts[t] = 0;
    });

    filtradasSemTipo.forEach((o) => {
      if (counts[o.tipo] !== undefined) {
        counts[o.tipo]++;
      } else {
        counts[o.tipo] = (counts[o.tipo] || 0) + 1;
      }
    });

    return Object.entries(counts).map(([label, value]) => ({
      label: label || "Sem classificação",
      value,
      color: TIPO_CORES[label] || "#6b7280",
    }));
  }, [filtradasSemTipo, tipos]);

  const deptoChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    DEPARTAMENTO.forEach((d) => {
      counts[d] = 0;
    });

    filtradasSemDepto.forEach((o) => {
      if (counts[o.departamento] !== undefined) {
        counts[o.departamento]++;
      } else {
        counts[o.departamento] = (counts[o.departamento] || 0) + 1;
      }
    });

    return Object.entries(counts).map(([label, value]) => ({
      label,
      value,
      color: DEPARTAMENTO_CORES[label] || "#94a3b8",
    }));
  }, [filtradasSemDepto]);

  const duvidaTemasChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    duvidaOpcoes.forEach((op) => {
      counts[op] = 0;
    });

    filtradasSemAssuntoDuvida
      .filter((o) => o.tipo === "Dúvida")
      .forEach((o) => {
        (o.temaOcorrencia ?? []).forEach((tema) => {
          if (counts[tema] !== undefined) {
            counts[tema]++;
          }
        });
      });

    return Object.entries(counts)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [filtradasSemAssuntoDuvida, duvidaOpcoes]);

  const topClientesDuvidasChartData = useMemo(() => {
    const counts: Record<string, number> = {};

    filtradasSemTipo
      .filter((o) => o.tipo === "Dúvida")
      .forEach((o) => {
        const nome = (o.empresa || "").trim();
        if (!nome) return;
        counts[nome] = (counts[nome] || 0) + 1;
      });

    return Object.entries(counts)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [filtradasSemTipo]);

  function linkOcorrenciasDuvidas(filtro: {
    empresa?: string;
    assunto?: string;
  }) {
    const params = new URLSearchParams();
    params.set("tipo", "Dúvida");
    const empresa = filtro.empresa ?? empresaFiltro;
    const assunto = filtro.assunto ?? filtroAssuntoDuvida;
    if (empresa) params.set("empresa", empresa);
    if (assunto) params.set("assuntoDuvida", assunto);
    if (busca) params.set("busca", busca);
    if (filtroDepto) params.set("depto", filtroDepto);
    if (dataInicio) params.set("dataInicio", dataInicio);
    if (dataFim) params.set("dataFim", dataFim);
    if (expedienteFiltro) params.set("expediente", expedienteFiltro);
    if (filtroFavoritas) params.set("favoritas", "1");
    return `/historico?${params.toString()}`;
  }

  function mostrarOcorrenciasDuvidas() {
    setDashboardAberto(false);
    setCurrentPage(1);
    listaOcorrenciasRef.current?.focus({ preventScroll: true });
    listaOcorrenciasRef.current?.scrollIntoView({ block: "start" });
  }

  function alterarFiltroTipo(tipos: string[]) {
    setFiltroTipo(tipos);
    if (!tipos.includes("Dúvida")) setFiltroAssuntoDuvida("");
  }

  function alternarTipoNoFiltro(tipo: string) {
    alterarFiltroTipo(
      filtroTipo.includes(tipo)
        ? filtroTipo.filter((t) => t !== tipo)
        : [...filtroTipo, tipo],
    );
  }

  useEffect(() => {
    if (!filtroTipoAberto) return;

    function handleClickFora(e: MouseEvent) {
      if (!filtroTipoRef.current?.contains(e.target as Node)) {
        setFiltroTipoAberto(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setFiltroTipoAberto(false);
    }

    document.addEventListener("mousedown", handleClickFora);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickFora);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [filtroTipoAberto]);

  const totalItems = filtradas.length;
  const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE) || 1;
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIndex = Math.min(startIndex + ITEMS_PER_PAGE, totalItems);
  const filtradasExibidas = filtradas.slice(startIndex, endIndex);
  const filtrosAtivosCount = [
    busca.trim(),
    filtroTipo.length > 0,
    filtroAssuntoDuvida,
    filtroFavoritas,
    filtroDepto,
    dataInicio,
    dataFim,
    empresaFiltro,
    expedienteFiltro,
  ].filter(Boolean).length;

  function exportarParaExcel() {
    if (filtradas.length === 0) {
      toast.error("Não há ocorrências para exportar.");
      return;
    }

    const idCentralPorEmpresa = new Map(
      empresasList.map((e) => [normalizar(e.nomeEmpresa), e.idCentral ?? ""]),
    );

    const linhas = filtradas.map((o) => {
      const timestamp = getOcorrenciaTimestamp(o);
      const data = timestamp ? new Date(timestamp) : null;
      return {
        Cliente: o.empresa,
        Data: data ? data.toLocaleDateString("pt-BR") : "",
        Hora: data
          ? data.toLocaleTimeString("pt-BR", {
              hour: "2-digit",
              minute: "2-digit",
            })
          : "",
        Departamento: o.departamento,
        "Tipo de registro": obterInfoTipoOcorrencia(o).label,
        Responsável: o.responsavel,
        ID: o.id ?? "",
        "ID Central": idCentralPorEmpresa.get(normalizar(o.empresa)) ?? "",
        Descrição: o.descricao ?? "",
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(linhas);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Ocorrências");
    XLSX.writeFile(
      workbook,
      `historico-ocorrencias-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  }

  return (
    <div className="hist-shell">
      {/* Header */}
      <header className="hist-header">
        <div className="hist-header-inner">
          <div>
            <h1 className="hist-title">Histórico de Ocorrências</h1>
            <p className="hist-subtitle">
              Registro e acompanhamento de ocorrências
            </p>
          </div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "12px",
              alignItems: "center",
            }}
          >
            {empresaFiltro && (
              <button
                className="btn-secondary"
                onClick={() => {
                  const emp = empresasList.find(
                    (e) =>
                      e.nomeEmpresa.trim().toLowerCase() ===
                      empresaFiltro.trim().toLowerCase(),
                  );
                  if (emp && emp.id) {
                    navigate(`/esteira/${emp.id}`);
                  } else {
                    navigate(`/esteira`);
                  }
                }}
                style={{
                  height: "46px",
                  padding: "0 18px",
                  borderRadius: "8px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Ver Esteira de {empresaFiltro}
              </button>
            )}
            {empresaFiltro && (
              <button
                className="btn-secondary"
                onClick={() => {
                  const emp = empresasList.find(
                    (e) =>
                      normalizar(e.nomeEmpresa) === normalizar(empresaFiltro),
                  );
                  const duvidasManuais = emp?.duvidasTemasAnteriores || [];
                  setDuvidasClienteModal(duvidasManuais);
                  setDuvidasClienteModalEmpresaId(emp?.id);
                  setRankingDuvidasCliente(
                    montarRankingDuvidas(
                      emp?.nomeEmpresa || empresaFiltro,
                      duvidasManuais,
                    ),
                  );
                  setModalDuvidasClienteAberto(true);
                }}
                style={{
                  height: "46px",
                  padding: "0 18px",
                  borderRadius: "8px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Ver Dúvidas de {empresaFiltro}
              </button>
            )}
            <button
              className={`btn-secondary btn-dashboard-toggle ${dashboardAberto ? "active" : ""}`}
              onClick={() => setDashboardAberto((prev) => !prev)}
              style={{
                background: dashboardAberto
                  ? "var(--lt-fundo-475569, #475569)"
                  : "var(--lt-fundo-0f2a5e, #0f2a5e)",
              }}
            >
              📊 {dashboardAberto ? "Ocultar Dashboard" : "Mostrar Dashboard"}
            </button>
            <button
              className={`btn-secondary btn-dashboard-toggle ${painelIaAberto ? "active" : ""}`}
              onClick={() => {
                setPainelIaAberto((prev) => !prev);
                if (!iaClienteSelecionado && empresaFiltro) {
                  setIaClienteSelecionado(empresaFiltro);
                }
              }}
              style={{
                background: painelIaAberto
                  ? "var(--lt-fundo-4c1d95, #4c1d95)"
                  : "var(--lt-fundo-2e1065, #2e1065)",
              }}
            >
              ✨ {painelIaAberto ? "Fechar Resumo IA" : "Resumir com IA"}
            </button>
            <button
              className="btn-secondary btn-dashboard-toggle"
              onClick={exportarParaExcel}
              title="Exportar ocorrências filtradas para Excel"
              style={{ background: "#107c41", color: "#ffffff" }}
            >
              📥 Exportar Excel
            </button>
            <button
              ref={novaOcorrenciaRef}
              className="btn-primary hist-btn-novo"
              onClick={abrirNovo}
            >
              + Nova ocorrência
            </button>
            {isTreinador && (
              <button
                type="button"
                className="btn-primary"
                disabled={
                  (gerandoCsat && !ultimaReservaCsat) ||
                  (!ultimaReservaCsat &&
                    loading &&
                    empresasList.length === 0) ||
                  carregandoReservasCsat ||
                  !!erroReservasCsat
                }
                onClick={abrirGeracaoCsat}
              >
                {gerandoCsat && !ultimaReservaCsat
                  ? "Gerando link..."
                  : ultimaReservaCsat
                    ? "Registrar ocorrência"
                    : carregandoReservasCsat
                      ? "Verificando CSAT pendente..."
                      : loading && empresasList.length === 0
                        ? "Carregando clientes..."
                        : "Gerar link CSAT"}
              </button>
            )}
          </div>
        </div>
      </header>
      {isTreinador && modalCsatAberto && (
        <GerarCsatModal
          empresas={empresasList}
          empresaInicialId={
            empresasList.find(
              (e) => normalizar(e.nomeEmpresa) === normalizar(empresaFiltro),
            )?.id
          }
          gerando={gerandoCsat}
          erro={erroGerarCsat}
          onGerar={gerarCsat}
          onFechar={() => setModalCsatAberto(false)}
        />
      )}
      {isTreinador && ultimaReservaCsat && (
        <p>
          Registre a ocorrência {ultimaReservaCsat.idSeqFormatted} de{" "}
          {ultimaReservaCsat.empresa} para liberar a geração de outro link do
          CSAT.
        </p>
      )}
      {erroGerarCsat && !modalCsatAberto && (
        <p role="alert">
          Não foi possível gerar o link do CSAT: {erroGerarCsat}
        </p>
      )}
      {isTreinador && erroReservasCsat && (
        <p role="alert">Reservas CSAT: {erroReservasCsat}</p>
      )}
      {isTreinador && reservasCsat.length > 0 && (
        <section
          className="hist-csat-reservas"
          aria-label="Minhas ocorrências reservadas para CSAT"
        >
          <h2>Minhas ocorrências reservadas para CSAT</h2>
          <p>
            Clique no ID para registrar o restante da ocorrência. Compartilhe o
            link com os participantes.
          </p>
          {reservasCsat.map((reserva) => (
            <div key={reserva.id} className="hist-csat-reserva">
              <button
                className="btn-secondary"
                disabled={reservaDeClienteSuspenso(reserva)}
                title={
                  reservaDeClienteSuspenso(reserva)
                    ? MENSAGEM_TREINAMENTO_SUSPENSO
                    : undefined
                }
                onClick={() =>
                  abrirEdicao({
                    ...reserva,
                    treinamentoResultados: reserva.respostas.map(
                      (r) => r.experiencia,
                    ),
                    treinamentoResultadosNotas: reserva.respostas.map((r) =>
                      notaCsatValida(r.nota) ? r.nota : null,
                    ),
                  })
                }
              >
                {reserva.idSeqFormatted}
              </button>
              <span>
                {reserva.empresa} · {reserva.respostas.length} avaliação(ões)
                {reservaDeClienteSuspenso(reserva)
                  ? " · Cliente suspenso: registro pausado"
                  : ""}
              </span>
              <input
                aria-label={`Link CSAT ${reserva.idSeqFormatted}`}
                readOnly
                value={linkCsat(reserva.token)}
                onFocus={(e) => e.target.select()}
              />
              <button
                className="btn-secondary"
                onClick={async () => {
                  if (await copiarTexto(linkCsat(reserva.token))) {
                    toast.success("Link copiado.");
                  } else {
                    toast.error("Selecione e copie o link no campo ao lado.");
                  }
                }}
              >
                Copiar link
              </button>
              {reserva.respostas.map((r, index) => (
                <p key={index}>
                  {r.nome}:{" "}
                  <AvaliacaoCsat nota={r.nota} experiencia={r.experiencia} />
                  {r.opiniao && ` — ${r.opiniao}`}
                </p>
              ))}
            </div>
          ))}
          <button className="btn-secondary" onClick={() => carregar()}>
            Atualizar respostas
          </button>
        </section>
      )}

      {/* Popup do Dashboard */}
      {dashboardAberto && (
        <div
          className="dashboard-modal-overlay"
          onClick={() => setDashboardAberto(false)}
        >
          <div
            className="dashboard-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dashboard-modal-header">
              <h2>📊 Dashboard de Ocorrências</h2>
              <button
                className="dashboard-modal-fechar"
                onClick={() => setDashboardAberto(false)}
                aria-label="Fechar dashboard"
              >
                <X size={18} />
              </button>
            </div>

            <div className="dashboard-modal-body">
              <div className="dashboard-modal-grid">
                <DoughnutChart
                  title="Ocorrências por Tipo"
                  data={tipoChartData}
                  onItemClick={(tipo) => {
                    const filtro =
                      tipo === "Sem classificação"
                        ? FILTRO_SEM_CLASSIFICACAO
                        : tipo;
                    const jaUnico =
                      filtroTipo.length === 1 && filtroTipo[0] === filtro;
                    alterarFiltroTipo(jaUnico ? [] : [filtro]);
                  }}
                  selectedLabel={
                    filtroTipo.length === 1
                      ? filtroTipo[0] === FILTRO_SEM_CLASSIFICACAO
                        ? "Sem classificação"
                        : filtroTipo[0]
                      : undefined
                  }
                />
                <DoughnutChart
                  title="Ocorrências por Departamento"
                  data={deptoChartData}
                  onItemClick={(depto) =>
                    setFiltroDepto((prev) => (prev === depto ? "" : depto))
                  }
                  selectedLabel={filtroDepto}
                />
              </div>

              <BarChart
                title="Top 10 Clientes com Mais Dúvidas"
                data={topClientesDuvidasChartData}
                getItemHref={(empresa) => linkOcorrenciasDuvidas({ empresa })}
                onItemClick={mostrarOcorrenciasDuvidas}
                selectedLabel={empresaFiltro}
              />

              <BarChart
                title="Assuntos das Dúvidas Registradas"
                data={duvidaTemasChartData}
                getItemHref={(assunto) => linkOcorrenciasDuvidas({ assunto })}
                onItemClick={mostrarOcorrenciasDuvidas}
                selectedLabel={filtroAssuntoDuvida}
              />
            </div>
          </div>
        </div>
      )}

      {/* Painel de Resumo com IA */}
      <div className={`hist-ia-panel ${painelIaAberto ? "open" : ""}`}>
        <div className="hist-ia-inner">
          <div className="hist-ia-header">
            <div className="hist-ia-title">
              <span className="hist-ia-icon">✨</span>
              <h3>Resumo Inteligente do Cliente</h3>
              <span className="hist-ia-badge">Gemini AI</span>
            </div>
            <p className="hist-ia-desc">
              Selecione um cliente e gere um resumo executivo de todo o
              histórico de ocorrências com insights acionáveis.
            </p>
          </div>

          <div className="hist-ia-controls">
            <input
              list="ia-clientes-datalist"
              className="hist-ia-select"
              value={iaClienteSelecionado}
              onChange={(e) => {
                setIaClienteSelecionado(e.target.value);
                setIaResumo("");
                setIaErro("");
              }}
              placeholder="Digite ou selecione um cliente..."
            />
            <datalist id="ia-clientes-datalist">
              {[...new Set(ocorrencias.map((o) => o.empresa))]
                .sort((a, b) => a.localeCompare(b, "pt-BR"))
                .map((nome) => (
                  <option key={nome} value={nome} />
                ))}
            </datalist>

            <button
              className="hist-ia-btn"
              disabled={!iaClienteSelecionado || iaCarregando}
              onClick={async () => {
                if (!iaClienteSelecionado) return;
                setIaCarregando(true);
                setIaResumo("");
                setIaErro("");
                try {
                  const ocCliente = ocorrencias.filter(
                    (o) =>
                      o.empresa.trim().toLowerCase() ===
                      iaClienteSelecionado.trim().toLowerCase(),
                  );
                  await resumirOcorrencias(
                    iaClienteSelecionado,
                    ocCliente,
                    (textoParcial) => {
                      setIaResumo(textoParcial);
                    },
                  );
                } catch (err: any) {
                  setIaErro(err.message || "Erro ao gerar resumo.");
                } finally {
                  setIaCarregando(false);
                }
              }}
            >
              {iaCarregando ? (
                <>
                  <span className="hist-ia-spinner" /> Gerando resumo...
                </>
              ) : (
                <>✨ Gerar Resumo</>
              )}
            </button>
          </div>

          {iaErro && <div className="hist-ia-erro">⚠️ {iaErro}</div>}

          {iaResumo && (
            <div className="hist-ia-resultado">
              <div className="hist-ia-resultado-header">
                <span>
                  Resumo: <strong>{iaClienteSelecionado}</strong>
                </span>
                <button
                  className="hist-ia-copy-btn"
                  onClick={() => {
                    navigator.clipboard.writeText(iaResumo);
                  }}
                >
                  📋 Copiar
                </button>
              </div>
              <div className="hist-ia-texto">{renderMarkdown(iaResumo)}</div>
            </div>
          )}
        </div>
      </div>

      {/* Barra de filtros */}
      <div className="hist-filtros">
        <div
          className="hist-resultados-resumo"
          role="status"
          aria-live="polite"
        >
          <strong>{totalItems}</strong>{" "}
          {totalItems === 1
            ? "ocorrência encontrada"
            : "ocorrências encontradas"}
          {filtrosAtivosCount > 0 && (
            <span>
              {filtrosAtivosCount}{" "}
              {filtrosAtivosCount === 1 ? "filtro ativo" : "filtros ativos"}
            </span>
          )}
        </div>
        <div className="hist-filtros-main">
          <input
            className="hist-busca"
            aria-label="Buscar ocorrências por empresa, tipo ou responsável"
            placeholder="Buscar por empresa, tipo, responsável..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />

          <label className="hist-filtro-favoritas">
            <input
              type="checkbox"
              checked={filtroFavoritas}
              onChange={(e) => setFiltroFavoritas(e.target.checked)}
            />
            <Star size={16} fill="#eab308" color="#eab308" />
            Somente com estrela
          </label>

          <div className="hist-filtro-tipo-dropdown" ref={filtroTipoRef}>
            <button
              type="button"
              className="hist-filtro-tipo-trigger"
              onClick={() => setFiltroTipoAberto((prev) => !prev)}
              aria-haspopup="true"
              aria-expanded={filtroTipoAberto}
              title="Selecione um ou mais tipos de ocorrência"
            >
              {filtroTipo.length === 0
                ? "Todos os tipos"
                : filtroTipo.length === 1
                  ? labelFiltroTipo(filtroTipo[0])
                  : `${filtroTipo.length} tipos selecionados`}
            </button>

            {filtroTipoAberto && (
              <div
                className="hist-filtro-tipo-painel"
                role="group"
                aria-label="Filtrar por tipos de ocorrência"
              >
                {(
                  [
                    FILTRO_SEM_CLASSIFICACAO,
                    FILTRO_ALERTAS,
                    FILTRO_SUSPENSOES,
                    ...tipos.filter((t) => t !== "Gol" || isTreinador),
                    FILTRO_TREINAMENTO_REA,
                    FILTRO_TREINAMENTO_CAN,
                    FILTRO_TREINAMENTO_AUS,
                  ] as string[]
                ).map((valor) => (
                  <label key={valor} className="hist-filtro-tipo-item">
                    <input
                      type="checkbox"
                      checked={filtroTipo.includes(valor)}
                      onChange={() => alternarTipoNoFiltro(valor)}
                    />
                    {labelFiltroTipo(valor)}
                  </label>
                ))}
                {filtroTipo.length > 0 && (
                  <button
                    type="button"
                    className="hist-filtro-tipo-limpar"
                    onClick={() => alterarFiltroTipo([])}
                  >
                    Limpar seleção
                  </button>
                )}
              </div>
            )}
          </div>

          {(filtroTipo.includes("Dúvida") || filtroAssuntoDuvida) && (
            <select
              className="hist-select-filtro"
              aria-label="Assunto da dúvida"
              value={filtroAssuntoDuvida}
              onChange={(event) => setFiltroAssuntoDuvida(event.target.value)}
            >
              <option value="">Todos os assuntos de dúvida</option>
              {Array.from(
                new Set([...duvidaOpcoes, filtroAssuntoDuvida].filter(Boolean)),
              )
                .sort((a, b) => a.localeCompare(b, "pt-BR"))
                .map((assunto) => (
                  <option key={assunto} value={assunto}>
                    {assunto}
                  </option>
                ))}
            </select>
          )}

          <select
            className="hist-select-filtro"
            value={filtroDepto}
            onChange={(e) => setFiltroDepto(e.target.value)}
          >
            <option value="">Todos os departamentos</option>
            {DEPARTAMENTO.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="hist-filtros-dates">
          <div className="hist-filtro-date-group">
            <label htmlFor="data-inicio-filtro">Início</label>
            <input
              id="data-inicio-filtro"
              type="date"
              className="hist-date-input"
              value={dataInicio}
              onChange={(e) => setDataInicio(e.target.value)}
            />
          </div>

          <div className="hist-filtro-date-group">
            <label htmlFor="data-fim-filtro">Fim</label>
            <input
              id="data-fim-filtro"
              type="date"
              className="hist-date-input"
              value={dataFim}
              onChange={(e) => setDataFim(e.target.value)}
            />
          </div>

          {(busca ||
            filtroTipo.length > 0 ||
            filtroAssuntoDuvida ||
            filtroFavoritas ||
            filtroDepto ||
            dataInicio ||
            dataFim ||
            empresaFiltro ||
            expedienteFiltro) && (
            <button
              className="btn-limpar-filtros"
              onClick={() => {
                setBusca("");
                setFiltroTipo([]);
                setFiltroAssuntoDuvida("");
                setFiltroFavoritas(false);
                setFiltroDepto("");
                setDataInicio("");
                setDataFim("");
                if (
                  empresaFiltro ||
                  expedienteFiltro ||
                  searchParams.has("assuntoDuvida") ||
                  searchParams.has("busca") ||
                  searchParams.has("favoritas") ||
                  searchParams.get("ocorrencia")
                ) {
                  navigate("/historico");
                }
              }}
              title="Limpar todos os filtros"
            >
              Limpar filtros ({filtrosAtivosCount})
            </button>
          )}
        </div>
      </div>

      {/* Lista */}
      <div
        ref={listaOcorrenciasRef}
        className="hist-table-wrapper"
        tabIndex={-1}
        role="region"
        aria-label="Lista de ocorrências"
      >
        <table className="hist-table">
          <thead>
            <tr>
              <th>Empresa</th>
              <th
                onClick={() =>
                  setOrdenacaoData((prev) => (prev === "desc" ? "asc" : "desc"))
                }
                style={{ cursor: "pointer", userSelect: "none" }}
                title="Clique para ordenar por data"
              >
                Data {ordenacaoData === "desc" ? "▼" : "▲"}
              </th>
              <th>Hora</th>
              <th>Departamento</th>
              <th>Tipo de registro</th>
              {role === "master" && <th>WhatsApp</th>}
              <th>Responsável</th>
              <th>ID</th>
            </tr>
          </thead>

          <tbody>
            {!loading &&
              filtradasExibidas.map((o) => {
                const timestamp = getOcorrenciaTimestamp(o);
                const data = timestamp ? new Date(timestamp) : null;

                return (
                  <tr
                    key={o.id}
                    className="hist-row-click"
                    onClick={() => setSelecionada(o)}
                  >
                    <td>
                      {o.empresa}
                      {o.conclusaoUnilateralCapacitacao && (
                        <span
                          role="img"
                          aria-label="Conclusão unilateral da capacitação"
                          title="Conclusão unilateral da capacitação"
                          style={{ marginLeft: "6px" }}
                        >
                          🤝
                        </span>
                      )}
                      {o.favorita && (
                        <Star
                          className="hist-estrela-indicador"
                          size={15}
                          fill="#eab308"
                          color="#eab308"
                          aria-label="Ocorrência com estrela"
                        />
                      )}
                      {o.alerta &&
                        (o.alertaResolvidoPorId ? (
                          <span
                            style={{
                              color: "var(--lt-texto-16a34a, #16a34a)",
                              fontWeight: "bold",
                              marginLeft: "6px",
                            }}
                            title="Alerta Solucionado"
                          >
                            🚨
                          </span>
                        ) : (
                          <span
                            style={{
                              color: "#dc2626",
                              fontWeight: "bold",
                              marginLeft: "6px",
                            }}
                            title="Alerta Ativo"
                          >
                            🚨
                          </span>
                        ))}
                      {o.retirarAlerta && (
                        <span
                          style={{
                            color: "var(--lt-texto-16a34a, #16a34a)",
                            fontWeight: "bold",
                            marginLeft: "6px",
                          }}
                          title="Ocorrência de resolução de alerta"
                        >
                          ✅
                        </span>
                      )}
                      {o.suspenderCliente && (
                        <span
                          style={{
                            marginLeft: "6px",
                          }}
                          title="Ocorrência que suspendeu o cliente"
                        >
                          ⏸️
                        </span>
                      )}
                      {o.retornarEsteira && (
                        <span
                          style={{
                            marginLeft: "6px",
                          }}
                          title="Ocorrência que retornou o cliente à esteira"
                        >
                          ▶️
                        </span>
                      )}
                      {o.cancelarCliente && (
                        <span
                          style={{
                            marginLeft: "6px",
                          }}
                          role="img"
                          aria-label="Ocorrência que cancelou o cliente"
                          title="Ocorrência que cancelou o cliente"
                        >
                          ❌
                        </span>
                      )}

                      {o.chamadoAberto && (
                        <span
                          style={{
                            marginLeft: "6px",
                          }}
                          title={`${o.chamadoDescricao || "—"}${o.chamadoLink ? `\nLink: ${o.chamadoLink}` : ""}`}
                        >
                          🎫
                        </span>
                      )}
                      {o.tipo === "Follow up final" && (
                        <span
                          style={{ marginLeft: "6px" }}
                          title={`Resultado: ${o.followUpResultadoAnalise || "—"}\nContato: ${o.followUpStatusContato || "—"}${o.followUpProximaAcao ? `\nPróxima ação: ${o.followUpProximaAcao}` : ""}${o.followUpEncaminharSuporte ? "\nEncaminhado para o Suporte" : ""}`}
                        >
                          {o.followUpStatusContato === "Aguardando retorno"
                            ? "⏳"
                            : o.followUpEncaminharSuporte
                              ? "✅"
                              : "🧭"}
                        </span>
                      )}
                    </td>

                    <td>{data ? data.toLocaleDateString("pt-BR") : "—"}</td>
                    <td>
                      {data
                        ? data.toLocaleTimeString("pt-BR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "—"}
                    </td>

                    <td>
                      <span
                        className={`hist-item-departamento ${DEPARTAMENTO_CLASS[o.departamento] || ""}`}
                      >
                        <span className="departamento-icon">
                          {DEPARTAMENTO_ICONES[o.departamento]}
                        </span>

                        {o.departamento}
                      </span>
                    </td>

                    <td>
                      {(() => {
                        const tipoInfo = obterInfoTipoOcorrencia(o);
                        return (
                          <>
                            <span
                              className={`hist-item-tipo ${tipoInfo.className}`}
                            >
                              {tipoInfo.label}
                            </span>
                          </>
                        );
                      })()}
                    </td>

                    {role === "master" && (
                      <td>
                        {o.whatsappStatus === "enviado" && (
                          <span
                            style={{
                              color: "var(--lt-texto-16a34a, #16a34a)",
                              fontWeight: "bold",
                            }}
                            title={`Enviado${o.whatsappEnviadoEm ? " em " + new Date(o.whatsappEnviadoEm).toLocaleString("pt-BR") : ""}`}
                          >
                            ✅ Enviado
                          </span>
                        )}
                        {o.whatsappStatus === "parcial" && (
                          <span
                            style={{
                              color: "var(--lt-texto-d97706, #d97706)",
                              fontWeight: "bold",
                            }}
                            title={(o.whatsappDestinatarios || [])
                              .map(
                                (d) =>
                                  `${d.nome}: ${d.status}${d.erro ? " (" + d.erro + ")" : ""}`,
                              )
                              .join("\n")}
                          >
                            ⚠️ Parcial
                          </span>
                        )}
                        {o.whatsappStatus === "falhou" && (
                          <span
                            style={{ color: "#dc2626", fontWeight: "bold" }}
                            title={(o.whatsappDestinatarios || [])
                              .map((d) => d.erro || "")
                              .filter(Boolean)
                              .join("\n")}
                          >
                            ❌ Falhou
                          </span>
                        )}
                        {o.whatsappStatus === "nao_enviado" && (
                          <span
                            style={{ color: "#64748b" }}
                            title="O usuário optou por não enviar"
                          >
                            🚫 Não enviado
                          </span>
                        )}
                        {o.whatsappStatus === "sem_destinatario" && (
                          <span
                            style={{
                              color: "var(--lt-texto-d97706, #d97706)",
                              fontWeight: "bold",
                            }}
                            title="Nenhum destinatário encontrado (telefone do cliente ou destinatário de gestão não cadastrado)"
                          >
                            📵 Sem destinatário
                          </span>
                        )}
                        {!o.whatsappStatus && (
                          <span style={{ color: "#64748b" }}>—</span>
                        )}
                      </td>
                    )}

                    <td>👤 {formatarNome(o.responsavel) || "—"}</td>

                    <td style={{ fontWeight: "600", color: "#64748b" }}>
                      {o.idSeqFormatted || "—"}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>

        <div className="hist-footer-paginacao">
          <div className="hist-total-registros">
            Exibindo de <strong>{totalItems > 0 ? startIndex + 1 : 0}</strong> a{" "}
            <strong>{endIndex}</strong> de <strong>{totalItems}</strong>{" "}
            {totalItems === 1 ? "ocorrência" : "ocorrências"}
          </div>
          {totalPages > 1 && (
            <div className="hist-paginacao-controles">
              <button
                className="btn-paginacao"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
              >
                Anterior
              </button>
              <span className="hist-paginacao-info">
                Página <strong>{currentPage}</strong> de{" "}
                <strong>{totalPages}</strong>
              </span>
              <button
                className="btn-paginacao"
                disabled={currentPage === totalPages}
                onClick={() =>
                  setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                }
              >
                Próxima
              </button>
            </div>
          )}
        </div>

        {selecionada?.id && transferindoOcorrenciaId === selecionada.id && role === "master" && (
          <TransferirOcorrenciaModal
            responsavelAtual={selecionada.responsavel}
            temPontos={!!selecionada.gamificacaoPontoId}
            usuarios={usuariosList}
            salvando={salvandoTransferencia}
            onConfirmar={(uid) => void confirmarTransferencia(uid)}
            onCancelar={() => setTransferindoOcorrenciaId(null)}
          />
        )}

        {selecionada && (
          <div className="hist-detail-overlay">
            <div className="hist-detail-card">
              <div className="hist-detail-header">
                <h2>
                  Detalhes da interação{" "}
                  {selecionada.idSeqFormatted
                    ? `(${selecionada.idSeqFormatted})`
                    : ""}
                </h2>

                <div
                  style={{ display: "flex", alignItems: "center", gap: "6px" }}
                >
                  {podeFavoritar ? (
                    <button
                      type="button"
                      className={`hist-estrela-btn ${selecionada.favorita ? "hist-estrela-btn--ativa" : ""}`}
                      aria-pressed={selecionada.favorita === true}
                      aria-label={
                        selecionada.favorita
                          ? "Remover estrela"
                          : "Marcar ocorrência com estrela"
                      }
                      title={
                        selecionada.favorita
                          ? "Remover estrela"
                          : `Marcar com estrela (${ocorrencias.filter((o) => o.favorita && normalizar(o.empresa) === normalizar(selecionada.empresa)).length}/3 para este cliente)`
                      }
                      disabled={salvandoFavorita}
                      onClick={alternarFavorita}
                    >
                      <Star
                        size={20}
                        fill={selecionada.favorita ? "currentColor" : "none"}
                      />
                    </button>
                  ) : (
                    selecionada.favorita && (
                      <Star
                        size={20}
                        fill="#eab308"
                        color="#eab308"
                        aria-label="Ocorrência com estrela"
                      />
                    )
                  )}
                  <button
                    className="hist-detail-compartilhar"
                    title="Copiar link direto para esta ocorrência"
                    aria-label="Compartilhar ocorrência"
                    onClick={() => {
                      const url = `${window.location.origin}/historico?ocorrencia=${selecionada.id}`;
                      navigator.clipboard.writeText(url);
                      toast.success(
                        "Link copiado! Basta enviar para abrir direto nesta ocorrência.",
                      );
                    }}
                  >
                    <Share2 size={16} />
                  </button>
                  {isTreinador && selecionada.tipo === "Treinamento" && (
                    <button
                      className="hist-detail-compartilhar"
                      title={
                        selecionada.csatReservaId
                          ? "Copiar link do CSAT desta ocorrência"
                          : "Gerar e copiar link do CSAT desta ocorrência"
                      }
                      aria-label={
                        selecionada.csatReservaId
                          ? "Copiar link do CSAT"
                          : "Gerar link do CSAT"
                      }
                      disabled={carregandoLinkCsatOcorrencia}
                      onClick={gerarOuCopiarLinkCsatDaOcorrencia}
                    >
                      {carregandoLinkCsatOcorrencia ? (
                        <span aria-hidden="true">...</span>
                      ) : (
                        <LinkIcon size={16} />
                      )}
                    </button>
                  )}
                  <button
                    className="hist-detail-fechar"
                    onClick={() => fecharDetalhe()}
                    aria-label="Fechar detalhes"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="hist-detail-grid">
                {(() => {
                  if (selecionada.alerta) {
                    if (selecionada.alertaResolvidoPorId) {
                      const resDoc = ocorrencias.find(
                        (o) => o.id === selecionada.alertaResolvidoPorId,
                      );
                      return (
                        <div
                          style={{ gridColumn: "span 2", marginBottom: "10px" }}
                        >
                          <span
                            style={{
                              color: "var(--lt-texto-16a34a, #16a34a)",
                              fontWeight: "bold",
                              fontSize: "0.85rem",
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                              flexWrap: "wrap",
                            }}
                          >
                            ✅🚨 Alerta Solucionado{" "}
                            {resDoc
                              ? `em ${new Date(getOcorrenciaTimestamp(resDoc)).toLocaleDateString("pt-BR")}`
                              : ""}
                            .
                            {resDoc && (
                              <button
                                style={{
                                  textDecoration: "underline",
                                  color: "#2563eb",
                                  background: "none",
                                  border: "none",
                                  padding: 0,
                                  cursor: "pointer",
                                  fontWeight: "bold",
                                  fontSize: "0.85rem",
                                  marginLeft: "5px",
                                }}
                                onClick={() => setSelecionada(resDoc)}
                              >
                                Ver ocorrência de resolução
                              </button>
                            )}
                          </span>
                        </div>
                      );
                    } else {
                      return (
                        <div
                          style={{ gridColumn: "span 2", marginBottom: "10px" }}
                        >
                          <span
                            style={{
                              color: "#dc2626",
                              fontWeight: "bold",
                              fontSize: "0.85rem",
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                            }}
                          >
                            🚨 Ocorrência marcada como Alerta Ativo
                          </span>
                        </div>
                      );
                    }
                  }
                  if (selecionada.retirarAlerta) {
                    const origDoc = ocorrencias.find(
                      (o) => o.id === selecionada.alertaOriginalId,
                    );
                    return (
                      <div
                        style={{ gridColumn: "span 2", marginBottom: "10px" }}
                      >
                        <span
                          style={{
                            color: "var(--lt-texto-16a34a, #16a34a)",
                            fontWeight: "bold",
                            fontSize: "0.85rem",
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            flexWrap: "wrap",
                          }}
                        >
                          ✅ Ocorrência marcada como Resolução de Alerta.
                          {origDoc && (
                            <span
                              style={{
                                color: "#475569",
                                display: "flex",
                                alignItems: "center",
                                gap: "5px",
                                flexWrap: "wrap",
                              }}
                            >
                              Resolução do alerta criado em{" "}
                              {new Date(
                                getOcorrenciaTimestamp(origDoc),
                              ).toLocaleDateString("pt-BR")}
                              .
                              <button
                                style={{
                                  textDecoration: "underline",
                                  color: "#2563eb",
                                  background: "none",
                                  border: "none",
                                  padding: 0,
                                  cursor: "pointer",
                                  fontWeight: "bold",
                                  fontSize: "0.85rem",
                                }}
                                onClick={() => setSelecionada(origDoc)}
                              >
                                Ver ocorrência do alerta original
                              </button>
                            </span>
                          )}
                        </span>
                      </div>
                    );
                  }
                  return null;
                })()}
                <div>
                  <span>Empresa</span>
                  <strong>{selecionada.empresa}</strong>
                </div>

                <div>
                  <span>Departamento</span>
                  <strong>{selecionada.departamento}</strong>
                </div>

                {selecionada.departamento === "Suporte" &&
                  selecionada.csatSuporte && (
                    <div>
                      <span>Nota CSAT</span>
                      <strong>
                        <AvaliacaoCsat
                          nota={selecionada.csatSuporteNota}
                          experiencia={selecionada.csatSuporte}
                        />
                      </strong>
                    </div>
                  )}

                {selecionada.origem === "ssx-desk" &&
                  (selecionada.ssxDesk?.customerName?.trim() ||
                    selecionada.ssxDesk?.customerPhone) && (
                    <div>
                      <span>Contato no SSX Desk</span>
                      <strong>
                        {selecionada.ssxDesk.customerName?.trim() ||
                          "Nome não informado"}
                        {selecionada.ssxDesk.customerPhone &&
                          ` · ${
                            formatarTelefoneExibicao(
                              selecionada.ssxDesk.customerPhone,
                            ) || selecionada.ssxDesk.customerPhone
                          }`}
                      </strong>
                    </div>
                  )}

                <div>
                  <span>Tipo</span>
                  {(() => {
                    const tipoInfo = obterInfoTipoOcorrencia(selecionada);
                    return (
                      <strong
                        className={`hist-item-tipo hist-item-tipo-detail ${tipoInfo.className}`}
                      >
                        {tipoInfo.label}
                      </strong>
                    );
                  })()}
                </div>

                <div>
                  <span>Responsável</span>
                  <div className="hist-detail-responsavel">
                    <strong>
                      {formatarNome(selecionada.responsavel) || "—"}
                    </strong>
                    {role === "master" && selecionada.id && (
                      <button
                        type="button"
                        className="hist-detail-transferir"
                        onClick={() => setTransferindoOcorrenciaId(selecionada.id ?? null)}
                        aria-label={`Transferir ocorrência de ${formatarNome(selecionada.responsavel) || "responsável não informado"} para outra pessoa`}
                      >
                        Transferir
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <span>Data da ocorrência</span>
                  <strong>
                    {new Date(
                      getOcorrenciaTimestamp(selecionada),
                    ).toLocaleDateString("pt-BR")}{" "}
                    {new Date(
                      getOcorrenciaTimestamp(selecionada),
                    ).toLocaleTimeString("pt-BR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </strong>
                </div>

                {selecionada.createdAt &&
                  selecionada.dataOcorrencia > 0 &&
                  selecionada.tipo !== "Problema" &&
                  selecionada.tipo !== "Dúvida" &&
                  selecionada.departamento !== "Suporte" && (
                    <div>
                      <span>
                        {selecionada.tipo === "Informativa" ||
                        selecionada.tipo === "Treinamento"
                          ? "Data do próximo treinamento"
                          : selecionada.tipo === "Checkpoint"
                            ? "Data do checkpoint"
                            : selecionada.tipo === "Gol"
                              ? "Data do gol ⚽"
                              : "Data do agendamento"}
                      </span>
                      <strong>
                        {new Date(
                          selecionada.dataOcorrencia,
                        ).toLocaleDateString("pt-BR")}{" "}
                        {new Date(
                          selecionada.dataOcorrencia,
                        ).toLocaleTimeString("pt-BR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </strong>
                    </div>
                  )}

                {selecionada.tipo === "Follow up final" && (
                  <>
                    <div>
                      <span>Resultado da análise</span>
                      <strong>
                        {selecionada.followUpResultadoAnalise || "—"}
                      </strong>
                    </div>
                    <div>
                      <span>Status do contato</span>
                      <strong>
                        {selecionada.followUpStatusContato || "—"}
                      </strong>
                    </div>
                    {selecionada.followUpProximaAcao && (
                      <div>
                        <span>Próxima ação</span>
                        <strong>{selecionada.followUpProximaAcao}</strong>
                      </div>
                    )}
                    {selecionada.followUpEncaminharSuporte && (
                      <div>
                        <span>Encaminhamento</span>
                        <strong>Encaminhado para o Suporte ✅</strong>
                      </div>
                    )}
                  </>
                )}

                {selecionada.tipo === "Treinamento" && (
                  <>
                    {selecionada.validacaoTentativaId && (
                      <div>
                        <span>Validação do conhecimento</span>
                        <strong>
                          {selecionada.validacaoAprovada
                            ? "Aprovado"
                            : "Não aprovado"}
                          {typeof selecionada.validacaoPercentual ===
                            "number" &&
                            ` · ${selecionada.validacaoPercentual.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`}
                          {typeof selecionada.validacaoNota === "number" &&
                            ` · ${selecionada.validacaoNota.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}/10`}
                        </strong>
                        <button
                          type="button"
                          className="btn-link-template"
                          onClick={() => abrirValidacao(selecionada.empresa)}
                        >
                          Ver respostas na Validação do conhecimento
                        </button>
                      </div>
                    )}
                    {selecionada.treinamentoDataSolicitacao && (
                      <div>
                        <span>Data de solicitação</span>
                        <strong>
                          {(() => {
                            if (
                              selecionada.treinamentoDataSolicitacao.includes(
                                "-",
                              )
                            ) {
                              const [y, m, d] =
                                selecionada.treinamentoDataSolicitacao.split(
                                  "-",
                                );
                              return `${d}/${m}/${y}`;
                            }
                            return selecionada.treinamentoDataSolicitacao;
                          })()}
                        </strong>
                      </div>
                    )}
                    {selecionada.treinamentoTempoAgenda && (
                      <div>
                        <span>Tempo de agenda</span>
                        <strong>{selecionada.treinamentoTempoAgenda}</strong>
                      </div>
                    )}
                    {motivoEsperaValido(
                      selecionada.treinamentoMotivoEspera,
                    ) && (
                      <div>
                        <span>Motivo da espera</span>
                        <strong>
                          {descreverMotivoEsperaTreinamento(
                            selecionada.treinamentoMotivoEspera,
                          )}
                        </strong>
                      </div>
                    )}
                    {selecionada.treinamentoSolicitante && (
                      <div>
                        <span>Solicitante</span>
                        <strong>{selecionada.treinamentoSolicitante}</strong>
                      </div>
                    )}
                    {/* Resumo em tags só aparece quando não há csatRespostas (registros
                        antigos, anteriores ao modelo com nome+opinião por participante) —
                        evita mostrar a mesma informação duas vezes em formatos diferentes. */}
                    {(!selecionada.csatRespostas ||
                      selecionada.csatRespostas.length === 0) &&
                      selecionada.treinamentoResultados &&
                      selecionada.treinamentoResultados.length > 0 && (
                        <div className="hist-detail-training-notes-wrapper">
                          <span>Resultado do CSAT</span>
                          <div className="hist-detail-training-notes-list">
                            {(() => {
                              const notas = notasDosResultados(selecionada);
                              return selecionada.treinamentoResultados.map(
                                (resultado, idx) =>
                                  notas[idx] !== null ? (
                                    <span key={idx} className="nota-treinamento-tag">
                                      <AvaliacaoCsat
                                        nota={notas[idx] ?? undefined}
                                        experiencia={resultado}
                                      />
                                    </span>
                                  ) : (
                                    <span
                                      key={idx}
                                      className={`nota-treinamento-tag ${
                                        resultado === "Bom"
                                          ? "nota-treinamento-tag--bom"
                                          : "nota-treinamento-tag--ruim"
                                      }`}
                                    >
                                      {resultado}
                                    </span>
                                  ),
                              );
                            })()}
                          </div>
                        </div>
                      )}
                    {selecionada.csatRespostas &&
                      selecionada.csatRespostas.length > 0 && (
                        <div className="hist-detail-desc">
                          <span>
                            CSAT ({selecionada.csatRespostas.length}{" "}
                            participante
                            {selecionada.csatRespostas.length === 1 ? "" : "s"})
                          </span>
                        </div>
                      )}
                    {selecionada.csatRespostas?.map((resposta, index) => {
                      const isEditingCsat = editingCsatIdx === index;
                      return (
                        <div key={`csat-${index}`}>
                          {isEditingCsat ? (
                            <div className="hist-atualizacao-edit-container">
                              <span>{resposta.nome}</span>
                              {editingCsatNota > 0 || resposta.nota ? (
                                <fieldset
                                  style={{
                                    display: "flex",
                                    gap: "4px",
                                    border: "none",
                                    padding: 0,
                                    margin: 0,
                                  }}
                                >
                                  <legend
                                    style={{
                                      position: "absolute",
                                      width: 1,
                                      height: 1,
                                      overflow: "hidden",
                                      clip: "rect(0,0,0,0)",
                                    }}
                                  >
                                    Nota de 1 a 5 estrelas
                                  </legend>
                                  {[1, 2, 3, 4, 5].map((valor) => (
                                    <label
                                      key={valor}
                                      title={`${valor} de 5`}
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        cursor: "pointer",
                                      }}
                                    >
                                      <input
                                        type="radio"
                                        name={`csat-nota-${index}`}
                                        value={valor}
                                        checked={editingCsatNota === valor}
                                        onChange={() =>
                                          setEditingCsatNota(valor)
                                        }
                                        style={{
                                          position: "absolute",
                                          opacity: 0,
                                          width: 1,
                                          height: 1,
                                        }}
                                      />
                                      <Star
                                        size={20}
                                        fill={
                                          editingCsatNota >= valor
                                            ? "#eab308"
                                            : "none"
                                        }
                                        color="#eab308"
                                      />
                                    </label>
                                  ))}
                                  <span
                                    aria-hidden="true"
                                    style={{ marginLeft: "4px" }}
                                  >
                                    {editingCsatNota > 0
                                      ? `${editingCsatNota}/5`
                                      : "—"}
                                  </span>
                                </fieldset>
                              ) : (
                                <fieldset
                                  style={{
                                    display: "flex",
                                    gap: "12px",
                                    border: "none",
                                    padding: 0,
                                    margin: 0,
                                  }}
                                >
                                  {["Bom", "Ruim"].map((valor) => (
                                    <label
                                      key={valor}
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "4px",
                                      }}
                                    >
                                      <input
                                        type="radio"
                                        name={`csat-experiencia-${index}`}
                                        value={valor}
                                        checked={
                                          editingCsatExperiencia === valor
                                        }
                                        onChange={() =>
                                          setEditingCsatExperiencia(
                                            valor as "Bom" | "Ruim",
                                          )
                                        }
                                      />
                                      {valor}
                                    </label>
                                  ))}
                                </fieldset>
                              )}
                              <textarea
                                rows={2}
                                maxLength={100}
                                value={editingCsatOpiniao}
                                onChange={(e) =>
                                  setEditingCsatOpiniao(e.target.value)
                                }
                                className="hist-atualizacao-edit-textarea"
                              />
                              <div className="hist-atualizacao-edit-actions">
                                <button
                                  type="button"
                                  className="hist-atualizacao-edit-btn-save"
                                  onClick={() => salvarEdicaoCsat(index)}
                                  disabled={salvando}
                                >
                                  {salvando ? "Salvando..." : "Salvar"}
                                </button>
                                <button
                                  type="button"
                                  className="hist-atualizacao-edit-btn-cancel"
                                  onClick={() => {
                                    setEditingCsatIdx(null);
                                    setEditingCsatOpiniao("");
                                    setEditingCsatNota(0);
                                  }}
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "flex-start",
                                gap: "8px",
                              }}
                            >
                              <div>
                                <span
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "4px",
                                  }}
                                >
                                  {resposta.nome} —{" "}
                                  <AvaliacaoCsat
                                    nota={resposta.nota}
                                    experiencia={resposta.experiencia}
                                  />
                                </span>
                                {resposta.opiniao && <p>{resposta.opiniao}</p>}
                                {resposta.editadoPor && resposta.editadoEm && (
                                  <p
                                    style={{
                                      fontSize: "0.75rem",
                                      opacity: 0.7,
                                      marginTop: "2px",
                                    }}
                                  >
                                    Editado por{" "}
                                    {formatarNome(resposta.editadoPor)} em{" "}
                                    {new Date(
                                      resposta.editadoEm,
                                    ).toLocaleDateString("pt-BR")}{" "}
                                    {new Date(
                                      resposta.editadoEm,
                                    ).toLocaleTimeString("pt-BR", {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </p>
                                )}
                              </div>
                              {role === "master" && (
                                <button
                                  type="button"
                                  className="btn-edit-atualizacao"
                                  onClick={() => {
                                    setEditingCsatIdx(index);
                                    setEditingCsatExperiencia(
                                      resposta.experiencia,
                                    );
                                    setEditingCsatNota(resposta.nota || 0);
                                    setEditingCsatOpiniao(
                                      resposta.opiniao || "",
                                    );
                                  }}
                                >
                                  Editar
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {selecionada.treinamentoNotas &&
                      selecionada.treinamentoNotas.length > 0 && (
                        <details className="hist-detail-training-notes-wrapper hist-detail-legacy-csat">
                          <summary>CSAT (modelo descontinuado)</summary>
                          <div className="hist-detail-training-notes-list">
                            {selecionada.treinamentoNotas.map((nota, idx) => (
                              <span key={idx} className="nota-treinamento-tag">
                                Nota {idx + 1}: {nota}
                              </span>
                            ))}
                            {selecionada.treinamentoNotaMedia !== undefined &&
                              selecionada.treinamentoNotaMedia !== null && (
                                <span className="nota-treinamento-media">
                                  Média: {selecionada.treinamentoNotaMedia}
                                </span>
                              )}
                          </div>
                        </details>
                      )}
                  </>
                )}

                {selecionada.temaOcorrencia &&
                  selecionada.temaOcorrencia.length > 0 && (
                    <div className="hist-detail-desc">
                      <span>
                        {selecionada.tipo === "Dúvida"
                          ? "Assunto da dúvida"
                          : selecionada.tipo === "Solicitação"
                            ? "Assunto da solicitação"
                            : "Temas abordados"}
                      </span>
                      <div className="temas-selecionados">
                        {selecionada.temaOcorrencia.map((tema) => (
                          <span
                            key={tema}
                            className={`tema-tag ${["Ausente", "Cancelado"].includes(tema) ? "tema-tag-alerta" : ""}`}
                          >
                            {tema}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
              </div>

              <div className="hist-detail-desc">
                <span>Descrição</span>
                <p style={{ whiteSpace: "pre-wrap" }}>
                  {selecionada.descricao}
                </p>
              </div>

              {selecionada.atualizacoes &&
                selecionada.atualizacoes.length > 0 && (
                  <div className="hist-atualizacoes">
                    {selecionada.atualizacoes.map((at, i) => {
                      const isEditingThis = editingUpdateIdx === i;
                      return (
                        <div key={i} className="hist-atualizacao-item">
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                            }}
                          >
                            <span className="hist-atualizacao-meta">
                              Atualização em{" "}
                              {new Date(at.updatedAt).toLocaleDateString(
                                "pt-BR",
                              )}{" "}
                              {new Date(at.updatedAt).toLocaleTimeString(
                                "pt-BR",
                                {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                },
                              )}
                              {at.responsavel
                                ? ` · ${formatarNome(at.responsavel)}`
                                : ""}
                              {at.origem === "integracao" && (
                                <span className="hist-atualizacao-integracao">
                                  via {at.sistema || "integração"}
                                </span>
                              )}
                            </span>
                            {!isEditingThis && role === "master" && (
                              <div style={{ display: "flex", gap: "8px" }}>
                                <button
                                  type="button"
                                  className="btn-edit-atualizacao"
                                  onClick={() => {
                                    setEditingUpdateIdx(i);
                                    setEditingUpdateText(at.descricao);
                                  }}
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  className="btn-delete-atualizacao"
                                  onClick={() => excluirAtualizacao(i)}
                                >
                                  Excluir
                                </button>
                              </div>
                            )}
                          </div>

                          {isEditingThis ? (
                            <div className="hist-atualizacao-edit-container">
                              <textarea
                                rows={3}
                                value={editingUpdateText}
                                onChange={(e) =>
                                  setEditingUpdateText(e.target.value)
                                }
                                className="hist-atualizacao-edit-textarea"
                              />
                              <div className="hist-atualizacao-edit-actions">
                                <button
                                  type="button"
                                  className="hist-atualizacao-edit-btn-save"
                                  onClick={() => salvarEdicaoAtualizacao(i)}
                                  disabled={salvando}
                                >
                                  {salvando ? "Salvando..." : "Salvar"}
                                </button>
                                <button
                                  type="button"
                                  className="hist-atualizacao-edit-btn-cancel"
                                  onClick={() => {
                                    setEditingUpdateIdx(null);
                                    setEditingUpdateText("");
                                  }}
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p
                              style={{
                                whiteSpace: "pre-wrap",
                                marginTop: "4px",
                              }}
                            >
                              {at.descricao}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

              {/* Formulário de nova atualização */}
              {novaAtualizacaoAberta && (
                <div className="hist-nova-atualizacao">
                  <div className="hist-campo">
                    <label>Nova descrição *</label>
                    <textarea
                      rows={4}
                      value={novaDescricaoAtual}
                      onChange={(e) => setNovaDescricaoAtual(e.target.value)}
                      placeholder="Descreva a atualização..."
                    />
                  </div>

                  <div className="botoes">
                    <button
                      className="btn-ghost btn-small"
                      onClick={() => {
                        setNovaAtualizacaoAberta(false);
                        setNovaDescricaoAtual("");
                        setNovoResponsavelAtual("");
                      }}
                    >
                      Cancelar
                    </button>
                    <button
                      className="btn-primary btn-small"
                      onClick={salvarNovaAtualizacao}
                      disabled={salvando}
                    >
                      {salvando ? "Salvando..." : "Confirmar atualização"}
                    </button>
                  </div>
                </div>
              )}

              {/* Bloco de status WhatsApp — para qualquer ocorrência com envio registrado,
                  ou que dispare notificação de gestão (alerta/suspensão, retirada do
                  alerta/retorno à esteira) ou treinamento realizado, mesmo sem envio registrado. */}
              {(selecionada.whatsappStatus ||
                selecionada.alerta ||
                selecionada.suspenderCliente ||
                selecionada.cancelarCliente ||
                selecionada.retirarAlerta ||
                selecionada.retornarEsteira ||
                podeNotificarTreinamento(selecionada)) && (
                <div
                  style={{
                    marginTop: "16px",
                    padding: "14px 16px",
                    borderRadius: "10px",
                    background:
                      "var(--lt-fundo-ffffff08, rgba(255,255,255,0.03))",
                    border:
                      selecionada.whatsappStatus === "enviado"
                        ? "1px solid rgba(34,197,94,0.25)"
                        : selecionada.whatsappStatus === "falhou"
                          ? "1px solid rgba(239,68,68,0.3)"
                          : selecionada.whatsappStatus === "nao_enviado"
                            ? "1px solid var(--lt-borda-64748b4d, rgba(100,116,139,0.3))"
                            : selecionada.whatsappStatus === "sem_destinatario"
                              ? "1px solid rgba(217,119,6,0.3)"
                              : selecionada.whatsappStatus === "parcial"
                                ? "1px solid rgba(251,191,36,0.3)"
                                : "1px solid var(--lt-borda-64748b4d, rgba(100,116,139,0.3))",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      marginBottom:
                        (selecionada.whatsappDestinatarios ?? []).length > 0
                          ? "10px"
                          : 0,
                    }}
                  >
                    <span
                      style={{
                        fontSize: "0.8rem",
                        fontWeight: 700,
                        color:
                          selecionada.whatsappStatus === "enviado"
                            ? "var(--lt-texto-22c55e, #22c55e)"
                            : selecionada.whatsappStatus === "falhou"
                              ? "var(--lt-texto-ef4444, #ef4444)"
                              : selecionada.whatsappStatus === "nao_enviado"
                                ? "var(--lt-texto-94a3b8, #94a3b8)"
                                : selecionada.whatsappStatus ===
                                    "sem_destinatario"
                                  ? "var(--lt-texto-d97706, #d97706)"
                                  : selecionada.whatsappStatus === "parcial"
                                    ? "var(--lt-texto-fbbf24, #fbbf24)"
                                    : "var(--lt-texto-94a3b8, #94a3b8)",
                      }}
                    >
                      {selecionada.whatsappStatus === "enviado"
                        ? "✅ Notificação WhatsApp enviada"
                        : selecionada.whatsappStatus === "falhou"
                          ? "❌ Falha ao enviar notificação WhatsApp"
                          : selecionada.whatsappStatus === "nao_enviado"
                            ? "🚫 Notificação WhatsApp não enviada"
                            : selecionada.whatsappStatus === "sem_destinatario"
                              ? "📵 Nenhum destinatário encontrado para envio"
                              : selecionada.whatsappStatus === "parcial"
                                ? "⚠️ Notificação WhatsApp enviada parcialmente"
                                : "🔔 Notificação de gestão ainda não registrada"}
                      {selecionada.whatsappEnviadoEm ? (
                        <span
                          style={{
                            fontWeight: 400,
                            color:
                              "var(--text-muted, var(--lt-texto-94a3b8, #94a3b8))",
                            marginLeft: "6px",
                          }}
                        >
                          {"·"}{" "}
                          {new Date(
                            selecionada.whatsappEnviadoEm,
                          ).toLocaleString("pt-BR", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      className="btn-primary btn-small"
                      onClick={() => {
                        if (
                          selecionada.alerta ||
                          selecionada.retirarAlerta ||
                          selecionada.suspenderCliente ||
                          selecionada.cancelarCliente ||
                          selecionada.retornarEsteira
                        ) {
                          reabrirNotificacaoGestao(selecionada);
                        } else if (selecionada.tipo === "Treinamento") {
                          reabrirNotificacaoEsteira(selecionada);
                        } else {
                          // Fallback
                          reabrirNotificacaoEsteira(selecionada);
                        }
                      }}
                      style={{
                        background:
                          selecionada.whatsappStatus === "enviado"
                            ? "transparent"
                            : "var(--warning-color, #f59e0b)",
                        border:
                          selecionada.whatsappStatus === "enviado"
                            ? "1px solid var(--lt-borda-ffffff26, rgba(255,255,255,0.15))"
                            : "1px solid transparent",
                        whiteSpace: "nowrap",
                        flexShrink: 0,
                      }}
                    >
                      {selecionada.whatsappStatus === "nao_enviado" ||
                      selecionada.whatsappStatus === "sem_destinatario" ||
                      !selecionada.whatsappStatus
                        ? "Enviar agora"
                        : selecionada.whatsappStatus === "enviado"
                          ? "Enviar novamente"
                          : "Tentar novamente"}
                    </button>
                  </div>

                  {/* Lista detalhada por destinatário */}
                  {(selecionada.whatsappDestinatarios ?? []).length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "5px",
                      }}
                    >
                      {selecionada.whatsappDestinatarios!.map((d) => (
                        <div
                          key={d.telefone}
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            padding: "7px 10px",
                            borderRadius: "7px",
                            background:
                              d.status === "falhou"
                                ? "rgba(239,68,68,0.08)"
                                : "rgba(34,197,94,0.06)",
                            border:
                              d.status === "falhou"
                                ? "1px solid rgba(239,68,68,0.2)"
                                : "1px solid rgba(34,197,94,0.15)",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                            }}
                          >
                            <span
                              style={{
                                fontSize: "0.82rem",
                                color:
                                  "var(--text-color, var(--lt-texto-ffffff, #fff))",
                                fontWeight: 500,
                              }}
                            >
                              {d.nome}
                            </span>
                            <span
                              style={{
                                fontSize: "0.78rem",
                                color:
                                  d.status === "enviado"
                                    ? "var(--lt-texto-22c55e, #22c55e)"
                                    : "var(--lt-texto-ef4444, #ef4444)",
                                fontWeight: 600,
                              }}
                            >
                              {d.status === "enviado"
                                ? "✅ Enviado"
                                : "❌ Falhou"}
                            </span>
                          </div>
                          {d.status === "falhou" && d.erro && (
                            <div
                              style={{
                                marginTop: "4px",
                                fontSize: "0.76rem",
                                color: "var(--lt-texto-fca5a5, #fca5a5)",
                                lineHeight: 1.4,
                              }}
                            >
                              {d.erro}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="botoes">
                {!novaAtualizacaoAberta &&
                  podeIncluirAtualizacaoOcorrencia(
                    role,
                    cargo,
                    selecionada,
                  ) && (
                    <button
                      className="btn-secondary btn-small"
                      onClick={() => setNovaAtualizacaoAberta(true)}
                    >
                      + Incluir nova atualização
                    </button>
                  )}

                {podeEditarOcorrencia(role, cargo, selecionada) && (
                  <button
                    className="btn-secondary btn-small"
                    onClick={() => {
                      fecharDetalhe();
                      abrirEdicao(selecionada);
                    }}
                  >
                    Editar
                  </button>
                )}

                {role === "master" && (
                  <button
                    className="btn-danger"
                    onClick={() => {
                      fecharDetalhe();
                      excluir(selecionada.id!);
                    }}
                  >
                    Excluir
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {!loading && filtradas.length === 0 && (
          <div className="hist-empty">
            <p className="hist-empty-icon">📋</p>
            <p>Nenhuma ocorrência encontrada.</p>
          </div>
        )}
      </div>

      {/* Painel lateral de formulário */}
      {painelAberto && (
        <div className="hist-overlay">
          <div className="hist-painel">
            <div className="hist-painel-header">
              <h2>{editandoId ? "Editar ocorrência" : "Nova ocorrência"}</h2>
              <button
                className="hist-fechar"
                onClick={() => cancelar()}
                aria-label="Fechar painel"
                disabled={salvando}
              >
                <X size={18} />
              </button>
            </div>

            {editandoValidacao && (
              <div className="hist-aviso-validacao" role="note">
                Ocorrência da Validação do conhecimento. Empresa, tipo e temas
                ficam fixos porque ligam o registro à avaliação e à esteira. As
                demais alterações valem também para a Validação e a Gamificação
                e ficam registradas nas atualizações.
              </div>
            )}

            <div className="hist-campo">
              <label>Empresa *</label>
              <input
                list="empresas-list"
                value={form.empresa}
                disabled={editandoValidacao}
                onChange={(e) => set("empresa", e.target.value)}
                placeholder="Digite para buscar..."
              />
              <datalist id="empresas-list">
                {empresasList
                  .sort((a, b) =>
                    a.nomeEmpresa.localeCompare(b.nomeEmpresa, "pt-BR"),
                  )
                  .map((e) => (
                    <option key={e.id} value={e.nomeEmpresa} />
                  ))}
              </datalist>
            </div>

            {(isTreinador ||
              form.departamento === "Suporte" ||
              form.tipo === "Problema" ||
              form.tipo === "Dúvida") && (
              <div className="hist-campo hist-campo-row">
                <div>
                  <label>
                    {(() => {
                      if (
                        form.departamento === "Suporte" ||
                        form.tipo === "Problema" ||
                        form.tipo === "Dúvida"
                      ) {
                        return "Data da ocorrência (não obrigatório)";
                      }
                      if (
                        form.tipo === "Informativa" ||
                        form.tipo === "Treinamento"
                      ) {
                        return "Data do próximo treinamento (não obrigatório)";
                      }
                      if (form.tipo === "Checkpoint") {
                        return "Data do checkpoint *";
                      }
                      if (form.tipo === "Gol") {
                        return "Data do gol ⚽";
                      }
                      return "Data do agendamento (não obrigatório)";
                    })()}
                  </label>
                  <input
                    type="date"
                    value={form.dataOcorrencia}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        dataOcorrencia: e.target.value,
                      })
                    }
                    required={form.tipo === "Checkpoint"}
                  />
                </div>

                <div>
                  <label>Hora (não obrigatório)</label>
                  <input
                    type="time"
                    value={form.horaOcorrencia ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, horaOcorrencia: e.target.value })
                    }
                  />
                </div>
              </div>
            )}

            {role === "master" && (
              <div className="hist-campo hist-campo-row">
                <div>
                  <label>Data de criação (apenas Master)</label>
                  <input
                    type="date"
                    value={form.createdAt ?? ""}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        createdAt: e.target.value,
                        treinamentoMotivoEspera: null,
                      })
                    }
                  />
                </div>

                <div>
                  <label>Hora de criação (apenas Master)</label>
                  <input
                    type="time"
                    value={form.horaCriacao ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, horaCriacao: e.target.value })
                    }
                  />
                </div>
              </div>
            )}

            <div className="hist-campo hist-campo-row">
              <label>
                Tipo de ocorrência {editandoImportadaSsx ? "(opcional)" : "*"}
              </label>
              <select
                value={form.tipo}
                disabled={editandoValidacao}
                onChange={(e) => {
                  const valor = e.target.value;
                  if (
                    valor === "Follow up final" &&
                    !editandoId &&
                    form.empresa &&
                    obterUltimoFollowUpFinal(ocorrencias, form.empresa)
                      ?.followUpProximaAcao === "Reforço de treinamento"
                  ) {
                    setFollowUpGateAberto(true);
                    return;
                  }
                  set("tipo", valor);
                }}
              >
                <option value="">
                  {editandoImportadaSsx ? "Sem classificação" : "Selecione..."}
                </option>
                {getAllowedTypes().map((t) => (
                  <option
                    key={t}
                    value={t}
                    disabled={t === "Treinamento" && treinamentoIndisponivel}
                  >
                    {t}
                  </option>
                ))}
              </select>
              {treinamentoIndisponivel && (
                <small role="status">
                  Cliente suspenso: Treinamento está indisponível. Os demais
                  tipos continuam disponíveis.
                </small>
              )}
            </div>

            {(!editandoId || reservaEditando) &&
              isTreinador &&
              form.tipo === "Treinamento" &&
              !isSelectedEmpresaOngoing &&
              !isSelectedEmpresaConcluida && (
                <div className="hist-campo score-btn-container">
                  <button
                    type="button"
                    className="btn-calcular-score"
                    onClick={() => {
                      setDuvidasTemasHistorico(
                        selectedEmpresaObj?.duvidasTemasAnteriores || [],
                      );
                      setNovaDuvidaTemaHistorico("");
                      // Reabre com o ajuste deste registro ou, se ainda não houver, com
                      // o do último cálculo gravado no cliente.
                      setAjustePercepcaoHistorico(
                        rascunhoDoAjustePercepcao(
                          calculoScoreResult
                            ? calculoScoreResult.ajustePercepcao
                            : selectedEmpresaObj?.scoreAjustePercepcao,
                        ),
                      );
                      setModalScoreAberto(true);
                    }}
                  >
                    📊 Calcular Score do Cliente
                  </button>
                  {calculoScoreResult &&
                    (calculoScoreResult.isNeutro ? (
                      <span className="score-result-badge--neutro">
                        Score: <strong>Neutro</strong> ✅
                      </span>
                    ) : (
                      <span
                        className={`score-result-badge ${calculoScoreResult.tipo === "Safety" ? "score-result-badge--safety" : "score-result-badge--fast"}`}
                        style={{ marginTop: "6px" }}
                      >
                        Score:{" "}
                        <strong>
                          {calculoScoreResult.score !== null
                            ? calculoScoreResult.score.toFixed(1)
                            : ""}
                        </strong>{" "}
                        ({calculoScoreResult.tipo}) ✅
                      </span>
                    ))}
                </div>
              )}

            <div className="hist-campo">
              <label>Departamento *</label>
              <select
                value={form.departamento}
                onChange={(e) => set("departamento", e.target.value)}
                disabled={getAllowedDepartments().length === 1}
              >
                <option value="">Selecione...</option>
                {getAllowedDepartments().map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            {form.departamento === "Suporte" && (
              <div className="hist-campo">
                <span className="hist-campo-rotulo">Nota CSAT (Opcional)</span>
                <div className="csat-estrelas-campo">
                  <SeletorEstrelasCsat
                    nota={form.csatSuporteNota ?? null}
                    rotulo="Nota CSAT do contato com o Suporte, de 1 a 5 estrelas"
                    onChange={(nota) =>
                      setForm((f) => ({
                        ...f,
                        csatSuporteNota: nota,
                        csatSuporte: resultadoDaNota(nota),
                      }))
                    }
                  />
                  {(form.csatSuporteNota || form.csatSuporte) && (
                    <button
                      type="button"
                      className="csat-estrelas-limpar"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          csatSuporteNota: null,
                          csatSuporte: "",
                        }))
                      }
                    >
                      Limpar
                    </button>
                  )}
                </div>
                {!form.csatSuporteNota && form.csatSuporte && (
                  <span className="csat-estrelas-legado">
                    Registrada antes das estrelas como "{form.csatSuporte}".
                    Escolha as estrelas para atualizar.
                  </span>
                )}
              </div>
            )}

            {form.tipo === "Dúvida" && (
              <AssuntoOcorrenciaCampo
                categoria="duvida"
                rotulo="Assunto da dúvida"
                obrigatorio
                opcoes={duvidaOpcoes}
                selecionados={form.temaOcorrencia ?? []}
                onAlternar={alternarAssunto}
                busca={buscaAssunto}
                onBusca={setBuscaAssunto}
                podeCriar={role === "master"}
                onCriado={(nome) => aoCriarAssunto("duvida", nome)}
              />
            )}

            {form.tipo === "Problema" && (
              <div className="hist-campo">
                <label
                  className="checkbox-label"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={form.chamadoAberto ?? false}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        chamadoAberto: e.target.checked,
                        ...(e.target.checked
                          ? {}
                          : { chamadoDescricao: "", chamadoLink: "" }),
                      })
                    }
                  />
                  Foi aberto um chamado para esse problema? 🎫
                </label>

                {form.chamadoAberto && (
                  <div
                    style={{
                      marginTop: "0.75rem",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.75rem",
                    }}
                  >
                    <div>
                      <label>Qual o problema que está sendo resolvido? *</label>
                      <textarea
                        rows={3}
                        value={form.chamadoDescricao ?? ""}
                        onChange={(e) =>
                          set("chamadoDescricao", e.target.value)
                        }
                        placeholder="Descreva o problema relacionado ao chamado..."
                      />
                    </div>
                    <div>
                      <label>Link relacionado ao chamado (opcional)</label>
                      <input
                        type="text"
                        value={form.chamadoLink ?? ""}
                        onChange={(e) => set("chamadoLink", e.target.value)}
                        placeholder="https://..."
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {form.tipo === "Follow up final" && (
              <div className="hist-campo">
                <label>Resultado da análise *</label>
                <div className="radio-group-score">
                  {(
                    [
                      "Aplicado",
                      "Sem evidência de aplicação",
                      "Parcialmente aplicado",
                    ] as const
                  ).map((opcao) => (
                    <label key={opcao}>
                      <input
                        type="radio"
                        name="followUpResultadoAnalise"
                        value={opcao}
                        checked={form.followUpResultadoAnalise === opcao}
                        onChange={() => set("followUpResultadoAnalise", opcao)}
                      />
                      {opcao}
                    </label>
                  ))}
                </div>

                <label style={{ marginTop: "0.75rem", display: "block" }}>
                  Status do contato *
                </label>
                <div className="radio-group-score">
                  {(
                    ["Aguardando retorno", "Contato bem-sucedido"] as const
                  ).map((opcao) => (
                    <label key={opcao}>
                      <input
                        type="radio"
                        name="followUpStatusContato"
                        value={opcao}
                        checked={form.followUpStatusContato === opcao}
                        onChange={() =>
                          setForm({
                            ...form,
                            followUpStatusContato: opcao,
                            ...(opcao === "Aguardando retorno"
                              ? {
                                  followUpProximaAcao: "",
                                  followUpEncaminharSuporte: false,
                                }
                              : {}),
                          })
                        }
                      />
                      {opcao}
                    </label>
                  ))}
                </div>
                {form.followUpStatusContato === "Aguardando retorno" && (
                  <small role="status">
                    A ocorrência pode ser salva assim. Edite-a depois para
                    registrar o resultado do contato.
                  </small>
                )}

                {form.followUpStatusContato === "Contato bem-sucedido" && (
                  <>
                    <label style={{ marginTop: "0.75rem", display: "block" }}>
                      Próxima ação *
                    </label>
                    <div className="radio-group-score">
                      {(
                        [
                          "Nenhuma ação necessária",
                          "Orientação complementar",
                          "Reforço de treinamento",
                        ] as const
                      ).map((opcao) => (
                        <label key={opcao}>
                          <input
                            type="radio"
                            name="followUpProximaAcao"
                            value={opcao}
                            checked={form.followUpProximaAcao === opcao}
                            onChange={() =>
                              setForm({
                                ...form,
                                followUpProximaAcao: opcao,
                                ...(opcao === "Reforço de treinamento"
                                  ? { followUpEncaminharSuporte: false }
                                  : {}),
                              })
                            }
                          />
                          {opcao}
                        </label>
                      ))}
                    </div>

                    {form.followUpProximaAcao &&
                      form.followUpProximaAcao !== "Reforço de treinamento" && (
                        <label
                          className="checkbox-label"
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            cursor: "pointer",
                            marginTop: "0.75rem",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={form.followUpEncaminharSuporte ?? false}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                followUpEncaminharSuporte: e.target.checked,
                              })
                            }
                          />
                          Encaminhar pro suporte (conclui o acompanhamento do
                          cliente) ✅
                        </label>
                      )}
                    {form.followUpProximaAcao === "Reforço de treinamento" && (
                      <small role="status">
                        O cliente permanece na esteira até um novo follow up
                        final.
                      </small>
                    )}
                  </>
                )}
              </div>
            )}

            {form.tipo === "Solicitação" && (
              <AssuntoOcorrenciaCampo
                categoria="solicitacao"
                rotulo="Assunto da solicitação"
                opcoes={solicitacaoOpcoes}
                selecionados={form.temaOcorrencia ?? []}
                onAlternar={alternarAssunto}
                busca={buscaAssunto}
                onBusca={setBuscaAssunto}
                podeCriar={role === "master"}
                onCriado={(nome) => aoCriarAssunto("solicitacao", nome)}
              />
            )}

            {form.tipo === "Treinamento" && editandoValidacao && (
              <div className="hist-campo">
                <label>Temas abordados</label>
                <div className="temas-selecionados">
                  {(form.temaOcorrencia ?? []).map((tema) => (
                    <span key={tema} className="tema-tag">
                      {tema}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {form.tipo === "Treinamento" && !editandoValidacao && (
              <div className="hist-campo">
                <label>Temas abordados (obrigatório)</label>

                {/* Toggle de revisão */}
                {!isSelectedEmpresaOngoing && !temaForaEsteira && (
                  <label
                    className="checkbox-label revisao-toggle"
                    title="Revisões não avançam a posição na esteira"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      marginBottom: "10px",
                      padding: "8px 12px",
                      borderRadius: "8px",
                      background: isRevisao
                        ? "rgba(99,102,241,0.12)"
                        : "var(--lt-fundo-ffffff0a, rgba(255,255,255,0.04))",
                      border: isRevisao
                        ? "1px solid rgba(99,102,241,0.4)"
                        : "1px solid var(--lt-borda-ffffff14, rgba(255,255,255,0.08))",
                      cursor: "pointer",
                      transition: "all 0.2s ease",
                      fontWeight: isRevisao ? 600 : 400,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isRevisao}
                      onChange={(e) => {
                        setIsRevisao(e.target.checked);
                        // Desmarcar a revisão total também limpa as marcações
                        // individuais recuperadas ao abrir uma ocorrência.
                        if (!e.target.checked) setTemasRevisados([]);
                      }}
                      style={{ cursor: "pointer" }}
                    />
                    <span>📝 Todos os temas são revisão</span>
                    <small
                      style={{
                        color: "var(--lt-texto-94a3b8, #94a3b8)",
                        fontWeight: 400,
                      }}
                    >
                      {isRevisao
                        ? '(não avança a esteira — tags: "Revisão de...")'
                        : "(para revisão parcial, selecione os temas abaixo)"}
                    </small>
                  </label>
                )}

                {/* Toggle de tema fora da esteira */}
                {!isSelectedEmpresaOngoing && !isRevisao && (
                  <label
                    className="checkbox-label tema-fora-esteira-toggle"
                    title="Use para clientes que já concluíram a esteira (ou continuam além dela) e vão treinar um tema que não está na lista padrão"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      marginBottom: "10px",
                      padding: "8px 12px",
                      borderRadius: "8px",
                      background: temaForaEsteira
                        ? "rgba(16,185,129,0.12)"
                        : "var(--lt-fundo-ffffff0a, rgba(255,255,255,0.04))",
                      border: temaForaEsteira
                        ? "1px solid rgba(16,185,129,0.4)"
                        : "1px solid var(--lt-borda-ffffff14, rgba(255,255,255,0.08))",
                      cursor: "pointer",
                      transition: "all 0.2s ease",
                      fontWeight: temaForaEsteira ? 600 : 400,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={temaForaEsteira}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setTemaForaEsteira(checked);
                        if (checked) {
                          setTemasRevisados([]);
                          setTemaOcorrenciaOngoingText(
                            (form.temaOcorrencia ?? []).join(", "),
                          );
                        }
                      }}
                      style={{ cursor: "pointer" }}
                    />
                    <span>🆕 Tema fora da esteira</span>
                    <small
                      style={{
                        color: "var(--lt-texto-94a3b8, #94a3b8)",
                        fontWeight: 400,
                      }}
                    >
                      {temaForaEsteira
                        ? "(não avança a esteira — digite o tema livremente)"
                        : "(marque para treinar um tema que não está previsto na esteira)"}
                    </small>
                  </label>
                )}
                {isSelectedEmpresaOngoing || temaForaEsteira ? (
                  <input
                    type="text"
                    value={temaOcorrenciaOngoingText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTemaOcorrenciaOngoingText(val);
                      setForm((f) => ({
                        ...f,
                        temaOcorrencia: normalizarTemasTreinamento(
                          val.split(","),
                        ),
                      }));
                    }}
                    placeholder="Digite os temas separados por vírgula..."
                  />
                ) : (
                  <div className="temas-lista">
                    {(() => {
                      const empresaSelecionada = empresasList.find(
                        (e) =>
                          normalizar(e.nomeEmpresa) ===
                          normalizar(form.empresa),
                      );
                      const temaGolEmpresa =
                        empresaSelecionada?.temaGol?.trim();
                      const opcoes = normalizarTemasTreinamento([
                        "Ausente",
                        "Cancelado",
                        ...(empresaSelecionada?.temaText
                          ? empresaSelecionada.temaText
                              // Um tema por linha, como na esteira. Espaço duplo
                              // dentro do nome não separa temas.
                              .split("\n")
                              .filter((t) => t.trim())
                          : []),
                        // Mantém editáveis temas antigos que saíram da esteira.
                        ...(form.temaOcorrencia ?? []),
                      ]);

                      // Validação e Certificado Systemsat só são marcados pela aprovação na validação.
                      return opcoes.map((tema, indiceOpcao) =>
                        isTemaRegistradoPelaValidacao(tema) ? (
                          <label
                            key={tema}
                            className="tema-opcao tema-opcao-bloqueada"
                            title="Registrado pelo módulo Validação do conhecimento"
                          >
                            <input
                              type="checkbox"
                              checked={false}
                              disabled
                              aria-describedby={`hist-tema-bloqueado-ajuda-${indiceOpcao}`}
                            />
                            {tema}
                            <small id={`hist-tema-bloqueado-ajuda-${indiceOpcao}`}>
                              {normalizar(tema) === normalizar("Validação do conhecimento")
                                ? "Registre pelo menu Validação do conhecimento"
                                : "Marcado com a aprovação na validação (80% ou mais)"}
                            </small>
                          </label>
                        ) : (
                          <label key={tema} className="tema-opcao">
                            <input
                              type="checkbox"
                              checked={
                                form.temaOcorrencia?.includes(tema) ?? false
                              }
                              onChange={(e) => {
                                const atual = form.temaOcorrencia ?? [];
                                if (!e.target.checked) {
                                  setTemasRevisados((temas) =>
                                    temas.filter((t) => t !== tema),
                                  );
                                }
                                const novoTema = e.target.checked
                                  ? normalizarTemasTreinamento([...atual, tema])
                                  : atual.filter((t) => t !== tema);
                                setForm({
                                  ...form,
                                  temaOcorrencia: novoTema,
                                });
                                setTemaOcorrenciaOngoingText(
                                  novoTema.join(", "),
                                );
                              }}
                            />
                            {tema}
                            {form.temaOcorrencia?.includes(tema) &&
                              (isRevisao || temasRevisados.includes(tema)) &&
                              !["ausente", "cancelado"].includes(
                                tema.trim().toLowerCase(),
                              ) && (
                                <small
                                  style={{
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                    background: "rgba(99, 102, 241, 0.15)",
                                    fontWeight: 600,
                                  }}
                                >
                                  Revisão
                                </small>
                              )}
                            {temaGolEmpresa &&
                              tema.trim() === temaGolEmpresa && (
                                <span
                                  className="tema-gol-badge"
                                  title="Tema marcado como Gol na Esteira"
                                >
                                  ⚽
                                </span>
                              )}
                          </label>
                        ),
                      );
                    })()}
                  </div>
                )}
              </div>
            )}

            {form.tipo === "Treinamento" &&
              !editandoValidacao &&
              !isSelectedEmpresaOngoing &&
              !temaForaEsteira &&
              (form.temaOcorrencia ?? []).some(
                (tema) =>
                  !["ausente", "cancelado"].includes(tema.trim().toLowerCase()),
              ) && (
                <div className="hist-campo">
                  <label>Quais temas foram revisados?</label>
                  <div className="temas-lista">
                    {(form.temaOcorrencia ?? [])
                      .filter(
                        (tema) =>
                          !["ausente", "cancelado"].includes(
                            tema.trim().toLowerCase(),
                          ),
                      )
                      .map((tema) => (
                        <label key={tema} className="tema-opcao">
                          <input
                            type="checkbox"
                            checked={isRevisao || temasRevisados.includes(tema)}
                            onChange={(e) => {
                              const atual = isRevisao
                                ? (form.temaOcorrencia ?? []).filter(
                                    isTemaTreinamento,
                                  )
                                : temasRevisados;
                              setIsRevisao(false);
                              setTemasRevisados(
                                e.target.checked
                                  ? normalizarTemasTreinamento([...atual, tema])
                                  : atual.filter((t) => t !== tema),
                              );
                            }}
                          />
                          Revisão de {tema}
                        </label>
                      ))}
                  </div>
                  <small>
                    Marque manualmente os temas que forem revisão. Apenas os
                    temas não marcados como revisão avançam a esteira.
                  </small>
                </div>
              )}

            {form.tipo === "Treinamento" && (
              <>
                <div className="hist-campo hist-campo-row">
                  <div>
                    <label>Data de solicitação *</label>
                    <input
                      type="date"
                      value={form.treinamentoDataSolicitacao ?? ""}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          treinamentoDataSolicitacao: e.target.value,
                          treinamentoMotivoEspera: null,
                        })
                      }
                      required
                    />
                  </div>

                  <div>
                    <label>
                      Tempo de agenda{" "}
                      {(form.temaOcorrencia ?? []).some(
                        (t) =>
                          t.trim().toLowerCase() === "cancelado" ||
                          t.trim().toLowerCase() === "ausente",
                      )
                        ? ""
                        : "*"}
                    </label>
                    <input
                      type="time"
                      value={form.treinamentoTempoAgenda ?? ""}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          treinamentoTempoAgenda: e.target.value,
                        })
                      }
                      required={
                        !(form.temaOcorrencia ?? []).some(
                          (t) =>
                            t.trim().toLowerCase() === "cancelado" ||
                            t.trim().toLowerCase() === "ausente",
                        )
                      }
                    />
                  </div>
                </div>

                {motivoEsperaValido(form.treinamentoMotivoEspera) && (
                  <div className="hist-campo">
                    <label htmlFor="hist-motivo-espera">Motivo da espera</label>
                    <select
                      id="hist-motivo-espera"
                      value={form.treinamentoMotivoEspera}
                      onChange={(event) => {
                        if (motivoEsperaValido(event.target.value))
                          setForm({
                            ...form,
                            treinamentoMotivoEspera: event.target.value,
                          });
                      }}
                    >
                      <option value="cliente">
                        Data distante a pedido do cliente
                      </option>
                      <option value="agenda_treinador">
                        Disponibilidade da agenda do treinador
                      </option>
                    </select>
                    <small>
                      A espera continua na média geral do relatório. Ao alterar
                      as datas, o motivo será solicitado novamente.
                    </small>
                  </div>
                )}

                <div className="hist-campo">
                  <label>Quem solicitou *</label>
                  <select
                    value={form.treinamentoSolicitante ?? "CS"}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        treinamentoSolicitante: e.target.value,
                      })
                    }
                    required
                  >
                    {SOLICITANTES_TREINAMENTO.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="hist-campo training-notes-container">
                  <div className="training-notes-header">
                    <label>
                      {reservaEditando
                        ? "Avaliações recebidas no CSAT"
                        : "Resultado do CSAT (Opcional)"}
                    </label>
                    {!reservaEditando && (
                      <button
                        type="button"
                        className="btn-add-nota-icon"
                        onClick={handleAddResultado}
                      >
                        + Adicionar Resultado
                      </button>
                    )}
                  </div>
                  {reservaEditando ? (
                    reservaEditando.respostas.length > 0 ? (
                      <ul className="training-notes-list csat-avaliacoes-lista">
                        {reservaEditando.respostas.map((resposta, idx) => (
                          <li key={idx} className="training-note-item csat-avaliacao-item">
                            <span className="csat-avaliacao-nome">{formatarNome(resposta.nome) || resposta.nome}</span>
                            <AvaliacaoCsat
                              nota={resposta.nota}
                              experiencia={resposta.experiencia}
                            />
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="training-no-notes-text">
                        Nenhuma avaliação recebida até o momento.
                      </span>
                    )
                  ) : !form.treinamentoResultados ||
                    form.treinamentoResultados.length === 0 ? (
                    <span className="training-no-notes-text">
                      Nenhum resultado registrado (treinamento sem resposta
                      CSAT).
                    </span>
                  ) : (
                    <div className="training-notes-list training-notes-list--estrelas">
                      {form.treinamentoResultados.map((resultado, idx) => (
                        <div key={idx} className="training-note-item">
                          <SeletorEstrelasCsat
                            nota={form.treinamentoResultadosNotas?.[idx] ?? null}
                            rotulo={`Nota CSAT do resultado ${idx + 1}, de 1 a 5 estrelas`}
                            onChange={(nota) => handleNotaResultado(idx, nota)}
                          />
                          {!form.treinamentoResultadosNotas?.[idx] &&
                            (resultado === "Bom" || resultado === "Ruim") && (
                              <span className="csat-estrelas-legado">
                                Registrado como "{resultado}"
                              </span>
                            )}
                          <button
                            type="button"
                            onClick={() => handleRemoveResultado(idx)}
                            className="btn-remove-nota"
                            title="Remover resultado"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {!reservaEditando &&
                    form.treinamentoNotas &&
                    form.treinamentoNotas.length > 0 && (
                      <span className="training-no-notes-text">
                        Notas antigas (modelo 1 a 5) já registradas neste
                        treinamento: {form.treinamentoNotas.join(", ")}. Elas
                        são preservadas, mas não podem mais ser editadas.
                      </span>
                    )}
                </div>
              </>
            )}

            {!editandoValidacao && (
              <div className="hist-campo hist-campo-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={form.alerta ?? false}
                    disabled={form.retirarAlerta ?? false}
                    onChange={(e) =>
                      setForm({ ...form, alerta: e.target.checked })
                    }
                  />
                  Definir como alerta 🔥
                </label>

                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={form.retirarAlerta ?? false}
                    disabled={form.alerta ?? false}
                    onChange={(e) =>
                      setForm({ ...form, retirarAlerta: e.target.checked })
                    }
                  />
                  Retirar do alerta ✅
                </label>
              </div>
            )}

            {(() => {
              if (editandoValidacao) return null;
              const empresaObjetoForm = empresasList.find(
                (e) => normalizar(e.nomeEmpresa) === normalizar(form.empresa),
              );
              // Cancelado, concluído ou concluído unilateralmente já saiu dos Suspensos;
              // cancelar ou concluir nesta ocorrência também encerra a suspensão.
              if (
                (empresaObjetoForm && encerraSuspensao(empresaObjetoForm)) ||
                form.cancelarCliente ||
                form.conclusaoUnilateralCapacitacao
              ) {
                return null;
              }
              const isSuspended = empresaObjetoForm
                ? clienteEstaSuspenso(empresaObjetoForm)
                : false;
              const canReactivate =
                role === "master" || role === "treinador" || role === "cs";
              if (!canReactivate) return null;

              if (isSuspended || form.retornarEsteira) {
                return (
                  <div className="hist-campo hist-campo-row">
                    <label
                      className="checkbox-label"
                      style={{
                        fontWeight: 600,
                        color: "var(--lt-texto-6366f1, #6366f1)",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={form.retornarEsteira ?? false}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            retornarEsteira: e.target.checked,
                          })
                        }
                      />
                      Retornar cliente à esteira principal 🔄 (remover
                      suspensão)
                    </label>
                  </div>
                );
              }

              return (
                <div className="hist-campo hist-campo-row">
                  <label
                    className="checkbox-label"
                    style={{
                      fontWeight: 600,
                      color: "var(--lt-texto-ef4444, #ef4444)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={form.suspenderCliente ?? false}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          suspenderCliente: e.target.checked,
                        })
                      }
                    />
                    Suspender cliente temporariamente ⏸️
                  </label>
                </div>
              );
            })()}

            {!reservaEditando &&
              form.tipo === "Informativa" &&
              (role === "master" || role === "treinador" || role === "cs") &&
              (() => {
                const empresaConclusao = empresasList.find(
                  (empresa) =>
                    normalizar(empresa.nomeEmpresa) ===
                    normalizar(form.empresa),
                );
                const ocorrenciaOriginal = editandoId
                  ? ocorrencias.find(
                      (ocorrencia) => ocorrencia.id === editandoId,
                    )
                  : null;
                const vinculadaAEstaOcorrencia =
                  !!ocorrenciaOriginal?.conclusaoUnilateralCapacitacao &&
                  empresaConclusao?.conclusaoUnilateralOcorrenciaId ===
                    ocorrenciaOriginal.id;
                const jaFinalizada =
                  !!empresaConclusao?.dataFinalizacao &&
                  !vinculadaAEstaOcorrencia;
                return (
                  <div className="hist-campo">
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={form.conclusaoUnilateralCapacitacao ?? false}
                        disabled={
                          salvando ||
                          !empresaConclusao?.id ||
                          jaFinalizada ||
                          !!form.cancelarCliente
                        }
                        onChange={(e) =>
                          setForm({
                            ...form,
                            conclusaoUnilateralCapacitacao: e.target.checked,
                          })
                        }
                      />
                      Concluir capacitação unilateralmente
                    </label>
                  </div>
                );
              })()}

            {!reservaEditando &&
              form.tipo === "Informativa" &&
              (role === "master" || role === "treinador" || role === "cs") &&
              (() => {
                const empresaCancelamento = empresasList.find(
                  (empresa) =>
                    normalizar(empresa.nomeEmpresa) ===
                    normalizar(form.empresa),
                );
                const ocorrenciaOriginal = editandoId
                  ? ocorrencias.find(
                      (ocorrencia) => ocorrencia.id === editandoId,
                    )
                  : null;
                const cancelado = !!empresaCancelamento?.isCancelled;
                // Cancelamento é definitivo: cliente já cancelado (por esta ou por outra
                // ocorrência) não tem opção de sair dos Cancelados.
                if (cancelado || ocorrenciaOriginal?.cancelarCliente) {
                  return (
                    <div className="hist-campo">
                      <label className="checkbox-label">
                        <input type="checkbox" checked disabled />
                        {ocorrenciaOriginal?.cancelarCliente
                          ? "Cliente cancelado por esta ocorrência ❌"
                          : "Cliente cancelado ❌"}
                      </label>
                      <small className="hist-campo-ajuda">
                        O cancelamento é definitivo e não pode ser desfeito.
                      </small>
                    </div>
                  );
                }
                return (
                  <div className="hist-campo">
                    <label
                      className="checkbox-label"
                      style={{
                        fontWeight: 600,
                        color: "var(--lt-texto-ef4444, #ef4444)",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={form.cancelarCliente ?? false}
                        disabled={
                          salvando ||
                          !empresaCancelamento?.id ||
                          !!form.conclusaoUnilateralCapacitacao
                        }
                        aria-describedby="hist-ajuda-cancelamento"
                        onChange={(e) =>
                          setForm({
                            ...form,
                            cancelarCliente: e.target.checked,
                          })
                        }
                      />
                      Cliente cancelado ❌
                    </label>
                  </div>
                );
              })()}

            <div className="hist-campo">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "4px",
                }}
              >
                <label style={{ marginBottom: 0 }}>Descrição *</label>
                {form.tipo === "Treinamento" &&
                  (!editandoId || reservaEditando) &&
                  form.descricao !== templateTreinamentoAtual && (
                    <button
                      type="button"
                      className="btn-link-template"
                      onClick={() => {
                        setUsarTemplate(true);
                        setForm((f) => ({
                          ...f,
                          descricao: templateTreinamentoAtual,
                        }));
                      }}
                    >
                      ✨ Usar template de treinamento
                    </button>
                  )}
              </div>
              <textarea
                value={form.descricao}
                onChange={(e) => {
                  if (!editandoId || reservaEditando || role === "master") {
                    const val = e.target.value;
                    set("descricao", val);
                    if (!val.trim()) {
                      setUsarTemplate(false);
                    }
                  }
                }}
                readOnly={
                  editandoId && !reservaEditando ? role !== "master" : false
                }
                placeholder="Descreva a ocorrência com detalhes..."
                rows={Math.max(6, form.descricao.split("\n").length + 2)}
                style={
                  editandoId && !reservaEditando && role !== "master"
                    ? { opacity: 0.5, cursor: "not-allowed", resize: "none" }
                    : {}
                }
              />
              {editandoId && !reservaEditando && role !== "master" && (
                <small style={{ color: "var(--text-muted)" }}>
                  Para adicionar uma nova descrição, use{" "}
                  <b>"Incluir nova atualização"</b> nos detalhes.
                </small>
              )}
            </div>

            <div className="hist-painel-actions">
              <button
                className="btn-ghost"
                onClick={() => cancelar()}
                disabled={salvando}
              >
                Cancelar
              </button>
              <button
                className="btn-primary"
                onClick={salvar}
                disabled={
                  salvando ||
                  (form.tipo === "Treinamento" && treinamentoIndisponivel)
                }
              >
                {salvando
                  ? "Salvando..."
                  : editandoId && !reservaEditando
                    ? "Atualizar"
                    : "Registrar"}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmarDescarteAberto && (
        <ConfirmarDescarteModal
          onContinuar={() => setConfirmarDescarteAberto(false)}
          onDescartar={() => cancelar({ skipConfirmacao: true })}
        />
      )}
      {followUpGateAberto && (
        <ConfirmarNovoFollowUpModal
          onConcluiuAgora={() => {
            setFollowUpGateAberto(false);
            set("tipo", "Follow up final");
          }}
          onPrecisaDeMaisUmFollowUp={() => setFollowUpGateAberto(false)}
        />
      )}
      {diasConfirmacaoEspera !== null && (
        <MotivoEsperaTreinamentoModal
          dias={diasConfirmacaoEspera}
          treinador={treinadorConfirmacaoEspera}
          onConfirmar={responderMotivoEspera}
          onCancelar={() => responderMotivoEspera(null)}
        />
      )}
      {modalScoreAberto && (
        <div className="score-modal-overlay">
          <div className="score-modal-card">
            <div className="score-modal-header">
              <h2>Calcular Score do Cliente</h2>
              <button
                className="score-modal-fechar"
                onClick={() => setModalScoreAberto(false)}
                aria-label="Fechar score"
              >
                <X size={18} />
              </button>
            </div>

            <div className="score-modal-body">
              {/* Pergunta 1 */}
              <div className="score-pergunta">
                <label>
                  Cliente entra pelo computador? *{" "}
                  <span className="score-hint">
                    (Sim = +1.0 e zera perda / Não: 1ª vez cancela o bônus, a
                    partir da 2ª = -1.0)
                  </span>
                </label>
                <div className="radio-group-score">
                  <label>
                    <input
                      type="radio"
                      name="entraComputador"
                      value="Sim"
                      checked={respostasScore.entraComputador === "Sim"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          entraComputador: "Sim",
                        }))
                      }
                    />
                    Sim
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="entraComputador"
                      value="Não"
                      checked={respostasScore.entraComputador === "Não"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          entraComputador: "Não",
                        }))
                      }
                    />
                    Não
                  </label>
                </div>
              </div>

              {/* Pergunta 2 */}
              <div className="score-pergunta">
                <label>
                  Cliente compartilha a tela? *{" "}
                  <span className="score-hint">
                    (Sim = +1.0 e zera perda / Não: 1ª vez cancela o bônus, a
                    partir da 2ª = -1.0)
                  </span>
                </label>
                <div className="radio-group-score">
                  <label>
                    <input
                      type="radio"
                      name="compartilhaTela"
                      value="Sim"
                      checked={respostasScore.compartilhaTela === "Sim"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          compartilhaTela: "Sim",
                        }))
                      }
                    />
                    Sim
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="compartilhaTela"
                      value="Não"
                      checked={respostasScore.compartilhaTela === "Não"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          compartilhaTela: "Não",
                        }))
                      }
                    />
                    Não
                  </label>
                </div>
              </div>

              {/* Pergunta 3 */}
              <div className="score-pergunta">
                <label>
                  Cliente faz perguntas? *{" "}
                  <span className="score-hint">(Sim = +2.0 / Não = 0)</span>
                </label>
                <div className="radio-group-score">
                  <label>
                    <input
                      type="radio"
                      name="fazPerguntas"
                      value="Sim"
                      checked={respostasScore.fazPerguntas === "Sim"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          fazPerguntas: "Sim",
                        }))
                      }
                    />
                    Sim
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="fazPerguntas"
                      value="Não"
                      checked={respostasScore.fazPerguntas === "Não"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          fazPerguntas: "Não",
                        }))
                      }
                    />
                    Não
                  </label>
                </div>
              </div>

              {/* Pergunta 4 */}
              <div className="score-pergunta">
                <label>
                  Cliente se recorda de temas anteriores? *{" "}
                  <span className="score-hint">
                    (Sim = +2.0 e zera perda / Não: 1ª vez cancela o bônus, a
                    partir da 2ª = -3.0)
                  </span>
                </label>
                {!!selectedEmpresaObj?.scoreContadoresPerda?.recordaTemas && (
                  <span className="score-hint" style={{ display: "block" }}>
                    Perda salva: -
                    {selectedEmpresaObj.scoreContadoresPerda.recordaTemas.toFixed(
                      1,
                    )}
                  </span>
                )}
                <div className="radio-group-score">
                  <label>
                    <input
                      type="radio"
                      name="recordaTemas"
                      value="Sim"
                      checked={respostasScore.recordaTemas === "Sim"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          recordaTemas: "Sim",
                        }))
                      }
                    />
                    Sim
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="recordaTemas"
                      value="Não"
                      checked={respostasScore.recordaTemas === "Não"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          recordaTemas: "Não",
                        }))
                      }
                    />
                    Não
                  </label>
                </div>
                {respostasScore.recordaTemas === "Não" && (
                  <div className="hist-duvidas-temas">
                    <label>Dúvidas do cliente sobre temas anteriores:</label>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <input
                        type="text"
                        value={novaDuvidaTemaHistorico}
                        onChange={(e) =>
                          setNovaDuvidaTemaHistorico(e.target.value)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            adicionarDuvidaTemaHistorico();
                          }
                        }}
                        placeholder="Descreva a dúvida do cliente"
                        style={{ flex: 1 }}
                      />
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={adicionarDuvidaTemaHistorico}
                      >
                        Adicionar
                      </button>
                    </div>
                    {duvidasTemasHistorico.length > 0 && (
                      <ul className="hist-duvidas-temas-lista">
                        {duvidasTemasHistorico.map((duvida, index) => (
                          <li key={index}>
                            {duvida}
                            <button
                              type="button"
                              className="hist-duvida-tema-remover"
                              onClick={() => removerDuvidaTemaHistorico(index)}
                              title="Remover"
                            >
                              ×
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {/* Pergunta 5 */}
              <div className="score-pergunta">
                <label>
                  Cliente faltou 2 dias seguidos? *{" "}
                  <span className="score-hint">(Sim = -1.0 / Não = +1.0)</span>
                </label>
                <div className="radio-group-score">
                  <label>
                    <input
                      type="radio"
                      name="faltouDoisDias"
                      value="Sim"
                      checked={respostasScore.faltouDoisDias === "Sim"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          faltouDoisDias: "Sim",
                        }))
                      }
                    />
                    Sim
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="faltouDoisDias"
                      value="Não"
                      checked={respostasScore.faltouDoisDias === "Não"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          faltouDoisDias: "Não",
                        }))
                      }
                    />
                    Não
                  </label>
                </div>
              </div>

              {/* Pergunta 6 */}
              <div className="score-pergunta">
                <label>
                  Cliente possui estrutura necessária? *{" "}
                  <span className="score-hint">(Sim = +1.0 / Não = 0)</span>
                </label>
                <div className="radio-group-score">
                  <label>
                    <input
                      type="radio"
                      name="estruturaNecessaria"
                      value="Sim"
                      checked={respostasScore.estruturaNecessaria === "Sim"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          estruturaNecessaria: "Sim",
                        }))
                      }
                    />
                    Sim
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="estruturaNecessaria"
                      value="Não"
                      checked={respostasScore.estruturaNecessaria === "Não"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          estruturaNecessaria: "Não",
                        }))
                      }
                    />
                    Não
                  </label>
                </div>
              </div>

              {/* Pergunta 7 */}
              <div className="score-pergunta">
                <label>
                  Cliente reclama do sistema? *{" "}
                  <span className="score-hint">(Sim = -3.0 / Não = +2.0)</span>
                </label>
                <div className="radio-group-score">
                  <label>
                    <input
                      type="radio"
                      name="clienteReclamante"
                      value="Sim"
                      checked={respostasScore.clienteReclamante === "Sim"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          clienteReclamante: "Sim",
                        }))
                      }
                    />
                    Sim
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="clienteReclamante"
                      value="Não"
                      checked={respostasScore.clienteReclamante === "Não"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          clienteReclamante: "Não",
                        }))
                      }
                    />
                    Não
                  </label>
                </div>
              </div>

              {/* Pergunta 8 */}
              <div className="score-pergunta">
                <label>
                  Cliente sumiu? *{" "}
                  <span className="score-hint">(Sim = -5.0 / Não = 0)</span>
                </label>
                <div className="radio-group-score">
                  <label>
                    <input
                      type="radio"
                      name="clienteSumido"
                      value="Sim"
                      checked={respostasScore.clienteSumido === "Sim"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          clienteSumido: "Sim",
                        }))
                      }
                    />
                    Sim
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="clienteSumido"
                      value="Não"
                      checked={respostasScore.clienteSumido === "Não"}
                      onChange={() =>
                        setRespostasScore((prev) => ({
                          ...prev,
                          clienteSumido: "Não",
                        }))
                      }
                    />
                    Não
                  </label>
                </div>
              </div>

            {/* Reduções e pontos somados rolam junto com as perguntas: fora da área
                rolável, eles espremiam a lista de perguntas no limite de altura do modal. */}
            {selectedEmpresaObj &&
              obterAjustesAtivos(selectedEmpresaObj).length > 0 && (
                <div className="score-deducoes-ativas">
                  <span className="score-deducoes-titulo">
                    Reduções ativas no score deste cliente:
                  </span>
                  <ul>
                    {obterAjustesAtivos(selectedEmpresaObj).map((a, idx) => {
                      const ocorrenciasDaEmpresa = ocorrencias.filter(
                        (o) =>
                          o.empresa.trim().toLowerCase() ===
                          selectedEmpresaObj.nomeEmpresa.trim().toLowerCase(),
                      );
                      const ocorrenciaRef = encontrarOcorrenciaDoAjuste(
                        a,
                        ocorrenciasDaEmpresa,
                      );
                      return (
                        <li key={idx}>
                          -{a.valor} ponto{a.valor !== 1 ? "s" : ""}
                          {ocorrenciaRef?.idSeqFormatted && (
                            <>
                              {" "}
                              (
                              <button
                                type="button"
                                className="score-deducao-ocorrencia-link"
                                onClick={() => {
                                  setModalScoreAberto(false);
                                  setSelecionada(ocorrenciaRef);
                                }}
                                title="Ver ocorrência"
                              >
                                {ocorrenciaRef.idSeqFormatted}
                              </button>
                              )
                            </>
                          )}{" "}
                          — {a.motivo}
                          {role === "master" && (
                            <button
                              type="button"
                              className="score-deducao-remover"
                              onClick={() =>
                                removerReducaoAtiva(selectedEmpresaObj, a)
                              }
                              title="Remover apenas esta redução (mantém a ocorrência)"
                            >
                              ×
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

            <ResumoAjustePercepcao
              ajuste={ajustePercepcaoHistorico}
              onChange={
                atuaComoTreinador(role) ? setAjustePercepcaoHistorico : undefined
              }
              salvo={
                calculoScoreResult?.ajustePercepcao ??
                selectedEmpresaObj?.scoreAjustePercepcao
              }
            />
            </div>

            <div className="score-modal-footer">
              <div className="score-calculo-previo">
                {(() => {
                  const resBase = calcularPontuacaoScore(
                    respostasScore,
                    selectedEmpresaObj?.scoreContadoresPerda,
                  );
                  const res = aplicarAjustePercepcao(
                    resBase,
                    ajustePercepcaoHistorico,
                  );
                  const ajustesAtivos = selectedEmpresaObj
                    ? obterAjustesAtivos(selectedEmpresaObj)
                    : [];
                  const deducaoAtiva = ajustesAtivos.reduce(
                    (soma, a) => soma + a.valor,
                    0,
                  );
                  const totalComDeducao = res.score - deducaoAtiva;
                  return (
                    <span>
                      Total Parcial:{" "}
                      <strong>{totalComDeducao.toFixed(1)}</strong> ({res.tipo})
                      {ajustePercepcaoHistorico.valor !== 0 && (
                        <span className="score-ajuste-percepcao-inline">
                          {" "}
                          (questionário {resBase.score.toFixed(1)}{" "}
                          {ajustePercepcaoHistorico.valor > 0 ? "+" : "−"}{" "}
                          {Math.abs(ajustePercepcaoHistorico.valor).toFixed(1)}{" "}
                          por percepção)
                        </span>
                      )}
                      {deducaoAtiva > 0 && (
                        <span className="score-deducao-inline">
                          {" "}
                          ({res.score.toFixed(1)} - {deducaoAtiva.toFixed(1)}{" "}
                          por {descreverMotivosReducaoAtiva(ajustesAtivos)})
                        </span>
                      )}
                    </span>
                  );
                })()}
              </div>
              <div style={{ display: "flex", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => {
                    setCalculoScoreResult({
                      score: null,
                      tipo: "",
                      isNeutro: true,
                    });
                    setModalScoreAberto(false);
                    toast.success("Score do cliente definido como Neutro!");
                  }}
                  className="btn-score-neutro"
                >
                  Neutro
                </button>
                {atuaComoTreinador(role) && (
                  <AjustePercepcaoScore
                    ajuste={ajustePercepcaoHistorico}
                    onChange={setAjustePercepcaoHistorico}
                  />
                )}
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    const possuiPerguntasNaoRespondidas =
                      respostasScore.entraComputador === "" ||
                      respostasScore.compartilhaTela === "" ||
                      respostasScore.fazPerguntas === "" ||
                      respostasScore.recordaTemas === "" ||
                      respostasScore.faltouDoisDias === "" ||
                      respostasScore.estruturaNecessaria === "" ||
                      respostasScore.clienteReclamante === "" ||
                      respostasScore.clienteSumido === "";

                    if (possuiPerguntasNaoRespondidas) {
                      toast.error(
                        "Por favor, responda a todas as perguntas para confirmar o cálculo do score.",
                      );
                      return;
                    }

                    if (!ajustePercepcaoValido(ajustePercepcaoHistorico)) {
                      toast.error("Informe a justificativa do ajuste de pontos.");
                      return;
                    }

                    const res = aplicarAjustePercepcao(
                      calcularPontuacaoScore(
                        respostasScore,
                        selectedEmpresaObj?.scoreContadoresPerda,
                      ),
                      ajustePercepcaoHistorico,
                    );
                    setCalculoScoreResult({
                      ...res,
                      ajustePercepcao: registrarAjustePercepcao(
                        ajustePercepcaoHistorico,
                        selectedEmpresaObj?.scoreAjustePercepcao,
                        userName || undefined,
                      ),
                    });
                    setModalScoreAberto(false);
                    toast.success(
                      `Score calculado: ${res.score.toFixed(1)} (${res.tipo})`,
                    );
                  }}
                >
                  Confirmar Cálculo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {modalDuvidasClienteAberto && (
        <div className="score-modal-overlay">
          <div className="score-modal-card hist-duvidas-cliente-card">
            <div className="score-modal-header">
              <h2>Dúvidas de {empresaFiltro}</h2>
              <button
                className="score-modal-fechar"
                onClick={() => setModalDuvidasClienteAberto(false)}
                aria-label="Fechar dúvidas do cliente"
              >
                <X size={18} />
              </button>
            </div>

            <div className="score-modal-body">
              {rankingDuvidasCliente.length === 0 ? (
                <p className="score-hint">
                  Nenhuma dúvida registrada para este cliente.
                </p>
              ) : (
                <ul className="hist-duvidas-cliente-lista">
                  {rankingDuvidasCliente.map(
                    ({ tema, contagem, origemManual }) => {
                      const indexManual = origemManual
                        ? duvidasClienteModal.findIndex(
                            (d) => d.trim() === tema,
                          )
                        : -1;
                      return (
                        <li key={tema} className="hist-duvidas-cliente-item">
                          <span className="hist-duvidas-cliente-texto">
                            {tema}
                          </span>
                          <span className="hist-duvidas-cliente-contagem">
                            {contagem}
                          </span>
                          {indexManual !== -1 && (
                            <button
                              type="button"
                              className="hist-duvidas-cliente-remover"
                              onClick={() => removerDuvidaCliente(indexManual)}
                              disabled={removendoDuvidaCliente === indexManual}
                              title="Excluir dúvida manual registrada para este tema"
                              aria-label="Excluir dúvida manual"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </li>
                      );
                    },
                  )}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Popup de Confirmação de Envio do WhatsApp */}
      {whatsappConfirmModalOpen && pendingWhatsAppMessage && (
        <div
          className="score-modal-overlay animate-fade-in"
          style={{ zIndex: 2000 }}
        >
          <div
            className="score-modal-content modal-progresso-whatsapp"
            style={{ maxWidth: "550px", width: "90%" }}
          >
            <div
              className="score-modal-header"
              style={{ marginBottom: "12px" }}
            >
              <h3
                style={{
                  margin: 0,
                  fontSize: "1.25rem",
                  color: "var(--text-color, var(--lt-texto-ffffff, #ffffff))",
                  fontWeight: "700",
                }}
              >
                💬 Enviar progresso pelo WhatsApp?
              </h3>
            </div>
            <div
              className="score-modal-body"
              style={{
                color: "var(--text-color, var(--lt-texto-ffffff, #ffffff))",
              }}
            >
              <p
                style={{
                  fontSize: "0.9rem",
                  marginBottom: "16px",
                  color: "var(--text-muted, var(--lt-texto-94a3b8, #94a3b8))",
                  lineHeight: "1.4",
                }}
              >
                Deseja enviar uma notificação para o cliente com o status
                atualizado do progresso de onboarding dele?
              </p>

              <fieldset
                className="whatsapp-destinatarios"
                disabled={sendingWhatsApp}
              >
                <legend>Para quais números deseja enviar?</legend>
                <label className="whatsapp-destinatario-opcao">
                  <input
                    type="checkbox"
                    checked={
                      destinatariosWhatsAppSelecionados.length ===
                      pendingWhatsAppMessage.destinatarios.length
                    }
                    onChange={(e) => {
                      const selecionarTodos = e.target.checked;
                      setPendingWhatsAppMessage(
                        (atual) =>
                          atual && {
                            ...atual,
                            telefonesSelecionados: selecionarTodos
                              ? atual.destinatarios.map((d) => d.telefone)
                              : [],
                          },
                      );
                    }}
                  />
                  <strong>Selecionar todos</strong>
                </label>
                <div className="whatsapp-destinatarios-lista">
                  {pendingWhatsAppMessage.destinatarios.map((d) => (
                    <label
                      key={d.telefone}
                      className="whatsapp-destinatario-opcao"
                    >
                      <input
                        type="checkbox"
                        checked={pendingWhatsAppMessage.telefonesSelecionados.includes(
                          d.telefone,
                        )}
                        onChange={(e) => {
                          const selecionado = e.target.checked;
                          setPendingWhatsAppMessage(
                            (atual) =>
                              atual && {
                                ...atual,
                                telefonesSelecionados: selecionado
                                  ? [
                                      ...new Set([
                                        ...atual.telefonesSelecionados,
                                        d.telefone,
                                      ]),
                                    ]
                                  : atual.telefonesSelecionados.filter(
                                      (telefone) => telefone !== d.telefone,
                                    ),
                              },
                          );
                        }}
                      />
                      <span>
                        <strong>{d.nome}</strong>
                        <span className="whatsapp-destinatario-numero">
                          {formatarTelefoneExibicao(d.telefone) || d.telefone}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                <p aria-live="polite" className="whatsapp-destinatarios-resumo">
                  {destinatariosWhatsAppSelecionados.length === 0
                    ? "Selecione pelo menos um número para enviar."
                    : `${destinatariosWhatsAppSelecionados.length} de ${pendingWhatsAppMessage.destinatarios.length} número(s) selecionado(s). Apenas os selecionados receberão a mensagem.`}
                </p>
              </fieldset>

              <div style={{ marginBottom: "16px" }}>
                <label
                  style={{
                    display: "block",
                    fontSize: "0.8rem",
                    fontWeight: "600",
                    marginBottom: "6px",
                    color: "var(--text-color, var(--lt-texto-ffffff, #ffffff))",
                  }}
                >
                  Texto da Mensagem (Você pode personalizar antes de enviar)
                </label>
                <textarea
                  rows={5}
                  value={editedWhatsAppText}
                  disabled={sendingWhatsApp}
                  onChange={(e) => setEditedWhatsAppText(e.target.value)}
                  className="whatsapp-textarea"
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    background:
                      "var(--lt-fundo-ffffff08, rgba(255, 255, 255, 0.03))",
                    border:
                      "1px solid var(--border-color, var(--lt-borda-ffffff14, rgba(255,255,255,0.08)))",
                    borderRadius: "8px",
                    color: "var(--text-color, var(--lt-texto-ffffff, #ffffff))",
                    padding: "10px 14px",
                  }}
                />
                <p
                  style={{
                    margin: "6px 0 0",
                    fontSize: "0.75rem",
                    color: "var(--text-muted, var(--lt-texto-94a3b8, #94a3b8))",
                    lineHeight: "1.4",
                  }}
                >
                  Use{" "}
                  <code
                    style={{
                      background:
                        "var(--lt-fundo-ffffff12, rgba(255,255,255,0.07))",
                      padding: "1px 5px",
                      borderRadius: "4px",
                    }}
                  >
                    {PLACEHOLDER_NOME}
                  </code>{" "}
                  onde o nome do contato deve aparecer — cada destinatário
                  recebe uma mensagem com o próprio nome.
                </p>
              </div>

              {destinatariosWhatsAppSelecionados.length > 0 &&
                editedWhatsAppText.toLowerCase().includes(PLACEHOLDER_NOME) && (
                  <details className="whatsapp-previa">
                    <summary>
                      Ver prévia — {destinatariosWhatsAppSelecionados.length}{" "}
                      mensagem(ns)
                    </summary>
                    <div className="whatsapp-previa-lista">
                      {destinatariosWhatsAppSelecionados.map((d, idx) => (
                        <div
                          key={`${d.telefone}-${idx}`}
                          style={{
                            background:
                              "var(--lt-fundo-ffffff08, rgba(255, 255, 255, 0.03))",
                            border:
                              "1px solid var(--border-color, var(--lt-borda-ffffff14, rgba(255,255,255,0.08)))",
                            borderRadius: "8px",
                            padding: "8px 12px",
                          }}
                        >
                          <div
                            style={{
                              fontSize: "0.7rem",
                              fontWeight: 600,
                              color:
                                "var(--text-muted, var(--lt-texto-94a3b8, #94a3b8))",
                              textTransform: "uppercase",
                              letterSpacing: "0.05em",
                              marginBottom: "4px",
                            }}
                          >
                            {d.nome} ·{" "}
                            {formatarTelefoneExibicao(d.telefone) || d.telefone}
                          </div>
                          <div
                            style={{
                              fontSize: "0.8rem",
                              color:
                                "var(--text-color, var(--lt-texto-ffffff, #ffffff))",
                              whiteSpace: "pre-wrap",
                              lineHeight: "1.4",
                            }}
                          >
                            {aplicarNomeDestinatario(
                              editedWhatsAppText,
                              d.nome,
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                )}

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  marginTop: "10px",
                }}
              >
                <label
                  className="checkbox-label"
                  style={{
                    fontSize: "0.85rem",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={sendConveyorImage}
                    disabled={sendingWhatsApp}
                    onChange={(e) => setSendConveyorImage(e.target.checked)}
                    className="whatsapp-checkbox"
                  />
                  <span className="checkbox-custom"></span>
                  <span className="checkbox-text">
                    Incluir imagem da esteira de evolução do cliente
                  </span>
                </label>
              </div>
            </div>

            <div
              className="score-modal-footer"
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "10px",
                marginTop: "16px",
              }}
            >
              <button
                type="button"
                className="btn-secondary"
                disabled={sendingWhatsApp}
                onClick={async () => {
                  try {
                    await salvarOcorrencia({
                      id: pendingWhatsAppMessage.ocorrenciaId,
                      whatsappStatus: "nao_enviado",
                    } as Ocorrencia);
                  } catch (error) {
                    console.error(
                      "Erro ao registrar recusa de envio do WhatsApp:",
                      error,
                    );
                  }
                  setWhatsappConfirmModalOpen(false);
                  setPendingWhatsAppMessage(null);
                  await carregar();
                  setSalvando(false);
                  cancelar({ skipConfirmacao: true });
                  toast.success(
                    editandoId && !reservaEditando
                      ? "Ocorrência atualizada!"
                      : "Ocorrência registrada!",
                  );
                }}
              >
                Não enviar
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={
                  sendingWhatsApp ||
                  destinatariosWhatsAppSelecionados.length === 0
                }
                style={{ display: "flex", alignItems: "center", gap: "6px" }}
                onClick={async () => {
                  if (
                    sendingWhatsApp ||
                    destinatariosWhatsAppSelecionados.length === 0
                  )
                    return;
                  setSendingWhatsApp(true);
                  try {
                    let imageBase64: string | undefined = undefined;
                    if (sendConveyorImage) {
                      toast.info(
                        "Renderizando imagem da esteira em background...",
                      );
                      imageBase64 = await generateEsteiraImage(
                        pendingWhatsAppMessage.empresaObjeto,
                      );
                    }

                    toast.info("Disparando mensagem para o WhatsApp...");
                    const resultados = await Promise.allSettled(
                      destinatariosWhatsAppSelecionados.map((d) =>
                        enviarMensagemWhatsApp({
                          to: d.telefone,
                          message: aplicarNomeDestinatario(
                            editedWhatsAppText,
                            d.nome,
                          ),
                          imageBase64,
                          filename: `esteira_${pendingWhatsAppMessage.empresaNome}.png`,
                        }),
                      ),
                    );

                    const whatsappDestinatarios =
                      destinatariosWhatsAppSelecionados.map((d, idx) => {
                        const r = resultados[idx];
                        return r.status === "fulfilled"
                          ? {
                              nome: d.nome,
                              telefone: d.telefone,
                              status: "enviado" as const,
                            }
                          : {
                              nome: d.nome,
                              telefone: d.telefone,
                              status: "falhou" as const,
                              erro: String(
                                r.reason?.message ||
                                  r.reason ||
                                  "Erro desconhecido",
                              ),
                            };
                      });

                    const falhas = resultados.filter(
                      (r) => r.status === "rejected",
                    ).length;
                    const whatsappStatus: Ocorrencia["whatsappStatus"] =
                      falhas === 0
                        ? "enviado"
                        : falhas < resultados.length
                          ? "parcial"
                          : "falhou";

                    try {
                      await salvarOcorrencia({
                        id: pendingWhatsAppMessage.ocorrenciaId,
                        whatsappStatus,
                        whatsappEnviadoEm: Date.now(),
                        whatsappDestinatarios,
                      } as Ocorrencia);
                    } catch (error) {
                      console.error(
                        "Erro ao registrar status de envio do WhatsApp:",
                        error,
                      );
                    }

                    if (falhas === 0) {
                      toast.success(
                        "Mensagem do WhatsApp enviada com sucesso!",
                      );
                    } else if (falhas < resultados.length) {
                      toast.warning(
                        `Mensagem enviada, mas falhou para ${falhas} de ${resultados.length} destinatário(s).`,
                      );
                    } else {
                      throw new Error(
                        "Falha ao enviar a mensagem para todos os destinatários.",
                      );
                    }
                  } catch (err: any) {
                    console.error(
                      "Erro ao enviar mensagem pelo WhatsApp:",
                      err,
                    );
                    toast.error(
                      `Erro ao enviar WhatsApp: ${err.message || err}`,
                    );
                  } finally {
                    setSendingWhatsApp(false);
                    setWhatsappConfirmModalOpen(false);
                    setPendingWhatsAppMessage(null);
                    await carregar();
                    setSalvando(false);
                    cancelar({ skipConfirmacao: true });
                    toast.success(
                      editandoId && !reservaEditando
                        ? "Ocorrência atualizada!"
                        : "Ocorrência registrada!",
                    );
                  }
                }}
              >
                {sendingWhatsApp
                  ? "Enviando..."
                  : `Enviar para ${destinatariosWhatsAppSelecionados.length} número(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      <GestaoNotificacaoModal
        open={gestaoConfirmModalOpen}
        titulo={
          gestaoOcorrenciaEvento === "suspenso"
            ? "⏸️ Notificar Supervisor, CS e Comercial sobre a suspensão?"
            : gestaoOcorrenciaEvento === "cancelado"
              ? "🚫 Notificar Supervisor, CS e Comercial sobre o cancelamento?"
              : gestaoOcorrenciaEvento === "conclusao"
                ? "🎉 Notificar Supervisor, CS e Comercial sobre a conclusão da esteira?"
                : gestaoOcorrenciaEvento === "retorno"
                  ? "🔄 Notificar Supervisor, CS e Comercial sobre o retorno à esteira?"
                  : gestaoOcorrenciaEvento === "alerta_retirado"
                    ? "✅ Notificar Supervisor, CS e Comercial sobre a retirada do alerta?"
                    : "⚠️ Notificar Supervisor, CS e Comercial sobre o alerta?"
        }
        destinatarios={gestaoDestinatarios}
        avisos={gestaoAvisos}
        mensagem={gestaoMensagem}
        onChangeMensagem={setGestaoMensagem}
        onResultado={async ({ status, enviadoEm, destinatarios }) => {
          if (!gestaoOcorrenciaId) return;
          try {
            if (
              gestaoOcorrenciaEvento === "conclusao" &&
              gestaoConclusaoEmpresaId
            ) {
              await salvarEmpresas({
                id: gestaoConclusaoEmpresaId,
                ...camposResultadoConclusao({
                  status,
                  enviadoEm,
                  destinatarios,
                }),
              });
            }
            // Mesmos campos que o cancelamento pelo cadastro gravava: o indicador
            // "Clientes cancelados" usa a data desse envio.
            if (
              gestaoOcorrenciaEvento === "cancelado" &&
              gestaoConclusaoEmpresaId
            ) {
              await salvarEmpresas({
                id: gestaoConclusaoEmpresaId,
                whatsappStatusCancelamento: status,
                whatsappEnviadoEmCancelamento: enviadoEm,
                whatsappDestinatariosCancelamento: destinatarios,
              });
            }
            await salvarOcorrencia({
              id: gestaoOcorrenciaId,
              whatsappStatus: status,
              whatsappEnviadoEm: enviadoEm,
              whatsappDestinatarios: destinatarios,
            } as Ocorrencia);
            await carregar();
          } catch (error) {
            console.error(
              "Erro ao registrar status de envio do alerta:",
              error,
            );
            throw error;
          }
        }}
        onClose={() => {
          setGestaoConfirmModalOpen(false);
          setGestaoDestinatarios([]);
          setGestaoMensagem("");
          setGestaoOcorrenciaId(undefined);
          setGestaoConclusaoEmpresaId(undefined);
        }}
      />

      <GestaoNotificacaoModal
        open={chamadoConfirmModalOpen}
        titulo="🎫 Notificar CS sobre o chamado aberto?"
        destinatarios={chamadoDestinatarios}
        avisos={chamadoAvisos}
        mensagem={chamadoMensagem}
        onChangeMensagem={setChamadoMensagem}
        onResultado={async ({ status, enviadoEm, destinatarios }) => {
          if (!chamadoOcorrenciaId) return;
          try {
            await salvarOcorrencia({
              id: chamadoOcorrenciaId,
              chamadoWhatsappStatus: status,
              chamadoWhatsappEnviadoEm: enviadoEm,
              chamadoWhatsappDestinatarios: destinatarios,
            } as Ocorrencia);
            await carregar();
          } catch (error) {
            console.error(
              "Erro ao registrar status de envio da notificação de chamado:",
              error,
            );
            throw error;
          }
        }}
        onClose={() => {
          setChamadoConfirmModalOpen(false);
          setChamadoDestinatarios([]);
          setChamadoMensagem("");
          setChamadoOcorrenciaId(undefined);
        }}
      />
    </div>
  );
}
