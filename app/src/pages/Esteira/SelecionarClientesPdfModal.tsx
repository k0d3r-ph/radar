import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FileDown, Search } from "lucide-react";
import type { Empresa, Ocorrencia } from "../../types";
import { linhasAplicacaoDoCliente, type LinhaAplicacaoTema } from "../../utils/aplicacaoTemas";
import "./SelecionarClientesPdfModal.css";

interface Props {
  empresas: Empresa[];
  ocorrencias: Ocorrencia[];
  /** Cliente aberto na Esteira, já marcado ao abrir. */
  preSelecionadoId?: string;
  gerando: boolean;
  onCancelar: () => void;
  onGerar: (clientes: { nomeEmpresa: string; linhas: LinhaAplicacaoTema[] }[]) => void;
}

const normalizar = (texto: string) =>
  texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** O cadastro guarda o responsável às vezes só pelo primeiro nome, às vezes completo:
 * agrupa pelo primeiro nome (mesma convenção do Radar) para não repetir o treinador. */
const chaveTreinador = (nome: string) => normalizar(nome).split(/\s+/)[0] ?? "";

type FiltroMarcacao = "todos" | "marcados" | "desmarcados";

/** Só entram no PDF clientes da esteira de implantação: em andamento, suspensos e
 * concluídos (inclusive unilateralmente). Ongoing (base) e cancelados ficam de fora. */
function clienteElegivelPdf(e: Empresa): boolean {
  return !e.isCancelled && !e.isOngoing;
}

function situacaoCliente(e: Empresa): string {
  if (e.isSuspended) return "Suspenso";
  if (e.conclusaoUnilateralCapacitacao) return "Concluído unilateralmente";
  if (e.dataFinalizacao?.trim()) return "Concluído";
  return "Em andamento";
}

