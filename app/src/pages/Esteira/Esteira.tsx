import "./Esteira.css";
import base from "../../assets/base.png";
import { useState, useRef, useEffect, useMemo } from "react";
import type { Empresa, Ocorrencia } from "../../types";
import {
  salvarEmpresas,
  listarEmpresas,
  removerEmpresa,
  registrarAplicacaoTema,
  atualizarAjustesAplicacaoTemas,
} from "../../services/empresas";
import { listarOcorrencias } from "../../services/ocorrencias";
import { calcularStatusEsteiraCliente } from "../../utils/monitoramento";
import StatusFarol from "../../components/StatusFarol";
import FakeSelect from "../../components/FakeSelect";
import { toast } from "sonner";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import {
  obterDestinatariosGestao,
  montarMensagemConclusaoEsteiraGestao,
} from "../../services/notificacoes";
import type { DestinatarioGestao } from "../../services/notificacoes";
import { GestaoNotificacaoModal } from "../../components/GestaoNotificacaoModal";
import { buscarIdCentralPorNome } from "../../services/centrais";
import { camposResultadoConclusao } from "../../utils/notificacaoConclusao";
import {
  normalizarTextosTema,
  textosParaLinhasTema,
  linhasTemaParaTextos,
  agruparLinhasEmBlocos,
} from "../../utils/temasEsteira";
import { isDiaUtilComFeriados } from "../../utils/feriados";
import { avancarDiasUteisComFeriados } from "../../utils/prazoTreinamento";
import { isTemaRegistradoPelaValidacao } from "../../../../server/src/domain/validacaoConhecimento";
import { TemasEsteiraEditor } from "./TemasEsteiraEditor";
import { TabelaAplicacaoTemas } from "./TabelaAplicacaoTemas";
import { GraficoAplicacaoTemas } from "./GraficoAplicacaoTemas";
import { AjustesTemasAplicacao } from "./AjustesTemasAplicacao";
import {
  linhasAplicacaoDoCliente,
  atualizacoesMarcacaoAplicacao,
  adicionarTemaAplicacao,
  chaveTemaAplicacao,
  listarTemasRemovidosAplicacao,
  removerTemaAplicacao,
  renomearTemaAplicacao,
  restaurarTemaAplicacao,
  validarNomeTemaAplicacao,
} from "../../utils/aplicacaoTemas";
import type { ItemTemaAplicacao, LinhaAplicacaoTema } from "../../utils/aplicacaoTemas";
import type { AjustesAplicacaoTemas } from "../../types";
import {
  imprimirRelatorioAplicacaoTemas,
  montarHtmlRelatorioAplicacaoTemas,
  type ClienteRelatorioAplicacao,
} from "../../utils/relatorioAplicacaoTemas";
import { SelecionarClientesPdfModal } from "./SelecionarClientesPdfModal";

function normalizarNome(nome: string) {
  return nome
    .trim()
    .toLowerCase()
    .normalize("NFD") // decompõe acentos
    .replace(/[\u0300-\u036f]/g, "") // remove acentos
    .replace(/\s+/g, ""); // remove todos os espaços
}

type TemplateEsteira = {
  id: string;
  nome: string;
  descricao: string;
  temas: string;
};

const TEMPLATES_ESTEIRA: TemplateEsteira[] = [
  {
    id: "basico",
    nome: "Template Básico",
    descricao: "Fluxo padrão de implantação",
    temas:
      "Início\nCadastro de Gateway\nDebug\nCadastro de Rastreador\nCadastro de Veículo\nCadastro de Cliente\nTela Operacional\nPessoas\nSSX Mobile\nRegras\nRelatório\nValidação do conhecimento\nCertificado Systemsat",
  },
  {
    id: "template1",
    nome: "Template 1",
    descricao: "Central que já precisa atender seus clientes",
    temas:
      "Início\nFunções da Tela Operacional\nHistórico de Posições\nReset de Senha\nFunções do Aplicativo\nCadastrar Novo Cliente\nCadastrar Novo Veículo\nCadastro de Pessoas\nApontar Novo Rastreador\nDesassociar Rastreador\nCriar Templates\nCriar Regras, Áreas e Rotas\nApresentar Relatórios\nValidação do conhecimento\nCertificado Systemsat",
  },
  {
    id: "template2",
    nome: "Template 2",
    descricao: "Central que utilizará apenas Videotelemetria",
    temas:
      "Início\nCadastrar Câmeras\nCadastrar Veículos\nDesassociar Rastreador\nFunções da Tela Operacional\nCadastro de cliente e Calculadora\nApresentar Videotelemetria\nCriar Templates\nCriar Regras, Áreas e Rotas\nSSX Mobile\nApresentar Relatórios\nValidação do conhecimento\nCertificado Systemsat",
  },
  {
    id: "template3",
    nome: "Template 3",
    descricao: "Central que utiliza ERP integrado ao SSX",
    temas:
      "Início\nFunções da Tela Operacional\nEntender o Debug\nCadastro de Pessoas\nDesassociar Rastreador\nCriar Templates\nCriar Regras, Áreas e Rotas\nApresentar Relatórios\nValidação do conhecimento\nCertificado Systemsat",
  },
  {
    id: "template4",
    nome: "Template 4",
    descricao: "Central sem experiência em rastreamento",
    temas:
      "Início\nVisão Geral de Rastreamento\nCadastrar Gateway\nEntender o Debug\nChecar Cadastro de Rastreador\nCadastrar Cliente\nCadastrar Veículo\nCadastro de Pessoas\nFunções da Tela Operacional\nCriar Templates\nCriar Regras, Áreas e Rotas\nApresentar Relatórios\nValidação do conhecimento\nCertificado Systemsat",
  },
  {
    id: "template5",
    nome: "Template 5",
    descricao: "Central com experiência em rastreamento",
    temas:
      "Início\nCadastrar Gateway\nEntender o Debug\nChecar Cadastro de Rastreador\nCadastrar Cliente\nCadastrar Veículo\nCadastro de Pessoas\nFunções da Tela Operacional\nCriar Templates\nCriar Regras, Áreas e Rotas\nApresentar Relatórios\nValidação do conhecimento\nCertificado Systemsat",
  },
];

