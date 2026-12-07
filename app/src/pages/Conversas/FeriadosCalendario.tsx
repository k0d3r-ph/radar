import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import {
  ANO_MAXIMO_FERIADOS,
  ANO_MINIMO_FERIADOS,
  lerAjusteNacional,
  lerFeriadoProprio,
  TAMANHO_MAXIMO_NOME_FERIADO,
  type ErrosFeriado,
  type FeriadoDoAno,
} from "../../../../server/src/domain/feriados";
import { SIGLAS_DIAS_SEMANA } from "../../../../server/src/domain/mensagensAutomaticas";
import {
  atualizarFeriado,
  criarFeriado,
  editarFeriadoNacional,
  excluirFeriado,
  excluirFeriadoNacional,
  listarFeriados,
  restaurarFeriadoNacional,
  type FeriadosDoAno,
} from "../../services/mensagensAutomaticas";

interface Props {
  /** Avisa o modal que há uma operação em andamento (não fechar no meio). */
  onOcupado: (ocupado: boolean) => void;
}

interface Edicao {
  nome: string;
  data: string;
  todoAno: boolean;
}

const anoAtual = () => Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(Date.now()));

function rotuloData(data: string): string {
  const [ano, mes, dia] = data.split("-").map(Number);
  const semana = SIGLAS_DIAS_SEMANA[new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()];
  return `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")} · ${semana}`;
}

function rotuloOrigem(f: FeriadoDoAno): string {
  if (f.origem === "nacional") return f.alterado ? "Automático · alterado" : "Automático";
  return f.todoAno ? "Próprio · todo ano" : "Próprio";
}

/**
 * Calendário de feriados das mensagens automáticas: os nacionais vêm calculados pelo Radar;
 * a equipe inclui os próprios (estaduais, municipais, recessos) e ajusta ou exclui os nacionais.
 */
