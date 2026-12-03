import { useCallback, useEffect, useId, useRef, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { listarUsuarios } from "../../services/auth";
import {
  resumirAtendimentoChat,
  type ConversaChat,
  type MensagemChat,
  type OpcoesTabulacaoResumo,
  type ResumoAtendimentoChat,
} from "../../services/conversasWhatsApp";
import {
  aplicarDescontoSuporte,
  aplicarReducoesScoreNovaOcorrencia,
  qualificaParaDescontoSuporte,
} from "../../services/efeitosNovaOcorrencia";
import { listarEmpresas } from "../../services/empresas";
import { listarOcorrencias, salvarOcorrencia } from "../../services/ocorrencias";
import { listarTemas, temaDisponivelParaPerfil } from "../../services/temasOcorrencia";
import type { Empresa, Ocorrencia } from "../../types";
import { formatarNome } from "../../utils/formatarNome";
import { normalizarBusca, tituloConversa } from "./formatacaoChat";

interface Props {
  conversa: ConversaChat;
  /** Mensagens escolhidas, na ordem da conversa. */
  mensagens: MensagemChat[];
  onFechar: () => void;
  onSalvo: () => void;
}

/**
 * Tipos que pedem campos que esta janela não tem (cálculo de score, CSAT, follow up...):
 * esses continuam sendo registrados pelo Histórico.
 */
const TIPOS_FORA_DO_RESUMO = new Set(["Treinamento", "Gol", "Follow up final", "Mudança de score", "Checkpoint"]);
/** Tipos com lista de assuntos e se escolher um assunto é obrigatório (mesma regra do Histórico). */
const LISTAS_DE_ASSUNTOS: { tipo: string; categoria: "duvida" | "solicitacao"; obrigatorio: boolean }[] = [
  { tipo: "Dúvida", categoria: "duvida", obrigatorio: true },
  { tipo: "Solicitação", categoria: "solicitacao", obrigatorio: false },
];

/** O WhatsApp das Conversas é o do Treinamento: as ocorrências do resumo são sempre desse departamento. */
const DEPARTAMENTO_RESUMO = "Treinamento";
export const MENSAGEM_SEM_VINCULO =
  "Esta conversa não está vinculada a um cliente. Vincule o número a um cliente para registrar o atendimento.";

const FUSO = "America/Sao_Paulo";
const formatoDataHora = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** Data ("aaaa-mm-dd") e hora ("hh:mm") de Brasília, para os campos do formulário. */
function dataHoraBrasilia(ms: number): { data: string; hora: string } {
  const p = Object.fromEntries(formatoDataHora.formatToParts(ms).map((parte) => [parte.type, parte.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

/** Instante da data e hora digitadas, lidas no horário de Brasília (sem horário de verão desde 2019). */
function instanteBrasilia(data: string, hora: string): number {
  return Date.parse(`${data}T${hora || "00:00"}:00-03:00`);
}

const normalizarNome = (texto: string) => texto.trim().toLowerCase().replace(/&amp;/g, "&").replace(/\s+/g, " ");

type Etapa =
  | { fase: "gerando" }
  | { fase: "erro"; mensagem: string }
  | { fase: "pronto"; resultado: ResumoAtendimentoChat };

/**
 * Resume com a IA as mensagens escolhidas e abre a tabulação da ocorrência: tipo e assuntos
 * vêm sugeridos, quem atendeu confere e salva no Histórico do cliente.
 */
export function ResumoAtendimentoModal({ conversa, mensagens, onFechar, onSalvo }: Props) {
  const { role, userName, user } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const ids = {
    tipo: useId(), departamento: useId(), data: useId(), hora: useId(),
    descricao: useId(), busca: useId(), erro: useId(),
  };

  const [etapa, setEtapa] = useState<Etapa>({ fase: "gerando" });
  const [opcoes, setOpcoes] = useState<OpcoesTabulacaoResumo | null>(null);
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  /** Refaz a carga das listas (depois de um erro) e, separado, o pedido de resumo. */
  const [tentativaListas, setTentativaListas] = useState(0);
  const [tentativaResumo, setTentativaResumo] = useState(0);

  const [tipo, setTipo] = useState("");
  const [assuntos, setAssuntos] = useState<string[]>([]);
  const [buscaAssunto, setBuscaAssunto] = useState("");
  const [data, setData] = useState("");
  const [hora, setHora] = useState("");
  const [descricao, setDescricao] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  /** O cliente é o vinculado ao número (o primeiro, se houver mais de um). */
  const vinculo = conversa.vinculos[0] ?? null;
  const audiosParaTranscrever = mensagens.filter((m) => m.tipo === "audio" && !m.transcricao).length;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focoAnterior = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    return () => {
      focoAnterior?.focus?.();
    };
  }, []);

  // Listas da tabulação, com os mesmos filtros por perfil do Histórico.
  useEffect(() => {
    let ativo = true;
    Promise.all([listarTemas("tipo"), ...LISTAS_DE_ASSUNTOS.map((l) => listarTemas(l.categoria))])
      .then(([temasTipo, ...listas]) => {
        if (!ativo) return;
        const tipos = temasTipo
          .filter((t) => temaDisponivelParaPerfil(t, role) && !TIPOS_FORA_DO_RESUMO.has(t.nome))
          .map((t) => t.nome);
        const porTipo: Record<string, string[]> = {};
        LISTAS_DE_ASSUNTOS.forEach((lista, i) => {
          if (!tipos.includes(lista.tipo)) return;
          const nomes = listas[i].filter((t) => temaDisponivelParaPerfil(t, role)).map((t) => t.nome);
          if (nomes.length > 0) porTipo[lista.tipo] = nomes;
        });
        setOpcoes({ tipos, assuntos: porTipo });
      })
      .catch(() => {
        if (ativo) setEtapa({ fase: "erro", mensagem: "Não foi possível carregar os tipos de ocorrência. Tente de novo." });
      });
    listarEmpresas()
      .then((lista) => {
        if (ativo) setEmpresas(lista);
      })
      .catch(() => {
        if (ativo) setEmpresas([]);
      });
    return () => {
      ativo = false;
    };
  }, [role, tentativaListas]);

  const aplicarResultado = useCallback((resultado: ResumoAtendimentoChat) => {
    setDescricao(resultado.resumo);
    setTipo(resultado.tipo ?? "");
    setAssuntos(resultado.assuntos);
    setBuscaAssunto("");
    const quando = dataHoraBrasilia(resultado.fimEm || Date.now());
    setData(quando.data);
    setHora(quando.hora);
  }, []);

  // Resumo pela IA (as listas vão junto para ela sugerir o tipo e os assuntos).
  // `tentativaResumo` refaz o pedido ("Gerar de novo").
  useEffect(() => {
    if (!opcoes) return;
    let ativo = true;
    resumirAtendimentoChat(conversa.id, mensagens.map((m) => m.id), opcoes)
      .then((resultado) => {
        if (!ativo) return;
        aplicarResultado(resultado);
        setEtapa({ fase: "pronto", resultado });
      })
      .catch((e) => {
        if (ativo) setEtapa({ fase: "erro", mensagem: e instanceof Error ? e.message : "Não foi possível resumir o atendimento." });
      });
    return () => {
      ativo = false;
    };
  }, [opcoes, tentativaResumo, conversa.id, mensagens, aplicarResultado]);

  function gerarDeNovo() {
    setErro("");
    setEtapa({ fase: "gerando" });
    // Sem as listas (falhou ao carregar), recarrega-as; o resumo sai quando chegarem.
    if (opcoes) setTentativaResumo((t) => t + 1);
    else setTentativaListas((t) => t + 1);
  }

  const listaAssuntos = (tipo && opcoes?.assuntos[tipo]) || [];
  const regraAssuntos = LISTAS_DE_ASSUNTOS.find((l) => l.tipo === tipo);
  const termoAssunto = normalizarBusca(buscaAssunto);
  const assuntosFiltrados = termoAssunto
    ? listaAssuntos.filter((a) => normalizarBusca(a).includes(termoAssunto))
    : listaAssuntos;

  const empresaEscolhida = vinculo ? empresas?.find((e) => e.id === vinculo.empresaId) ?? null : null;

  function trocarTipo(novo: string) {
    setTipo(novo);
    // Os assuntos são da lista do tipo: trocar de tipo zera a escolha.
    if (novo !== tipo) setAssuntos([]);
    setBuscaAssunto("");
    setErro("");
  }

  function alternarAssunto(assunto: string) {
    setAssuntos((atual) => (atual.includes(assunto) ? atual.filter((a) => a !== assunto) : [...atual, assunto]));
    setErro("");
  }

  function validar(): string {
    if (!vinculo) return MENSAGEM_SEM_VINCULO;
    if (!empresas) return "Aguarde carregar o cadastro de clientes.";
    if (!empresaEscolhida) return "Cliente não encontrado no cadastro. Atualize a página e tente de novo.";
    if (!tipo) return "Escolha o tipo da ocorrência.";
    if (regraAssuntos?.obrigatorio && listaAssuntos.length > 0 && assuntos.length === 0) {
      return `Selecione ao menos um assunto da ${tipo.toLowerCase()}.`;
    }
    if (!data || !hora || !Number.isFinite(instanteBrasilia(data, hora))) return "Informe a data e a hora do atendimento.";
    if (instanteBrasilia(data, hora) > Date.now() + 5 * 60 * 1000) return "A data do atendimento não pode estar no futuro.";
    if (!descricao.trim()) return "A descrição não pode ficar vazia.";
    return "";
  }

  async function salvar() {
    if (salvando || etapa.fase !== "pronto") return;
    const problema = validar();
    if (problema) {
      setErro(problema);
      return;
    }
    const empresa = empresaEscolhida!;
    const responsavel = formatarNome(userName) || userName || user?.email || "";
    const dataOcorrencia = instanteBrasilia(data, hora);
    const nomeEmpresa = empresa.nomeEmpresa.trim();
    const ocorrencia: Ocorrencia = {
      empresa: nomeEmpresa,
      tipo,
      descricao: descricao.trim(),
      departamento: DEPARTAMENTO_RESUMO,
      responsavel,
      dataOcorrencia,
      temaOcorrencia: listaAssuntos.length > 0 ? assuntos : [],
    };
    setSalvando(true);
    setErro("");
    let id: string;
    try {
      id = (await salvarOcorrencia(ocorrencia, { empresaId: empresa.id })).id;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar a ocorrência. Tente de novo.");
      setSalvando(false);
      return;
    }

    // Mesmos efeitos de uma ocorrência nova registrada pelo Histórico (best-effort).
    const salva = { id, empresa: nomeEmpresa, tipo, departamento: DEPARTAMENTO_RESUMO, dataOcorrencia, responsavel };
    try {
      const historico = await listarOcorrencias();
      const avisos = await aplicarReducoesScoreNovaOcorrencia(
        salva,
        empresa,
        historico.filter((o) => normalizarNome(o.empresa) === normalizarNome(nomeEmpresa)),
      );
      avisos.forEach((aviso) => toast.warning(aviso));
    } catch (e) {
      console.error("Erro ao aplicar as reduções de score da ocorrência do resumo:", e);
      toast.warning("Ocorrência salva, mas não foi possível conferir as reduções de score. Confira o score do cliente.");
    }
    if (qualificaParaDescontoSuporte(empresa, tipo, DEPARTAMENTO_RESUMO)) {
      try {
        await aplicarDescontoSuporte(salva, empresa, await listarUsuarios(), {
          uid: user?.uid || "", nome: userName, email: user?.email || "",
        });
      } catch (e) {
        console.error("Erro ao aplicar o desconto de Suporte da ocorrência do resumo:", e);
      }
    }
    toast.success(`Ocorrência registrada no Histórico de ${nomeEmpresa}.`);
    onSalvo();
  }

  const titulo = tituloConversa(conversa);
  const resultado = etapa.fase === "pronto" ? etapa.resultado : null;

  return (
    <dialog
      ref={dialogRef}
      className="conversas-modal conversas-modal-resumo"
      aria-labelledby={tituloId}
      aria-busy={etapa.fase === "gerando" || salvando}
      onCancel={(e) => {
        e.preventDefault();
        if (!salvando) onFechar();
      }}
    >
      <form
        className="conversas-modal-conteudo"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void salvar();
        }}
      >
        <h2 id={tituloId} className="conversas-modal-titulo">
          <Sparkles size={18} aria-hidden="true" /> Resumo do atendimento
        </h2>
        <p className="conversas-modal-descricao">
          {mensagens.length} mensage{mensagens.length === 1 ? "m" : "ns"} de {titulo}. Confira o resumo e a tabulação
          antes de salvar no Histórico.
        </p>

        {etapa.fase === "gerando" && (
          <div className="conversas-resumo-carregando" role="status">
            <RefreshCw size={18} className="girando" aria-hidden="true" />
            <span>
              {audiosParaTranscrever > 0
                ? `Transcrevendo ${audiosParaTranscrever} áudio${audiosParaTranscrever === 1 ? "" : "s"} e resumindo com a IA…`
                : "Resumindo com a IA…"}
            </span>
          </div>
        )}

        {etapa.fase === "erro" && (
          <div className="conversas-resumo-erro" role="alert">
            <p>{etapa.mensagem}</p>
            <button type="button" className="conversas-botao-secundario" onClick={gerarDeNovo}>
              Tentar de novo
            </button>
          </div>
        )}

        {resultado && (
          <>
            {resultado.audiosSemTranscricao > 0 && (
              <p className="conversas-resumo-aviso">
                {resultado.audiosSemTranscricao === 1
                  ? "1 áudio ficou de fora do resumo (sem transcrição)."
                  : `${resultado.audiosSemTranscricao} áudios ficaram de fora do resumo (sem transcrição).`}
              </p>
            )}

            <p className="conversas-resumo-cliente">
              {vinculo ? <>Cliente: <strong>{vinculo.nomeEmpresa}</strong></> : MENSAGEM_SEM_VINCULO}
            </p>

            <div className="conversas-resumo-linha">
              <div className="conversas-resumo-campo">
                <label htmlFor={ids.tipo} className="conversas-modal-label">
                  Tipo{resultado.tipo && tipo === resultado.tipo ? " (sugerido pela IA)" : ""}
                </label>
                <select
                  id={ids.tipo}
                  className="conversas-modal-input"
                  value={tipo}
                  onChange={(e) => trocarTipo(e.target.value)}
                  disabled={salvando}
                >
                  <option value="">Escolha o tipo</option>
                  {opcoes?.tipos.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className="conversas-resumo-campo">
                <label htmlFor={ids.departamento} className="conversas-modal-label">Departamento</label>
                <input id={ids.departamento} className="conversas-modal-input" value={DEPARTAMENTO_RESUMO} readOnly />
              </div>
            </div>

            {listaAssuntos.length > 0 && (
              <fieldset className="conversas-resumo-assuntos">
                <legend className="conversas-modal-label">
                  Assuntos da {tipo.toLowerCase()}
                  {regraAssuntos?.obrigatorio ? " (escolha ao menos um)" : " (opcional)"}
                  {assuntos.length > 0 ? ` · ${assuntos.length} escolhido${assuntos.length === 1 ? "" : "s"}` : ""}
                </legend>
                {listaAssuntos.length > 8 && (
                  <input
                    id={ids.busca}
                    type="search"
                    className="conversas-modal-input"
                    placeholder="Buscar assunto"
                    aria-label="Buscar assunto"
                    value={buscaAssunto}
                    onChange={(e) => setBuscaAssunto(e.target.value)}
                    disabled={salvando}
                  />
                )}
                <div className="conversas-modal-lista conversas-resumo-assuntos-lista">
                  {assuntosFiltrados.length === 0 ? (
                    <p className="conversas-modal-vazio">Nenhum assunto encontrado para "{buscaAssunto}".</p>
                  ) : (
                    assuntosFiltrados.map((assunto) => {
                      const marcado = assuntos.includes(assunto);
                      const sugerido = resultado.tipo === tipo && resultado.assuntos.includes(assunto);
                      return (
                        <label key={assunto} className={`conversas-modal-opcao conversas-resumo-assunto${marcado ? " selecionada" : ""}`}>
                          <input type="checkbox" checked={marcado} onChange={() => alternarAssunto(assunto)} disabled={salvando} />
                          <span>{assunto}</span>
                          {sugerido && <span className="conversas-resumo-sugerido">sugerido</span>}
                        </label>
                      );
                    })
                  )}
                </div>
              </fieldset>
            )}

            <div className="conversas-resumo-linha">
              <div className="conversas-resumo-campo">
                <label htmlFor={ids.data} className="conversas-modal-label">Data do atendimento</label>
                <input id={ids.data} type="date" className="conversas-modal-input" value={data} onChange={(e) => setData(e.target.value)} disabled={salvando} />
              </div>
              <div className="conversas-resumo-campo">
                <label htmlFor={ids.hora} className="conversas-modal-label">Hora</label>
                <input id={ids.hora} type="time" className="conversas-modal-input" value={hora} onChange={(e) => setHora(e.target.value)} disabled={salvando} />
              </div>
            </div>

            <label htmlFor={ids.descricao} className="conversas-modal-label">Descrição (resumo da IA, pode editar)</label>
            <textarea
              id={ids.descricao}
              className="conversas-modal-input conversas-resumo-texto"
              rows={7}
              value={descricao}
              onChange={(e) => {
                setDescricao(e.target.value);
                setErro("");
              }}
              disabled={salvando}
            />
          </>
        )}

        {erro && <p id={ids.erro} className="conversas-modal-erro" role="alert">{erro}</p>}

        <div className="conversas-modal-acoes">
          {resultado && (
            <button
              type="button"
              className="conversas-botao-secundario conversas-modal-acao-esquerda"
              onClick={gerarDeNovo}
              disabled={salvando}
              title="Pede um novo resumo à IA (substitui o texto e a sugestão de tabulação)"
            >
              <RefreshCw size={14} aria-hidden="true" /> Gerar de novo
            </button>
          )}
          <button type="button" className="conversas-botao-secundario" onClick={onFechar} disabled={salvando}>
            Cancelar
          </button>
          <button type="submit" className="conversas-botao-primario" disabled={!resultado || !vinculo || salvando}>
            {salvando ? "Salvando…" : "Salvar no Histórico"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