function Esteira() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { role, userName } = useAuth();
  const isTreinador = role === "treinador" || role === "master";

  const [empresaId, setEmpresaId] = useState("");
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [ocorrencias, setOcorrencias] = useState<Ocorrencia[]>([]);
  const [templatesAbertos, setTemplatesAbertos] = useState(false);

  const [nomeEmpresa, setNomeEmpresa] = useState("");
  const [idCentral, setIdCentral] = useState("");
  const [buscandoIdCentral, setBuscandoIdCentral] = useState(false);
  const [temaText, setTemaText] = useState(``);
  const [dataText, setDataText] = useState(``);
  const [currentPhase, setCurrentPhase] = useState(0);
  const [temaGol, setTemaGol] = useState("");
  const [blocoText, setBlocoText] = useState("");
  const [reagendamentosText, setReagendamentosText] = useState("");
  const [cadenciaDiasTreinamento, setCadenciaDiasTreinamento] =
    useState<string>("");
  // Data do primeiro treinamento combinado com o cliente, usada só para "Gerar
  // planejamento" preencher as datas dos temas — não é persistida na empresa.
  const [dataInicioPlanejamento, setDataInicioPlanejamento] =
    useState<string>("");
  // Quando marcado, "Gerar planejamento" recalcula e substitui todas as datas, não só
  // as vazias — necessário para refletir uma mudança de bloco (unir/separar temas) num
  // planejamento que já tinha sido gerado antes.
  const [sobrescreverDatasPlanejamento, setSobrescreverDatasPlanejamento] =
    useState(false);
  const [golDropdownAberto, setGolDropdownAberto] = useState(false);
  const golWrapperRef = useRef<HTMLDivElement | null>(null);
  const empresasOrdenadas = [...empresas].sort((a, b) =>
    a.nomeEmpresa.localeCompare(b.nomeEmpresa, "pt-BR"),
  );

  // Notificação de Gestão (Conclusão da esteira -> Supervisor + CS Responsável) via WhatsApp
  const [gestaoConfirmModalOpen, setGestaoConfirmModalOpen] = useState(false);
  const [gestaoDestinatarios, setGestaoDestinatarios] = useState<
    DestinatarioGestao[]
  >([]);
  const [gestaoAvisos, setGestaoAvisos] = useState<string[]>([]);
  const [gestaoMensagem, setGestaoMensagem] = useState("");
  const [gestaoEmpresaId, setGestaoEmpresaId] = useState<string>();

  useEffect(() => {
    async function carregar() {
      const [lista, historico] = await Promise.all([
        listarEmpresas(),
        listarOcorrencias(),
      ]);
      setEmpresas(lista);
      setOcorrencias(historico);

      if (id) {
        const empresa = lista.find((x) => String(x.id) === id);

        if (!empresa) return;

        setEmpresaId(String(empresa.id));

        setNomeEmpresa(empresa.nomeEmpresa);

        setIdCentral(empresa.idCentral || "");

        setTemaText(empresa.temaText);

        setDataText(empresa.dataText);
        setReagendamentosText(empresa.reagendamentosText || "");

        setCurrentPhase(empresa.currentPhase || 0);

        setTemaGol(empresa.temaGol || "");

        setBlocoText(empresa.blocoText || "");

        setCadenciaDiasTreinamento(
          empresa.cadenciaDiasTreinamento
            ? String(empresa.cadenciaDiasTreinamento)
            : "",
        );
      }
    }

    carregar();
  }, [id]);

  const empresaSelecionada = empresas.find((e) => String(e.id) === empresaId);

  const statusEsteiraCliente = useMemo(() => {
    if (!empresaSelecionada) return null;
    return calcularStatusEsteiraCliente(empresaSelecionada, ocorrencias);
  }, [empresaSelecionada, ocorrencias]);

  // Usa o cadastro salvo (nome e temas gravados), não o rascunho do formulário: as
  // ocorrências se ligam ao cliente pelo nome já registrado.
  const linhasAplicacaoTemas = useMemo(() => {
    if (!empresaSelecionada) return [];
    return linhasAplicacaoDoCliente(empresaSelecionada, ocorrencias);
  }, [empresaSelecionada, ocorrencias]);

  const temasRemovidosAplicacao = useMemo(
    () => listarTemasRemovidosAplicacao(empresaSelecionada?.aplicacaoTemasAjustes),
    [empresaSelecionada],
  );

  // Temas da esteira salva que ainda não estão na tabela nem foram retirados.
  const sugestoesInclusaoTema = useMemo(() => {
    const naTabela = new Set(
      linhasAplicacaoTemas.flatMap((l) => l.itens.flatMap((i) => [i.chave, chaveTemaAplicacao(i.nome)])),
    );
    const retirados = new Set(temasRemovidosAplicacao.map((r) => r.chave));
    return Array.from(
      new Set(
        (empresaSelecionada?.temaText ?? "")
          .split("\n")
          .map((t) => t.trim())
          .filter((t) => t && !naTabela.has(chaveTemaAplicacao(t)) && !retirados.has(chaveTemaAplicacao(t))),
      ),
    );
  }, [empresaSelecionada, linhasAplicacaoTemas, temasRemovidosAplicacao]);

  const [salvandoAjusteAplicacao, setSalvandoAjusteAplicacao] = useState(false);

  // PDF da aplicação dos temas: um ou vários clientes escolhidos no modal.
  const [pdfAberto, setPdfAberto] = useState(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const gerarPdfAplicacao = async (clientes: ClienteRelatorioAplicacao[]) => {
    if (gerandoPdf || clientes.length === 0) return;
    setGerandoPdf(true);
    try {
      const html = montarHtmlRelatorioAplicacaoTemas({ clientes, emitidoPor: userName || undefined });
      const nomeArquivo =
        clientes.length === 1
          ? `Aplicação dos temas - ${clientes[0].nomeEmpresa}`
          : `Aplicação dos temas - ${clientes.length} clientes`;
      setPdfAberto(false);
      await imprimirRelatorioAplicacaoTemas(html, nomeArquivo);
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente novamente.");
    } finally {
      setGerandoPdf(false);
    }
  };

  /** Grava um ajuste da tabela de aplicação; resolve `true` quando deu certo. */
  const ajustarAplicacaoTemas = async (
    alterar: (atual: AjustesAplicacaoTemas | undefined) => Required<AjustesAplicacaoTemas>,
    mensagemSucesso: string,
    desfazer?: (atual: AjustesAplicacaoTemas | undefined) => Required<AjustesAplicacaoTemas>,
  ): Promise<boolean> => {
    const empresaAlvoId = empresaSelecionada?.id;
    if (!empresaAlvoId || !isTreinador || salvandoAjusteAplicacao) return false;
    setSalvandoAjusteAplicacao(true);
    try {
      await atualizarAjustesAplicacaoTemas(empresaAlvoId, alterar);
      setEmpresas(await listarEmpresas());
      toast.success(mensagemSucesso, {
        ...(desfazer && {
          action: {
            label: "Desfazer",
            onClick: () => {
              atualizarAjustesAplicacaoTemas(empresaAlvoId, desfazer)
                .then(async () => setEmpresas(await listarEmpresas()))
                .catch(() => toast.error("Não foi possível desfazer. Tente novamente."));
            },
          },
        }),
      });
      return true;
    } catch (error) {
      console.error("[aplicação dos temas] Falha ao salvar ajuste:", error);
      toast.error("Não foi possível salvar o ajuste do tema. Verifique a conexão e tente novamente.");
      return false;
    } finally {
      setSalvandoAjusteAplicacao(false);
    }
  };

  const renomearTemaNaTabela = (item: ItemTemaAplicacao, novoNome: string) =>
    ajustarAplicacaoTemas(
      (atual) => renomearTemaAplicacao(atual, item, novoNome),
      `Tema renomeado para “${novoNome.trim()}”.`,
      (atual) => renomearTemaAplicacao(atual, item, item.nome),
    );

  const removerTemaDaTabela = (linha: LinhaAplicacaoTema, item: ItemTemaAplicacao) => {
    const adicionadoId = item.adicionadoId;
    void ajustarAplicacaoTemas(
      (atual) => removerTemaAplicacao(atual, item),
      adicionadoId ? `Tema incluído “${item.nome}” excluído.` : `“${item.nome}” saiu da tabela e do gráfico.`,
      adicionadoId
        ? (atual) =>
            // A chave da linha é "YYYY-MM-DD|tema"; o dia são os 10 primeiros caracteres.
            adicionarTemaAplicacao(atual, { id: adicionadoId, tema: item.nome, dia: linha.chave.slice(0, 10) })
        : (atual) => restaurarTemaAplicacao(atual, item.chave),
    );
  };

  const incluirTemaNaTabela = (tema: string, dia: string) =>
    ajustarAplicacaoTemas(
      (atual) => adicionarTemaAplicacao(atual, { id: crypto.randomUUID(), tema, dia }),
      `Tema “${tema.trim()}” incluído na tabela.`,
    );
  const [salvandoAplicacaoChave, setSalvandoAplicacaoChave] = useState<
    string | null
  >(null);

  const marcarAplicacaoTema = async (chave: string, dia: number | null) => {
    const linha = linhasAplicacaoTemas.find((l) => l.chave === chave);
    if (!empresaSelecionada?.id || !isTreinador || salvandoAplicacaoChave || !linha)
      return;
    setSalvandoAplicacaoChave(chave);
    try {
      await registrarAplicacaoTema(
        empresaSelecionada.id,
        atualizacoesMarcacaoAplicacao(linha, dia),
      );
      // Recarrega do cache já atualizado, para o "Salvar empresa" seguinte não
      // acusar conflito pelo updatedAt alterado por esta marcação.
      setEmpresas(await listarEmpresas());
    } catch (error) {
      console.error("[aplicação dos temas] Falha ao salvar marcação:", error);
      toast.error(
        "Não foi possível salvar a marcação. Verifique a conexão e tente novamente.",
      );
    } finally {
      setSalvandoAplicacaoChave(null);
    }
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        golWrapperRef.current &&
        !golWrapperRef.current.contains(event.target as Node)
      ) {
        setGolDropdownAberto(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const aplicarTemplate = (template: TemplateEsteira) => {
    setTemaText(template.temas);
    setReagendamentosText("");
    setTemplatesAbertos(false);
    toast.success(`${template.nome} aplicado!`);
  };

  type TemaItem = {
    tema: string;
    data?: string;
    reagendamentos: number;
  };

  const temasArray = temaText.split("\n").map((linha) => linha.trim());

  const datasArray = dataText.split("\n").map((linha) => linha.trim());
  const reagendamentosArray = reagendamentosText
    .split("\n")
    .map((valor) => Number(valor) || 0);

  const temas: TemaItem[] = temasArray
    .map((tema, index) => {
      if (!tema) return null;

      const item: TemaItem = {
        tema,
        reagendamentos: reagendamentosArray[index] ?? 0,
      };

      if (datasArray[index]) {
        item.data = datasArray[index];
      }

      return item;
    })
    .filter((x): x is TemaItem => x !== null);

  const temasGolOpcoes = Array.from(
    new Set(temasArray.map((t) => t.trim()).filter((t) => t.length > 0)),
  );

  const svgRef = useRef<SVGSVGElement | null>(null);

  const maxPorLinha = 5;
  const espacamentoX = 200;
  const yTopo = 240;
  const gapY = 240;

  function quebrarTexto(texto: string, maxChars = 15) {
    const palavras = texto.split(" ");
    const linhas: string[] = [];

    let linhaAtual = "";

    for (const palavra of palavras) {
      const teste = linhaAtual ? `${linhaAtual} ${palavra}` : palavra;

      if (teste.length > maxChars) {
        linhas.push(linhaAtual);
        linhaAtual = palavra;
      } else {
        linhaAtual = teste;
      }
    }

    if (linhaAtual) {
      linhas.push(linhaAtual);
    }

    return linhas;
  }

  const pontos = temas.map((_, index) => {
    const linha = Math.floor(index / maxPorLinha);
    const coluna = index % maxPorLinha;

    const xBase =
      linha % 2 === 0
        ? 200 + coluna * espacamentoX
        : 200 + (maxPorLinha - 1 - coluna) * espacamentoX;

    const totalLinhas = Math.ceil(temas.length / maxPorLinha);

    const linhasExtras = Math.max(0, totalLinhas - 3);

    const compressao = linhasExtras * 100;

    const gapDinamico = Math.max(150, gapY - compressao);

    const y = linha === 0 ? yTopo : yTopo + linha * gapDinamico;

    return { x: xBase, y };
  });

  const pathD = pontos.reduce((acc, ponto, index, arr) => {
    if (index === 0) {
      return `M ${ponto.x} ${ponto.y}`;
    }

    const anterior = arr[index - 1];
    const linhaAnterior = Math.floor((index - 1) / maxPorLinha);
    const linhaAtual = Math.floor(index / maxPorLinha);

    if (linhaAtual === linhaAnterior) {
      return `${acc} L ${ponto.x} ${ponto.y}`;
    }

    const direcao = linhaAtual % 2 === 1 ? 1 : -1;

    const curvaOffset = 180;

    const c1x = anterior.x + direcao * curvaOffset;
    const c1y = anterior.y;

    const c2x = ponto.x + direcao * curvaOffset;
    const c2y = ponto.y;

    return `${acc} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${ponto.x} ${ponto.y}`;
  }, "");

  return (
    <div className="app-shell">
      <div className="app-shell-top">
      <div className="controls">
        <div className="control-row">
          <label>Empresas salvas</label>

          <FakeSelect
            empresas={empresasOrdenadas}
            empresaId={empresaId}
            onSelect={(id) => {
              setEmpresaId(id);

              const empresa = empresas.find((x) => String(x.id) === id);

              if (!empresa) {
                setNomeEmpresa("");
                setIdCentral("");
                setTemaText("");
                setDataText("");
                setReagendamentosText("");
                setTemaGol("");
                setBlocoText("");
                setCadenciaDiasTreinamento("");
                setDataInicioPlanejamento("");
                setSobrescreverDatasPlanejamento(false);
                return;
              }

              setNomeEmpresa(empresa.nomeEmpresa);
              setIdCentral(empresa.idCentral || "");
              setTemaText(empresa.temaText);
              setDataText(empresa.dataText);
              setReagendamentosText(empresa.reagendamentosText || "");
              setCurrentPhase(empresa.currentPhase || 0);
              setTemaGol(empresa.temaGol || "");
              setBlocoText(empresa.blocoText || "");
              setCadenciaDiasTreinamento(
                empresa.cadenciaDiasTreinamento
                  ? String(empresa.cadenciaDiasTreinamento)
                  : "",
              );
              setDataInicioPlanejamento("");
              setSobrescreverDatasPlanejamento(false);
            }}
          />
        </div>

        {nomeEmpresa && (
          <div
            className="control-row"
            style={{ marginTop: "-12px", marginBottom: "24px" }}
          >
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                navigate(
                  `/historico?empresa=${encodeURIComponent(nomeEmpresa)}`,
                );
              }}
              style={{
                width: "100%",
                padding: "10px 14px",
                fontSize: "0.85rem",
              }}
            >
              Ver Ocorrências de {nomeEmpresa}
            </button>
          </div>
        )}

        <div className="control-row">
          <label>Nome da empresa</label>
          <input
            value={nomeEmpresa}
            onChange={(e) => setNomeEmpresa(e.target.value)}
            onBlur={async () => {
              // Busca automática do idCentral pelo nome (planilha do CS). Só
              // preenche sozinho quando o campo ainda está vazio — se alguém já
              // digitou/corrigiu o ID manualmente, não sobrescreve.
              if (!isTreinador || !nomeEmpresa.trim() || idCentral.trim())
                return;

              setBuscandoIdCentral(true);
              try {
                const encontrado = await buscarIdCentralPorNome(nomeEmpresa);
                if (encontrado) {
                  setIdCentral(encontrado);
                } else {
                  toast.warning(
                    "Não encontrei essa central na planilha do CS. Preencha o ID Central manualmente.",
                  );
                }
              } finally {
                setBuscandoIdCentral(false);
              }
            }}
            placeholder="Digite o nome da empresa"
            disabled={!isTreinador}
          />
        </div>

        <div className="control-row">
          <label htmlFor="cadencia-dias-treinamento">
            Cadência entre treinamentos (dias úteis)
          </label>
          <input
            id="cadencia-dias-treinamento"
            type="number"
            min={1}
            step={1}
            value={cadenciaDiasTreinamento}
            onChange={(e) => setCadenciaDiasTreinamento(e.target.value)}
            placeholder="Ex.: 2 (validar com o cliente)"
            disabled={!isTreinador}
          />
        </div>

        {isTreinador && (
          <div className="control-row">
            <label htmlFor="data-inicio-planejamento">
              Gerar planejamento a partir de
            </label>
            <div className="planejamento-gerar-linha">
              <input
                id="data-inicio-planejamento"
                type="date"
                value={dataInicioPlanejamento}
                onChange={(e) => setDataInicioPlanejamento(e.target.value)}
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  if (!dataInicioPlanejamento) {
                    toast.error("Informe a data do primeiro treinamento.");
                    return;
                  }
                  const cadencia = parseInt(cadenciaDiasTreinamento, 10);
                  if (!cadencia || cadencia <= 0) {
                    toast.error(
                      "Informe a cadência entre treinamentos (dias úteis) antes de gerar o planejamento.",
                    );
                    return;
                  }

                  const [ano, mes, dia] = dataInicioPlanejamento
                    .split("-")
                    .map(Number);
                  let dataCursor = new Date(ano, mes - 1, dia);
                  while (!isDiaUtilComFeriados(dataCursor)) {
                    dataCursor.setDate(dataCursor.getDate() + 1);
                  }

                  const linhas = textosParaLinhasTema(
                    temaText,
                    dataText,
                    blocoText,
                    reagendamentosText,
                  );
                  // Validação e certificado não entram: a data deles é a da aprovação,
                  // e uma data prevista ali faria o Radar tratá-los como feitos.
                  const blocos = agruparLinhasEmBlocos(linhas)
                    .map((indicesDoBloco) =>
                      indicesDoBloco.filter(
                        (indice) => !isTemaRegistradoPelaValidacao(linhas[indice].tema),
                      ),
                    )
                    .filter((indicesDoBloco) => indicesDoBloco.length > 0);
                  const linhasGeradas = [...linhas];

                  blocos.forEach((indicesDoBloco, indiceBloco) => {
                    if (indiceBloco > 0) {
                      dataCursor = avancarDiasUteisComFeriados(
                        dataCursor,
                        cadencia,
                      );
                    }
                    const dataFormatada = `${String(dataCursor.getDate()).padStart(2, "0")}/${String(dataCursor.getMonth() + 1).padStart(2, "0")}`;
                    indicesDoBloco.forEach((indice) => {
                      if (
                        sobrescreverDatasPlanejamento ||
                        !linhasGeradas[indice].data.trim()
                      ) {
                        linhasGeradas[indice] = {
                          ...linhasGeradas[indice],
                          data: dataFormatada,
                        };
                      }
                    });
                  });

                  const textos = linhasTemaParaTextos(linhasGeradas);
                  setTemaText(textos.temaText);
                  setDataText(textos.dataText);
                  setBlocoText(textos.blocoText);
                  setReagendamentosText(textos.reagendamentosText);
                  toast.success(
                    sobrescreverDatasPlanejamento
                      ? "Planejamento gerado. Todas as datas foram recalculadas."
                      : "Planejamento gerado. Datas já preenchidas foram preservadas.",
                  );
                }}
              >
                Gerar planejamento
              </button>
              <label className="planejamento-sobrescrever-label">
                <input
                  type="checkbox"
                  checked={sobrescreverDatasPlanejamento}
                  onChange={(e) =>
                    setSobrescreverDatasPlanejamento(e.target.checked)
                  }
                />
                Substituir datas já preenchidas
                <small>
                  {sobrescreverDatasPlanejamento
                    ? "Ao gerar, todas as datas existentes serão recalculadas."
                    : "Por padrão, datas já preenchidas são preservadas."}
                </small>
              </label>
            </div>
          </div>
        )}

        <div className="download-row" data-tour="esteira-download">
          {isTreinador && (
            <button
              className="btn-primary"
              disabled={buscandoIdCentral}
              onClick={async () => {
                if (!nomeEmpresa.trim()) {
                  toast.error("Digite o nome da empresa.");
                  return;
                }

                const nomeDuplicado = empresas.some(
                  (e) =>
                    normalizarNome(e.nomeEmpresa) ===
                      normalizarNome(nomeEmpresa) && String(e.id) !== empresaId,
                );

                if (nomeDuplicado) {
                  toast.error("Já existe uma empresa com este nome.");
                  return;
                }

                // Garante a busca do idCentral mesmo que o clique em "Salvar" tenha
                // vindo rápido demais, antes do onBlur do nome terminar de buscar —
                // sem isso o salvamento corria em paralelo com a busca assíncrona e
                // às vezes gravava o cliente sem o idCentral mesmo quando a
                // planilha tinha o dado.
                let idCentralFinal = idCentral.trim();
                if (!idCentralFinal && nomeEmpresa.trim()) {
                  setBuscandoIdCentral(true);
                  try {
                    idCentralFinal =
                      (await buscarIdCentralPorNome(nomeEmpresa)) || "";
                    if (!idCentralFinal) {
                      toast.warning(
                        "Não encontrei essa central na planilha do CS. Preencha o ID Central manualmente.",
                      );
                    } else {
                      setIdCentral(idCentralFinal);
                    }
                  } finally {
                    setBuscandoIdCentral(false);
                  }
                }

                const empresaExistente = empresas.find(
                  (e) => String(e.id) === empresaId,
                );
                const currentPhaseFinal =
                  empresaExistente?.conclusaoUnilateralCapacitacao &&
                  temas.length > 0
                    ? temas.length - 1
                    : currentPhase;
                const isFinished =
                  currentPhaseFinal === temas.length - 1;
                // Grava sem os campos de fase deixados em branco na tela.
                const {
                  temaText: temaTextFinal,
                  dataText: dataTextFinal,
                  blocoText: blocoTextFinal,
                  reagendamentosText: reagendamentosTextFinal,
                } = normalizarTextosTema(
                  temaText,
                  dataText,
                  blocoText,
                  reagendamentosText,
                );

                const today = new Date();
                const year = today.getFullYear();
                const month = String(today.getMonth() + 1).padStart(2, "0");
                const day = String(today.getDate()).padStart(2, "0");
                const dataHoje = `${year}-${month}-${day}`;

                const dataFinalizacao = isFinished
                  ? empresaExistente?.dataFinalizacao || dataHoje
                  : "";

                let novoId: string | void;
                try {
                  novoId = await salvarEmpresas(
                    {
                      ...(empresaId ? { id: empresaId } : {}),
                      nomeEmpresa,
                      idCentral: idCentralFinal || undefined,
                      temaText: temaTextFinal,
                      dataText: dataTextFinal,
                      blocoText: blocoTextFinal,
                      reagendamentosText: reagendamentosTextFinal,
                      currentPhase: currentPhaseFinal,
                      dataFinalizacao,
                      // Se o treinador esquecer de preencher a data de entrada
                      // (esse campo não existe neste formulário), assume hoje —
                      // é a base do cálculo de dias na esteira e do Aging.
                      dataEntrada: empresaExistente?.dataEntrada || dataHoje,
                      temaGol,
                      cadenciaDiasTreinamento: cadenciaDiasTreinamento.trim()
                        ? Math.max(1, parseInt(cadenciaDiasTreinamento, 10))
                        : undefined,
                      updatedAt: Date.now(),
                    },
                    empresaId
                      ? { updatedAtEsperado: empresaExistente?.updatedAt }
                      : undefined,
                  );
                } catch (error) {
                  toast.error(
                    error instanceof Error
                      ? error.message
                      : "Não foi possível salvar a empresa.",
                  );
                  return;
                }

                if (novoId) {
                  setEmpresaId(String(novoId));
                }

                const lista = await listarEmpresas();
                setEmpresas(lista);

                toast.success("Empresa salva com sucesso!", {
                  duration: 2000,
                });

                // Esteira concluída agora (não estava finalizada antes e o cliente não é Ongoing): notifica Supervisor + CS + Comercial
                if (
                  isFinished &&
                  !empresaExistente?.dataFinalizacao &&
                  !empresaExistente?.isOngoing
                ) {
                  const empresaConcluida: Empresa = {
                    ...(empresaExistente as Empresa),
                    id: String(novoId || empresaId),
                    nomeEmpresa,
                    temaText: temaTextFinal,
                    dataText: dataTextFinal,
                    currentPhase,
                    dataFinalizacao,
                  };
                  obterDestinatariosGestao(empresaConcluida, "conclusao")
                    .then(({ destinatarios, avisos }) => {
                      setGestaoEmpresaId(empresaConcluida.id);
                      setGestaoDestinatarios(destinatarios);
                      setGestaoAvisos(avisos);
                      setGestaoMensagem(
                        montarMensagemConclusaoEsteiraGestao(empresaConcluida),
                      );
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

                setEmpresaId("");
                setNomeEmpresa("");
                setTemaText("");
                setDataText("");
                setReagendamentosText("");
                setCurrentPhase(0);
                setTemaGol("");
                setBlocoText("");
                setCadenciaDiasTreinamento("");
                setDataInicioPlanejamento("");
                setSobrescreverDatasPlanejamento(false);
              }}
            >
              {buscandoIdCentral ? "Buscando ID Central..." : "Salvar empresa"}
            </button>
          )}

          <button
            className="btn-primary"
            onClick={async () => {
              try {
                const svg = svgRef.current;
                if (!svg) return;

                try {
                  const css = await fetch(
                    "https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700;800&display=swap",
                  ).then((r) => r.text());
                  const blocks = css.match(/@font-face\s*\{[^}]*\}/g) || [];
                  for (const block of blocks) {
                    const weightMatch = block.match(/font-weight:\s*(\d+)/);
                    const urlMatch = block.match(/url\((https:[^)]*)\)/);
                    if (urlMatch) {
                      const url = urlMatch[1];
                      const weight = weightMatch ? weightMatch[1] : "400";
                      try {
                        const ff = new FontFace("Roboto", `url(${url})`, {
                          weight: String(weight),
                        });
                        await ff.load();
                        document.fonts.add(ff);
                      } catch {
                        // ignore font load errors
                      }
                    }
                  }
                } catch {
                  // ignore font fetch errors
                }

                const dpr = window.devicePixelRatio || 1;

                const canvas = document.createElement("canvas");
                canvas.width = 1600 * dpr;
                canvas.height = 900 * dpr;
                canvas.style.width = "1600px";
                canvas.style.height = "900px";
                const ctx = canvas.getContext("2d");
                if (!ctx) return;
                ctx.scale(dpr, dpr);

                const bg = new Image();
                bg.crossOrigin = "anonymous";
                bg.src = base;
                await new Promise((res, rej) => {
                  bg.onload = res;
                  bg.onerror = rej;
                });
                ctx.drawImage(bg, 0, 0, 1600, 900);

                const clone = svg.cloneNode(true) as SVGSVGElement;
                clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");

                const origEls = svg.querySelectorAll("*");
                const cloneEls = clone.querySelectorAll("*");
                origEls.forEach((origEl, i) => {
                  const cloneEl = cloneEls[i] as Element | null;
                  if (!cloneEl) return;
                  const cs = window.getComputedStyle(origEl as Element);
                  const props = [
                    "fill",
                    "stroke",
                    "stroke-width",
                    "stroke-linecap",
                    "stroke-linejoin",
                    "font-family",
                    "font-size",
                    "font-weight",
                    "text-anchor",
                    "letter-spacing",
                  ];
                  let styleText = "";
                  props.forEach((p) => {
                    const v = cs.getPropertyValue(p);
                    if (v) styleText += `${p}: ${v}; `;
                  });
                  if (styleText) cloneEl.setAttribute("style", styleText);
                });

                const serializer = new XMLSerializer();
                const svgString = serializer.serializeToString(clone);
                const svgUrl =
                  "data:image/svg+xml;charset=utf-8," +
                  encodeURIComponent(svgString);

                const img = new Image();
                img.crossOrigin = "anonymous";
                img.onload = () => {
                  try {
                    ctx.drawImage(img, 0, 0, 1600, 900);
                    canvas.toBlob((blob) => {
                      if (!blob) return;
                      const a = document.createElement("a");
                      a.href = URL.createObjectURL(blob);
                      a.download = `${nomeEmpresa || "esteira"}.png`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      URL.revokeObjectURL(a.href);
                    }, "image/png");
                  } catch {
                    alert("Erro ao desenhar imagem no canvas");
                  }
                };
                img.onerror = () => alert("Erro ao converter SVG para imagem");
                img.src = svgUrl;
              } catch {
                toast.error("Erro ao gerar imagem");
              }
            }}
          >
            Baixar imagem
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => setPdfAberto(true)}
            title="Escolha um ou mais clientes para o PDF da aplicação dos temas"
            data-tour="esteira-pdf-aplicacao"
          >
            PDF da aplicação
          </button>
        </div>

        <div className="control-row">
          <label>Fase atual</label>
          <div className="phase-controls">
            <button
              onClick={() => setCurrentPhase((p) => Math.max(0, p - 1))}
              className="btn-small"
              disabled={!isTreinador}
            >
              ‹
            </button>

            <input
              type="range"
              min={0}
              max={Math.max(0, temas.length - 1)}
              value={currentPhase}
              onChange={(e) => setCurrentPhase(Number(e.target.value))}
              disabled={
                !isTreinador ||
                !!empresaSelecionada?.conclusaoUnilateralCapacitacao
              }
            />

            <button
              onClick={() =>
                setCurrentPhase((p) => Math.min(temas.length - 1, p + 1))
              }
              className="btn-small"
              disabled={!isTreinador}
            >
              ›
            </button>
          </div>

          <div className="phase-label">
            {currentPhase + 1} — {temas[currentPhase]?.tema || "-"}
          </div>

          {statusEsteiraCliente && (
            <div className="phase-status-badge">
              <StatusFarol
                status={statusEsteiraCliente.farol}
                pendencia={empresaSelecionada?.pendencia?.tipoNome}
              />
              <span>
                {statusEsteiraCliente.dias} dia
                {statusEsteiraCliente.dias === 1 ? "" : "s"} na esteira
                {statusEsteiraCliente.alerta ? " · alerta de churn" : ""}
              </span>
            </div>
          )}
        </div>

        <div className="control-row" ref={golWrapperRef}>
          <label>Tema do Gol ⚽</label>
          <div className="fake-select">
            <button
              type="button"
              className="fake-select-button"
              onClick={() => isTreinador && setGolDropdownAberto((p) => !p)}
              disabled={!isTreinador}
            >
              {temaGol || "Nenhum"}
              <span className={`arrow ${golDropdownAberto ? "open" : ""}`}>
                ▼
              </span>
            </button>

            {golDropdownAberto && (
              <div className="fake-select-dropdown">
                <div
                  className={`fake-option ${!temaGol ? "fake-option--ativo" : ""}`}
                  onClick={() => {
                    setTemaGol("");
                    setGolDropdownAberto(false);
                  }}
                >
                  Nenhum
                </div>

                {temasGolOpcoes.length > 0 ? (
                  temasGolOpcoes.map((t) => (
                    <div
                      key={t}
                      className={`fake-option ${t === temaGol ? "fake-option--ativo" : ""}`}
                      onClick={() => {
                        setTemaGol(t);
                        setGolDropdownAberto(false);
                      }}
                    >
                      ⚽ {t}
                    </div>
                  ))
                ) : (
                  <div className="fake-option fake-option--empty">
                    Nenhum tema cadastrado
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="preview-coluna">
      <div className="preview">
        <img className="background" src={base} alt="Fundo" />

        <svg ref={svgRef} width="1600" height="900" viewBox="0 0 1600 900">
          <text
            className="empresa"
            x={750}
            y={70}
            textAnchor="middle"
            dominantBaseline="hanging"
          >
            {nomeEmpresa || "Nome da Empresa"}
          </text>
          <path d={pathD} fill="none" stroke="white" strokeWidth={4} />

          {pontos.map((ponto, i) => {
            const item = temas[i];
            const isUnilateral = !!(
              item &&
              empresaSelecionada?.temasConcluidosUnilateralmente?.includes(
                item.tema,
              )
            );
            const isActive = i === currentPhase && !isUnilateral;
            const isGol = !!temaGol && item?.tema?.trim() === temaGol.trim();

            return (
              <g key={i}>
                {isGol && (
                  <circle
                    cx={ponto.x}
                    cy={ponto.y}
                    r={20}
                    className="gol-ring"
                  />
                )}

                {isActive && (
                  <g className="active-marker">
                    <text
                      x={ponto.x}
                      y={
                        item.data || item.reagendamentos > 0
                          ? ponto.y - 94
                          : ponto.y - 54
                      }
                      textAnchor="middle"
                      className="active-badge"
                    >
                      Você está aqui
                    </text>
                    <circle
                      cx={ponto.x}
                      cy={ponto.y}
                      r={22}
                      className="active-ring"
                    />
                  </g>
                )}

                <circle
                  cx={ponto.x}
                  cy={ponto.y}
                  r={isActive ? 16 : 12}
                  className={
                    isUnilateral
                      ? "tema-unilateral-circle"
                      : isActive
                        ? "active-circle"
                        : ""
                  }
                  strokeWidth={isActive ? 4 : 4}
                />

                {isGol && (
                  <text
                    x={ponto.x + 26}
                    y={ponto.y - 20}
                    textAnchor="middle"
                    className="gol-badge"
                  >
                    ⚽
                  </text>
                )}

                {item?.data && (
                  <text
                    x={ponto.x}
                    y={ponto.y - 34}
                    textAnchor="middle"
                    className="tema-data"
                  >
                    {item.data}
                  </text>
                )}

                {item && item.reagendamentos > 0 && (
                  <text
                    x={ponto.x}
                    y={ponto.y - (item.data ? 64 : 44)}
                    textAnchor="middle"
                    className="tema-reagendamentos"
                  >
                    (Reagendado {item.reagendamentos}{" "}
                    {item.reagendamentos === 1 ? "vez" : "vezes"})
                  </text>
                )}

                <text
                  x={ponto.x}
                  y={ponto.y + 50}
                  textAnchor="middle"
                  className={`temas${isUnilateral ? " tema-unilateral" : ""}`}
                >
                  {quebrarTexto(item?.tema || "").map((linha, idx) => (
                    <tspan key={idx} x={ponto.x} dy={idx === 0 ? 0 : 24}>
                      {linha}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="temas-secao">
        <div className="temas-secao-header">
          <h2>Temas e templates</h2>
          {isTreinador && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setTemplatesAbertos(true)}
            >
              Templates
            </button>
          )}
        </div>

        <TemasEsteiraEditor
          temaText={temaText}
          dataText={dataText}
          blocoText={blocoText}
          reagendamentosText={reagendamentosText}
          onChange={(textos) => {
            setTemaText(textos.temaText);
            setDataText(textos.dataText);
            setBlocoText(textos.blocoText);
            setReagendamentosText(textos.reagendamentosText);
          }}
          cadenciaDiasTreinamento={cadenciaDiasTreinamento}
          disabled={!isTreinador}
        />
      </div>
      </div>
      </div>

      {/* Fora da coluna da imagem para usar a largura inteira da página: assim
          cabem mais colunas D-N e o gráfico sem rolagem horizontal. */}
      {empresaSelecionada && (
        <section
          className="temas-secao aplicacao-temas-secao"
          aria-labelledby="aplicacao-temas-titulo"
        >
          <div className="temas-secao-header">
            <h2 id="aplicacao-temas-titulo">Aplicação dos temas na base</h2>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setPdfAberto(true)}
            >
              Gerar PDF
            </button>
          </div>
          <p className="aplicacao-temas-ajuda">
            Marque com ✕ depois de quantos dias do treinamento o cliente aplicou
            cada tema na base — um tema por linha, mesmo quando vários foram
            ensinados no mesmo dia. Use D-0 quando o cliente já aplicava o tema
            antes do treinamento. Só é possível marcar temas com ocorrência de
            Treinamento registrada ou incluídos com data já passada; a marcação
            é salva na hora. Temas sem marcação depois do D-1 ficam em vermelho.
            {isTreinador &&
              " Use o lápis para renomear um tema e o ✕ ao lado do nome para retirar da tabela o que não dá para medir. Esses ajustes valem só para esta tabela e o gráfico — a esteira e as ocorrências não mudam."}
          </p>
          {isTreinador && (
            <AjustesTemasAplicacao
              sugestoes={sugestoesInclusaoTema}
              removidos={temasRemovidosAplicacao}
              salvando={salvandoAjusteAplicacao}
              validarNome={(nome) =>
                validarNomeTemaAplicacao(nome, linhasAplicacaoTemas, empresaSelecionada.aplicacaoTemasAjustes)
              }
              onIncluir={incluirTemaNaTabela}
              onRestaurar={(chave, nome) =>
                void ajustarAplicacaoTemas(
                  (atual) => restaurarTemaAplicacao(atual, chave),
                  `“${nome}” voltou para a tabela.`,
                )
              }
            />
          )}
          <TabelaAplicacaoTemas
            linhas={linhasAplicacaoTemas}
            salvandoChave={salvandoAplicacaoChave}
            salvandoAjuste={salvandoAjusteAplicacao}
            disabled={!isTreinador}
            onMarcar={marcarAplicacaoTema}
            validarNome={(nome, item) =>
              validarNomeTemaAplicacao(nome, linhasAplicacaoTemas, empresaSelecionada.aplicacaoTemasAjustes, item)
            }
            onRenomear={renomearTemaNaTabela}
            onRemover={removerTemaDaTabela}
          />

          <h3 className="aplicacao-grafico-titulo">
            Dias até a aplicação, por tema
          </h3>
          <GraficoAplicacaoTemas linhas={linhasAplicacaoTemas} />
        </section>
      )}

      {pdfAberto && (
        <SelecionarClientesPdfModal
          empresas={empresas}
          ocorrencias={ocorrencias}
          preSelecionadoId={empresaSelecionada?.id ? String(empresaSelecionada.id) : undefined}
          gerando={gerandoPdf}
          onCancelar={() => setPdfAberto(false)}
          onGerar={(clientes) => void gerarPdfAplicacao(clientes)}
        />
      )}

      <GestaoNotificacaoModal
        open={gestaoConfirmModalOpen}
        titulo="🎉 Notificar Supervisor, CS e Comercial sobre a conclusão da esteira?"
        destinatarios={gestaoDestinatarios}
        avisos={gestaoAvisos}
        mensagem={gestaoMensagem}
        onChangeMensagem={setGestaoMensagem}
        onResultado={async (resultado) => {
          if (!gestaoEmpresaId) return;
          await salvarEmpresas({
            id: gestaoEmpresaId,
            ...camposResultadoConclusao(resultado),
          });
          setEmpresas(await listarEmpresas());
        }}
        onClose={() => {
          setGestaoConfirmModalOpen(false);
          setGestaoDestinatarios([]);
          setGestaoMensagem("");
          setGestaoEmpresaId(undefined);
        }}
      />

      {templatesAbertos && (
        <div
          className="templates-modal-overlay"
          onClick={() => setTemplatesAbertos(false)}
        >
          <div className="templates-modal" onClick={(e) => e.stopPropagation()}>
            <div className="templates-modal-header">
              <h3>Escolha um template</h3>
              <button
                type="button"
                className="templates-modal-close"
                onClick={() => setTemplatesAbertos(false)}
              >
                ×
              </button>
            </div>

            <div className="templates-modal-list">
              {TEMPLATES_ESTEIRA.map((template) => (
                <div
                  key={template.id}
                  className="templates-modal-item"
                  onClick={() => aplicarTemplate(template)}
                >
                  <span className="templates-modal-item-nome">
                    {template.nome}
                  </span>
                  <span className="templates-modal-item-desc">
                    {template.descricao}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export { Esteira };