/** Escolha dos clientes do PDF de aplicação dos temas (um ou vários). */
export function SelecionarClientesPdfModal({ empresas, ocorrencias, preSelecionadoId, gerando, onCancelar, onGerar }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  const tituloId = useId();
  const [busca, setBusca] = useState("");
  const [treinador, setTreinador] = useState("");
  const [somenteComTemas, setSomenteComTemas] = useState(true);
  // O cliente aberto na Esteira só vem marcado se puder entrar no PDF.
  const [selecionados, setSelecionados] = useState<Set<string>>(() => {
    if (!preSelecionadoId) return new Set();
    const aberto = empresas.find((e) => String(e.id) === preSelecionadoId);
    return new Set(aberto && clienteElegivelPdf(aberto) ? [preSelecionadoId] : []);
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focoAnterior = document.activeElement;
    dialog.showModal();
    buscaRef.current?.focus();
    return () => {
      dialog.close();
      if (focoAnterior instanceof HTMLElement && focoAnterior.isConnected) focoAnterior.focus({ preventScroll: true });
    };
  }, []);

  // Calculado uma vez ao abrir: linhas de cada cliente, para contar os temas e gerar o PDF.
  const clientes = useMemo(
    () =>
      empresas
        .filter((e) => e.id && e.nomeEmpresa?.trim() && clienteElegivelPdf(e))
        .map((e) => {
          const linhas = linhasAplicacaoDoCliente(e, ocorrencias);
          return {
            id: String(e.id),
            nome: e.nomeEmpresa,
            responsavel: e.responsavel?.trim() || "",
            chaveTreinador: chaveTreinador(e.responsavel || ""),
            situacao: situacaoCliente(e),
            ensinados: linhas.filter((l) => l.realizado).length,
            linhas,
          };
        })
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [empresas, ocorrencias],
  );
  // Uma opção por treinador, exibida com o nome mais completo encontrado nos cadastros.
  const treinadores = useMemo(() => {
    const porChave = new Map<string, string>();
    clientes.forEach((c) => {
      if (!c.chaveTreinador) return;
      const atual = porChave.get(c.chaveTreinador);
      if (!atual || c.responsavel.length > atual.length) porChave.set(c.chaveTreinador, c.responsavel);
    });
    return [...porChave.entries()]
      .map(([chave, nome]) => ({ chave, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [clientes]);
  const [filtroMarcacao, setFiltroMarcacao] = useState<FiltroMarcacao>("todos");

  const termo = normalizar(busca);
  // Busca, treinador e "com temas" valem para as três abas; a aba separa marcados e desmarcados.
  const filtrados = clientes.filter(
    (c) =>
      (!termo || normalizar(c.nome).includes(termo)) &&
      (!treinador || c.chaveTreinador === treinador) &&
      (!somenteComTemas || c.ensinados > 0 || selecionados.has(c.id)),
  );
  const contagem = {
    todos: filtrados.length,
    marcados: filtrados.filter((c) => selecionados.has(c.id)).length,
    desmarcados: filtrados.filter((c) => !selecionados.has(c.id)).length,
  };
  const visiveis = filtrados.filter((c) =>
    filtroMarcacao === "todos" ? true : filtroMarcacao === "marcados" ? selecionados.has(c.id) : !selecionados.has(c.id),
  );
  const todosVisiveisMarcados = visiveis.length > 0 && visiveis.every((c) => selecionados.has(c.id));

  const alternar = (id: string) =>
    setSelecionados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  const alternarVisiveis = () =>
    setSelecionados((atual) => {
      const novo = new Set(atual);
      visiveis.forEach((c) => (todosVisiveisMarcados ? novo.delete(c.id) : novo.add(c.id)));
      return novo;
    });

  const escolhidos = clientes.filter((c) => selecionados.has(c.id));

  return (
    <dialog
      ref={dialogRef}
      className="pdf-clientes-dialog"
      aria-labelledby={tituloId}
      onCancel={(e) => {
        e.preventDefault();
        if (!gerando) onCancelar();
      }}
    >
      <form
        className="pdf-clientes-conteudo"
        onSubmit={(e) => {
          e.preventDefault();
          if (escolhidos.length && !gerando) onGerar(escolhidos.map((c) => ({ nomeEmpresa: c.nome, linhas: c.linhas })));
        }}
      >
        <header className="pdf-clientes-cabecalho">
          <h3 id={tituloId}>PDF da aplicação dos temas</h3>
          <button type="button" className="templates-modal-close" aria-label="Fechar" onClick={onCancelar} disabled={gerando}>
            ×
          </button>
        </header>
        <p className="pdf-clientes-ajuda">
          Escolha um ou mais clientes em acompanhamento, suspensos ou concluídos (clientes Ongoing e
          cancelados não entram). Cada cliente sai em página própria com o resumo, a tabela D-N e o
          gráfico; com vários, o PDF começa com um quadro comparativo.
        </p>

        <div className="pdf-clientes-filtros">
          <label className="pdf-clientes-busca">
            <Search size={15} aria-hidden="true" />
            <span className="pdf-clientes-sr">Buscar cliente</span>
            <input ref={buscaRef} type="search" placeholder="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
          <label>
            <span className="pdf-clientes-sr">Filtrar por treinador</span>
            <select value={treinador} onChange={(e) => setTreinador(e.target.value)}>
              <option value="">Todos os treinadores</option>
              {treinadores.map((t) => (
                <option key={t.chave} value={t.chave}>{t.nome}</option>
              ))}
            </select>
          </label>
          <label className="pdf-clientes-check">
            <input type="checkbox" checked={somenteComTemas} onChange={(e) => setSomenteComTemas(e.target.checked)} />
            Só clientes com temas ensinados
          </label>
        </div>

        <div className="pdf-clientes-abas" role="group" aria-label="Mostrar clientes">
          {([
            ["todos", "Todos"],
            ["marcados", "Marcados"],
            ["desmarcados", "Desmarcados"],
          ] as const).map(([valor, rotulo]) => (
            <button
              type="button"
              key={valor}
              aria-pressed={filtroMarcacao === valor}
              onClick={() => setFiltroMarcacao(valor)}
            >
              {rotulo} <span>{contagem[valor]}</span>
            </button>
          ))}
        </div>

        <div className="pdf-clientes-barra">
          <button type="button" onClick={alternarVisiveis} disabled={!visiveis.length}>
            {todosVisiveisMarcados ? "Desmarcar os listados" : `Marcar os listados (${visiveis.length})`}
          </button>
          {selecionados.size > 0 && (
            <button type="button" onClick={() => setSelecionados(new Set())}>Limpar seleção</button>
          )}
        </div>

        <ul className="pdf-clientes-lista" aria-label="Clientes">
          {visiveis.length === 0 ? (
            <li className="pdf-clientes-vazio">
              {filtroMarcacao === "marcados"
                ? "Nenhum cliente marcado com esses filtros."
                : filtroMarcacao === "desmarcados"
                  ? "Todos os clientes listados já estão marcados."
                  : "Nenhum cliente encontrado com esses filtros."}
            </li>
          ) : (
            visiveis.map((c) => (
              <li key={c.id}>
                <label className={selecionados.has(c.id) ? "selecionado" : ""}>
                  <input type="checkbox" checked={selecionados.has(c.id)} onChange={() => alternar(c.id)} />
                  <span className="pdf-clientes-nome">{c.nome}</span>
                  <span className="pdf-clientes-info">
                    {[c.responsavel, c.situacao, `${c.ensinados} ${c.ensinados === 1 ? "tema ensinado" : "temas ensinados"}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </label>
              </li>
            ))
          )}
        </ul>

        <footer className="pdf-clientes-rodape">
          <span role="status">
            {escolhidos.length === 0
              ? "Nenhum cliente selecionado"
              : `${escolhidos.length} ${escolhidos.length === 1 ? "cliente selecionado" : "clientes selecionados"}`}
          </span>
          <div>
            <button type="button" className="btn-secondary" onClick={onCancelar} disabled={gerando}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={!escolhidos.length || gerando}>
              <FileDown size={16} aria-hidden="true" /> {gerando ? "Gerando…" : "Gerar PDF"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