export function FeriadosCalendario({ onOcupado }: Props) {
  const prefixo = useId();
  const id = (sufixo: string) => `${prefixo}-${sufixo}`;
  const nomeNovoRef = useRef<HTMLInputElement>(null);

  const [ano, setAno] = useState(anoAtual);
  const [calendario, setCalendario] = useState<FeriadosDoAno | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupadoLocal] = useState(false);

  const [novo, setNovo] = useState<Edicao>({ nome: "", data: "", todoAno: true });
  const [tentouNovo, setTentouNovo] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [edicao, setEdicao] = useState<Edicao>({ nome: "", data: "", todoAno: false });
  const [tentouEdicao, setTentouEdicao] = useState(false);
  const [confirmando, setConfirmando] = useState<string | null>(null);

  const setOcupado = useCallback((valor: boolean) => {
    setOcupadoLocal(valor);
    onOcupado(valor);
  }, [onOcupado]);

  const carregar = useCallback(async (alvo: number) => {
    setErroCarga("");
    setCalendario(null);
    try {
      setCalendario(await listarFeriados(alvo));
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : "Não foi possível carregar os feriados.");
    }
  }, []);

  useEffect(() => {
    // Ao trocar de ano, uma resposta atrasada do ano anterior é descartada.
    let atual = true;
    listarFeriados(ano)
      .then((resultado) => {
        if (atual) setCalendario(resultado);
      })
      .catch((e) => {
        if (atual) setErroCarga(e instanceof Error ? e.message : "Não foi possível carregar os feriados.");
      });
    return () => {
      atual = false;
    };
  }, [ano]);

  async function executar(acao: () => Promise<FeriadosDoAno>, sucesso: string): Promise<boolean> {
    if (ocupado) return false;
    setOcupado(true);
    setErroAcao("");
    setAviso("");
    try {
      const atualizado = await acao();
      // A ação pode ter sido em outro ano (ex.: feriado próprio de outra data): mostra o ano que está aberto.
      setCalendario(atualizado.ano === ano ? atualizado : await listarFeriados(ano));
      setAviso(sucesso);
      return true;
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : "Não foi possível alterar o calendário.");
      return false;
    } finally {
      setOcupado(false);
    }
  }

  const validacaoNovo = lerFeriadoProprio(novo);
  const errosNovo: ErrosFeriado = tentouNovo ? validacaoNovo.erros : {};

  async function adicionar() {
    setTentouNovo(true);
    if (!validacaoNovo.dados) return;
    const dados = validacaoNovo.dados;
    const ok = await executar(() => criarFeriado(dados), `"${dados.nome}" foi incluído.`);
    if (ok) {
      setNovo({ nome: "", data: "", todoAno: true });
      setTentouNovo(false);
      nomeNovoRef.current?.focus();
    }
  }

  function abrirEdicao(f: FeriadoDoAno) {
    setEditando(f.id);
    setConfirmando(null);
    setEdicao({ nome: f.nome, data: f.data, todoAno: f.todoAno });
    setTentouEdicao(false);
    setErroAcao("");
  }

  const feriadoEditado = calendario?.feriados.find((f) => f.id === editando) ?? null;
  const validacaoEdicao = feriadoEditado?.origem === "nacional" ? lerAjusteNacional(edicao, ano) : lerFeriadoProprio(edicao);
  const errosEdicao: ErrosFeriado = tentouEdicao ? validacaoEdicao.erros : {};

  async function salvarEdicao(f: FeriadoDoAno) {
    setTentouEdicao(true);
    if (!validacaoEdicao.dados) return;
    const { nome, data } = validacaoEdicao.dados;
    const ok = await executar(
      () => (f.origem === "nacional" && f.codigo
        ? editarFeriadoNacional(f.codigo, ano, { nome, data })
        : atualizarFeriado(f.id, { nome, data, todoAno: edicao.todoAno })),
      `"${nome}" foi salvo.`,
    );
    if (ok) setEditando(null);
  }

  async function excluir(f: FeriadoDoAno, todosAnos: boolean) {
    const ok = await executar(
      () => (f.origem === "nacional" && f.codigo ? excluirFeriadoNacional(f.codigo, ano, todosAnos) : excluirFeriado(f.id, ano)),
      `"${f.nome}" saiu do calendário${f.origem === "nacional" ? (todosAnos ? " em todos os anos" : ` de ${ano}`) : ""}.`,
    );
    if (ok) setConfirmando(null);
  }

  const mudarAno = (delta: number) => {
    setEditando(null);
    setConfirmando(null);
    setAviso("");
    setErroAcao("");
    setErroCarga("");
    setCalendario(null);
    setAno((atual) => Math.min(ANO_MAXIMO_FERIADOS, Math.max(ANO_MINIMO_FERIADOS, atual + delta)));
  };

  return (
    <div className="feriados">
      <p className="conversas-modal-descricao">
        Os feriados nacionais entram sozinhos, inclusive os de data móvel (Carnaval, Sexta-feira Santa, Corpus Christi).
        Inclua os estaduais, municipais e recessos da empresa. Valem para as mensagens de fora do expediente que
        contam feriados como dia sem atendimento.
      </p>

      <div className="feriados-ano" role="group" aria-label="Ano do calendário">
        <button type="button" className="conversas-botao-icone" onClick={() => mudarAno(-1)} disabled={ocupado || ano <= ANO_MINIMO_FERIADOS} aria-label="Ano anterior">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <strong aria-live="polite">{ano}</strong>
        <button type="button" className="conversas-botao-icone" onClick={() => mudarAno(1)} disabled={ocupado || ano >= ANO_MAXIMO_FERIADOS} aria-label="Próximo ano">
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>

      <form
        className="feriados-novo"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void adicionar();
        }}
      >
        <fieldset className="automaticas-grupo">
          <legend className="conversas-modal-label">Incluir feriado</legend>
          <div className="feriados-campos">
            <span className="feriados-campo">
              <label htmlFor={id("novo-nome")} className="sr-only">Nome do feriado</label>
              <input
                ref={nomeNovoRef}
                id={id("novo-nome")}
                className="conversas-modal-input"
                placeholder="Ex.: Aniversário da cidade"
                value={novo.nome}
                maxLength={TAMANHO_MAXIMO_NOME_FERIADO}
                autoComplete="off"
                onChange={(e) => setNovo({ ...novo, nome: e.target.value })}
                aria-invalid={!!errosNovo.nome}
                aria-describedby={errosNovo.nome ? id("novo-erro-nome") : undefined}
              />
            </span>
            <span className="feriados-campo feriados-campo-data">
              <label htmlFor={id("novo-data")} className="sr-only">Data do feriado</label>
              <input
                id={id("novo-data")}
                type="date"
                className="conversas-modal-input"
                value={novo.data}
                onChange={(e) => setNovo({ ...novo, data: e.target.value })}
                aria-invalid={!!errosNovo.data}
                aria-describedby={errosNovo.data ? id("novo-erro-data") : undefined}
              />
            </span>
          </div>
          {errosNovo.nome && <p id={id("novo-erro-nome")} className="conversas-modal-erro">{errosNovo.nome}</p>}
          {errosNovo.data && <p id={id("novo-erro-data")} className="conversas-modal-erro">{errosNovo.data}</p>}
          <div className="automaticas-barra">
            <label className="automaticas-check">
              <input type="checkbox" checked={novo.todoAno} onChange={(e) => setNovo({ ...novo, todoAno: e.target.checked })} />
              Repetir todo ano
            </label>
            <button type="submit" className="conversas-botao-primario" disabled={ocupado}>
              <Plus size={15} aria-hidden="true" /> Adicionar feriado
            </button>
          </div>
        </fieldset>
      </form>

      <p className="sr-only" role="status" aria-live="polite">{aviso}</p>
      {aviso && <p className="automaticas-sucesso" aria-hidden="true">{aviso}</p>}
      {erroAcao && <p className="conversas-modal-erro" role="alert">{erroAcao}</p>}

      {erroCarga ? (
        <div className="automaticas-vazio" role="alert">
          <p>{erroCarga}</p>
          <button type="button" className="conversas-botao-secundario" onClick={() => void carregar(ano)}>Tentar de novo</button>
        </div>
      ) : !calendario ? (
        <p className="conversas-modal-vazio" role="status">Carregando feriados de {ano}…</p>
      ) : (
        <>
          <h3 className="conversas-modal-label">Feriados de {ano} ({calendario.feriados.length})</h3>
          {calendario.feriados.length === 0 ? (
            <p className="automaticas-vazio">Nenhum feriado em {ano}.</p>
          ) : (
            <ul className="feriados-lista">
              {calendario.feriados.map((f) => (
                <li key={f.id} className="feriados-item">
                  {editando === f.id ? (
                    <form
                      className="feriados-edicao"
                      noValidate
                      onSubmit={(e) => {
                        e.preventDefault();
                        void salvarEdicao(f);
                      }}
                    >
                      <div className="feriados-campos">
                        <span className="feriados-campo">
                          <label htmlFor={id(`nome-${f.id}`)} className="sr-only">Nome do feriado</label>
                          <input
                            id={id(`nome-${f.id}`)}
                            className="conversas-modal-input"
                            value={edicao.nome}
                            maxLength={TAMANHO_MAXIMO_NOME_FERIADO}
                            autoFocus
                            onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                e.stopPropagation();
                                e.preventDefault();
                                setEditando(null);
                              }
                            }}
                            aria-invalid={!!errosEdicao.nome}
                          />
                        </span>
                        <span className="feriados-campo feriados-campo-data">
                          <label htmlFor={id(`data-${f.id}`)} className="sr-only">Data do feriado</label>
                          <input
                            id={id(`data-${f.id}`)}
                            type="date"
                            className="conversas-modal-input"
                            value={edicao.data}
                            onChange={(e) => setEdicao({ ...edicao, data: e.target.value })}
                            aria-invalid={!!errosEdicao.data}
                          />
                        </span>
                      </div>
                      {errosEdicao.nome && <p className="conversas-modal-erro">{errosEdicao.nome}</p>}
                      {errosEdicao.data && <p className="conversas-modal-erro">{errosEdicao.data}</p>}
                      <div className="automaticas-barra">
                        {f.origem === "proprio" ? (
                          <label className="automaticas-check">
                            <input type="checkbox" checked={edicao.todoAno} onChange={(e) => setEdicao({ ...edicao, todoAno: e.target.checked })} />
                            Repetir todo ano
                          </label>
                        ) : (
                          <span className="conversas-modal-ajuda">A mudança vale só para {ano}.</span>
                        )}
                        <span className="automaticas-acoes">
                          <button type="button" className="conversas-botao-secundario" onClick={() => setEditando(null)} disabled={ocupado}>Cancelar</button>
                          <button type="submit" className="conversas-botao-primario" disabled={ocupado}>{ocupado ? "Salvando…" : "Salvar"}</button>
                        </span>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="feriados-linha">
                        <span className="feriados-data">{rotuloData(f.data)}</span>
                        <span className="feriados-nome">{f.nome}</span>
                        <span className={`automaticas-selo${f.origem === "nacional" ? "" : " ativa"}`}>{rotuloOrigem(f)}</span>
                        {confirmando !== f.id && (
                          <span className="automaticas-acoes feriados-acoes">
                            <button type="button" className="conversas-botao-icone" onClick={() => abrirEdicao(f)} disabled={ocupado} aria-label={`Editar ${f.nome}`} title="Editar">
                              <Pencil size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="conversas-botao-icone"
                              onClick={() => {
                                setEditando(null);
                                setConfirmando(f.id);
                              }}
                              disabled={ocupado}
                              aria-label={`Excluir ${f.nome}`}
                              title="Excluir"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </span>
                        )}
                      </div>
                      {confirmando === f.id && (
                        <div className="automaticas-confirmar" role="group" aria-label={`Confirmar exclusão de ${f.nome}`}>
                          {f.origem === "nacional" ? (
                            <>
                              <p>Tirar "{f.nome}" do calendário? Nesse dia o expediente volta a valer. Dá para restaurar depois.</p>
                              <div className="automaticas-acoes">
                                <button type="button" className="conversas-botao-secundario" onClick={() => setConfirmando(null)} disabled={ocupado}>Cancelar</button>
                                <button type="button" className="conversas-botao-secundario materiais-perigo" onClick={() => void excluir(f, false)} disabled={ocupado}>Só em {ano}</button>
                                <button type="button" className="conversas-botao-secundario materiais-perigo" onClick={() => void excluir(f, true)} disabled={ocupado}>Em todos os anos</button>
                              </div>
                            </>
                          ) : (
                            <>
                              <p>
                                Excluir "{f.nome}"?{f.todoAno ? " Ele sai de todos os anos." : ""} Não dá para desfazer.
                              </p>
                              <div className="automaticas-acoes">
                                <button type="button" className="conversas-botao-secundario" onClick={() => setConfirmando(null)} disabled={ocupado}>Cancelar</button>
                                <button type="button" className="conversas-botao-secundario materiais-perigo" onClick={() => void excluir(f, false)} disabled={ocupado}>
                                  {ocupado ? "Excluindo…" : "Excluir feriado"}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}

          {calendario.ocultos.length > 0 && (
            <>
              <h3 className="conversas-modal-label">Feriados nacionais excluídos de {ano}</h3>
              <ul className="feriados-lista">
                {calendario.ocultos.map((o) => (
                  <li key={o.codigo} className="feriados-item feriados-oculto">
                    <div className="feriados-linha">
                      <span className="feriados-data">{rotuloData(o.data)}</span>
                      <span className="feriados-nome">{o.nome}</span>
                      <span className="automaticas-selo">{o.todosAnos ? "Excluído em todos os anos" : `Excluído em ${ano}`}</span>
                      <button
                        type="button"
                        className="conversas-botao-secundario"
                        onClick={() => void executar(() => restaurarFeriadoNacional(o.codigo, ano), `"${o.nome}" voltou ao calendário${o.todosAnos ? " em todos os anos" : ""}.`)}
                        disabled={ocupado}
                        aria-label={`Restaurar ${o.nome}${o.todosAnos ? " em todos os anos" : ""}`}
                      >
                        <RotateCcw size={14} aria-hidden="true" /> Restaurar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
