import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, CalendarDays, Clock, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  descreverQuando,
  escolherMensagemAutomatica,
  INTERVALO_MAXIMO_HORAS,
  INTERVALO_MINIMO_HORAS,
  INTERVALO_PADRAO_HORAS,
  lerMensagemAutomatica,
  MAXIMO_PERIODOS_DATAS,
  NOMES_DIAS_SEMANA,
  ROTULOS_TIPO,
  SIGLAS_DIAS_SEMANA,
  TAMANHO_MAXIMO_NOME_MENSAGEM_AUTOMATICA,
  TAMANHO_MAXIMO_TEXTO_MENSAGEM_AUTOMATICA,
  type DadosMensagemAutomatica,
  type DiaSemana,
  type ErrosMensagemAutomatica,
  type MensagemAutomatica,
  type TipoQuandoEnviar,
} from "../../../../server/src/domain/mensagensAutomaticas";
import {
  atualizarMensagemAutomatica,
  criarMensagemAutomatica,
  excluirMensagemAutomatica,
  listarMensagensAutomaticas,
} from "../../services/mensagensAutomaticas";
import { FeriadosCalendario } from "./FeriadosCalendario";

interface Props {
  onFechar: () => void;
}

interface Formulario {
  nome: string;
  texto: string;
  ativa: boolean;
  intervaloHoras: string;
  tipo: TipoQuandoEnviar;
  /** Um por dia da semana (0 = domingo). */
  expediente: { atende: boolean; inicio: string; fim: string }[];
  feriadosSemAtendimento: boolean;
  dias: boolean[];
  diaTodo: boolean;
  horaInicio: string;
  horaFim: string;
  periodos: { chave: number; inicio: string; fim: string }[];
  repetirTodoAno: boolean;
}

let proximaChave = 1;
const novoPeriodo = (inicio = "", fim = "") => ({ chave: proximaChave++, inicio, fim });

function formularioVazio(): Formulario {
  return {
    nome: "",
    texto: "",
    ativa: true,
    intervaloHoras: String(INTERVALO_PADRAO_HORAS),
    tipo: "fora_expediente",
    expediente: Array.from({ length: 7 }, (_, dia) => ({ atende: dia >= 1 && dia <= 5, inicio: "08:00", fim: "18:00" })),
    feriadosSemAtendimento: true,
    dias: Array(7).fill(false),
    diaTodo: true,
    horaInicio: "08:00",
    horaFim: "18:00",
    periodos: [novoPeriodo()],
    repetirTodoAno: false,
  };
}

function formularioDe(m: MensagemAutomatica): Formulario {
  const base = formularioVazio();
  const form: Formulario = { ...base, nome: m.nome, texto: m.texto, ativa: m.ativa, intervaloHoras: String(m.intervaloHoras), tipo: m.quando.tipo };
  const q = m.quando;
  if (q.tipo === "fora_expediente") {
    form.expediente = q.expediente.map((j, dia) => (j ? { atende: true, inicio: j.inicio, fim: j.fim } : { ...base.expediente[dia], atende: false }));
    form.feriadosSemAtendimento = q.feriadosSemAtendimento === true;
  } else {
    form.diaTodo = !q.horario;
    if (q.horario) {
      form.horaInicio = q.horario.inicio;
      form.horaFim = q.horario.fim;
    }
    if (q.tipo === "dias_semana") form.dias = base.dias.map((_, dia) => q.dias.includes(dia as DiaSemana));
    else {
      form.periodos = q.periodos.map((p) => novoPeriodo(p.inicio, p.fim === p.inicio ? "" : p.fim));
      form.repetirTodoAno = q.repetirTodoAno;
    }
  }
  return form;
}

/** O que vai para o servidor (que confere tudo de novo). */
function dadosDe(form: Formulario): unknown {
  const horario = form.diaTodo ? null : { inicio: form.horaInicio, fim: form.horaFim };
  const quando =
    form.tipo === "fora_expediente"
      ? {
        tipo: form.tipo,
        expediente: form.expediente.map((d) => (d.atende ? { inicio: d.inicio, fim: d.fim } : null)),
        feriadosSemAtendimento: form.feriadosSemAtendimento,
      }
      : form.tipo === "dias_semana"
        ? { tipo: form.tipo, dias: form.dias.flatMap((marcado, dia) => (marcado ? [dia] : [])), horario }
        : { tipo: form.tipo, periodos: form.periodos.map((p) => ({ inicio: p.inicio, fim: p.fim || p.inicio })), repetirTodoAno: form.repetirTodoAno, horario };
  return { nome: form.nome, texto: form.texto, ativa: form.ativa, intervaloHoras: Number(form.intervaloHoras), quando };
}

const DESCRICOES_TIPO: Record<TipoQuandoEnviar, string> = {
  fora_expediente: "Quando o contato escrever fora do horário de atendimento (e, se quiser, nos feriados).",
  dias_semana: "Em dias da semana escolhidos (o dia todo ou num horário).",
  datas: "Em feriados e datas avulsas, com opção de repetir todo ano.",
};

/**
 * Mensagens automáticas do WhatsApp (master e treinador): respostas que o Radar envia
 * sozinho quando um contato escreve fora do expediente, em feriados etc.
 */
export function MensagensAutomaticasModal({ onFechar }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const novaRef = useRef<HTMLButtonElement>(null);
  const tituloId = useId();
  const prefixo = useId();

  const [mensagens, setMensagens] = useState<MensagemAutomatica[] | null>(null);
  const [envioBloqueado, setEnvioBloqueado] = useState(false);
  const [hojeFeriado, setHojeFeriado] = useState(false);
  const [vendoFeriados, setVendoFeriados] = useState(false);
  const [feriadosOcupado, setFeriadosOcupado] = useState(false);
  const feriadosRef = useRef<HTMLButtonElement>(null);
  /** Hora do carregamento, para marcar qual mensagem vale agora. */
  const [carregadaEm, setCarregadaEm] = useState<number | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [aviso, setAviso] = useState("");
  const [alternando, setAlternando] = useState<string | null>(null);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  const [editando, setEditando] = useState<MensagemAutomatica | "nova" | null>(null);
  const [form, setForm] = useState<Formulario>(formularioVazio);
  const [tentouSalvar, setTentouSalvar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroSalvar, setErroSalvar] = useState("");

  const carregar = useCallback(async () => {
    setErroCarga("");
    try {
      const lista = await listarMensagensAutomaticas();
      setMensagens(lista.mensagens);
      setEnvioBloqueado(lista.envioBloqueado);
      setHojeFeriado(lista.hojeFeriado);
      setCarregadaEm(Date.now());
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : "Não foi possível carregar as mensagens automáticas.");
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focoAnterior = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    tituloRef.current?.focus();
    void carregar();
    return () => {
      focoAnterior?.focus?.();
    };
  }, [carregar]);

  useEffect(() => {
    if (editando) nomeRef.current?.focus();
  }, [editando]);

  const valendoAgora = useMemo(
    () => (mensagens && carregadaEm !== null ? escolherMensagemAutomatica(mensagens, carregadaEm, hojeFeriado) : null),
    [mensagens, carregadaEm, hojeFeriado],
  );
  const validacao = useMemo(() => lerMensagemAutomatica(dadosDe(form)), [form]);
  const erros: ErrosMensagemAutomatica = tentouSalvar ? validacao.erros : {};

  function abrirFormulario(alvo: MensagemAutomatica | "nova") {
    setForm(alvo === "nova" ? formularioVazio() : formularioDe(alvo));
    setTentouSalvar(false);
    setErroSalvar("");
    setAviso("");
    setErroAcao("");
    setConfirmandoExclusao(null);
    setEditando(alvo);
  }

  function abrirFeriados() {
    setAviso("");
    setErroAcao("");
    setConfirmandoExclusao(null);
    setVendoFeriados(true);
    requestAnimationFrame(() => tituloRef.current?.focus());
  }

  function fecharFeriados() {
    if (feriadosOcupado) return;
    setVendoFeriados(false);
    // O calendário pode ter mudado o "valendo agora" (hoje passou a ser ou deixou de ser feriado).
    void carregar();
    requestAnimationFrame(() => feriadosRef.current?.focus());
  }

  function voltarParaLista() {
    if (salvando) return;
    setEditando(null);
    requestAnimationFrame(() => novaRef.current?.focus());
  }

  async function salvar() {
    if (salvando) return;
    setTentouSalvar(true);
    if (!validacao.dados) return;
    setSalvando(true);
    setErroSalvar("");
    try {
      const salva = editando && editando !== "nova"
        ? await atualizarMensagemAutomatica(editando.id, validacao.dados)
        : await criarMensagemAutomatica(validacao.dados);
      setMensagens((atual) => {
        const lista = atual ?? [];
        return lista.some((m) => m.id === salva.id) ? lista.map((m) => (m.id === salva.id ? salva : m)) : [...lista, salva];
      });
      setAviso(`"${salva.nome}" foi salva.`);
      setEditando(null);
      requestAnimationFrame(() => novaRef.current?.focus());
    } catch (e) {
      // Os dados continuam no formulário para corrigir e tentar de novo.
      setErroSalvar(e instanceof Error ? e.message : "Não foi possível salvar a mensagem automática.");
    } finally {
      setSalvando(false);
    }
  }

  async function alternarAtiva(m: MensagemAutomatica) {
    if (alternando) return;
    setAlternando(m.id);
    setErroAcao("");
    setAviso("");
    try {
      const { nome, texto, intervaloHoras, quando } = m;
      const dados: DadosMensagemAutomatica = { nome, texto, intervaloHoras, quando, ativa: !m.ativa };
      const salva = await atualizarMensagemAutomatica(m.id, dados);
      setMensagens((atual) => (atual ?? []).map((x) => (x.id === salva.id ? salva : x)));
      setAviso(`"${salva.nome}" ${salva.ativa ? "foi ativada" : "foi desativada"}.`);
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : "Não foi possível alterar a mensagem.");
    } finally {
      setAlternando(null);
    }
  }

  async function excluir(m: MensagemAutomatica) {
    if (excluindo) return;
    setExcluindo(true);
    setErroAcao("");
    try {
      await excluirMensagemAutomatica(m.id);
      setMensagens((atual) => (atual ?? []).filter((x) => x.id !== m.id));
      setAviso(`"${m.nome}" foi excluída.`);
      setConfirmandoExclusao(null);
      requestAnimationFrame(() => novaRef.current?.focus());
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : "Não foi possível excluir a mensagem.");
    } finally {
      setExcluindo(false);
    }
  }

  const atualizar = (parcial: Partial<Formulario>) => setForm((atual) => ({ ...atual, ...parcial }));
  const id = (sufixo: string) => `${prefixo}-${sufixo}`;
  const ocupado = salvando || excluindo || !!alternando || feriadosOcupado;

  return (
    <dialog
      ref={dialogRef}
      className="conversas-modal conversas-modal-automaticas"
      aria-labelledby={tituloId}
      onCancel={(e) => {
        e.preventDefault();
        if (editando) voltarParaLista();
        else if (vendoFeriados) fecharFeriados();
        else if (!ocupado) onFechar();
      }}
    >
      <div className="conversas-modal-conteudo">
        <div className="automaticas-topo">
          <h2 id={tituloId} ref={tituloRef} tabIndex={-1} className="conversas-modal-titulo">
            {editando === "nova" ? "Nova mensagem automática" : editando ? "Editar mensagem automática" : vendoFeriados ? "Feriados" : "Mensagens automáticas"}
          </h2>
          <button type="button" className="conversas-botao-icone" onClick={onFechar} disabled={salvando || feriadosOcupado} aria-label="Fechar mensagens automáticas">
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {vendoFeriados ? (
          <>
            <FeriadosCalendario onOcupado={setFeriadosOcupado} />
            <div className="conversas-modal-acoes">
              <button type="button" className="conversas-botao-secundario" onClick={fecharFeriados} disabled={feriadosOcupado}>
                <ArrowLeft size={14} aria-hidden="true" /> Voltar às mensagens
              </button>
            </div>
          </>
        ) : !editando ? (
          <>
            <p className="conversas-modal-descricao">
              O Radar responde sozinho quando um contato escreve no momento escolhido. Cada contato recebe a mesma
              mensagem no máximo uma vez por intervalo, e nada é enviado se alguém da equipe respondeu a conversa nos
              últimos 30 minutos. Se mais de uma valer ao mesmo tempo, sai só uma: datas específicas, depois dias da
              semana, depois fora do expediente.
            </p>
            {envioBloqueado && (
              <p className="automaticas-alerta" role="status">
                Neste servidor os envios automáticos estão bloqueados: as mensagens ficam salvas, mas não são enviadas.
              </p>
            )}
            <div className="automaticas-barra">
              <button ref={novaRef} type="button" className="conversas-botao-primario" onClick={() => abrirFormulario("nova")} disabled={!mensagens || ocupado}>
                <Plus size={15} aria-hidden="true" /> Nova mensagem
              </button>
              <button ref={feriadosRef} type="button" className="conversas-botao-secundario" onClick={abrirFeriados} disabled={ocupado}>
                <CalendarDays size={15} aria-hidden="true" /> Feriados
              </button>
            </div>
            <p className="sr-only" role="status" aria-live="polite">{aviso}</p>
            {aviso && <p className="automaticas-sucesso" aria-hidden="true">{aviso}</p>}
            {erroAcao && <p className="conversas-modal-erro" role="alert">{erroAcao}</p>}

            {erroCarga ? (
              <div className="automaticas-vazio" role="alert">
                <p>{erroCarga}</p>
                <button type="button" className="conversas-botao-secundario" onClick={() => void carregar()}>Tentar de novo</button>
              </div>
            ) : !mensagens ? (
              <p className="conversas-modal-vazio" role="status">Carregando mensagens automáticas…</p>
            ) : mensagens.length === 0 ? (
              <div className="automaticas-vazio">
                <p>Nenhuma mensagem automática ainda.</p>
                <p className="conversas-modal-ajuda">Comece, por exemplo, por uma resposta para quem escreve fora do expediente.</p>
              </div>
            ) : (
              <ul className="automaticas-lista">
                {mensagens.map((m) => {
                  const ativaId = id(`ativa-${m.id}`);
                  return (
                    <li key={m.id} className={`automaticas-item${m.ativa ? "" : " inativa"}`}>
                      <div className="automaticas-item-topo">
                        <h3 className="automaticas-item-nome">{m.nome}</h3>
                        <span className={`automaticas-selo${m.ativa ? " ativa" : ""}`}>{m.ativa ? "Ativa" : "Desativada"}</span>
                        {valendoAgora?.id === m.id && <span className="automaticas-selo agora">Valendo agora</span>}
                      </div>
                      <p className="automaticas-item-quando">
                        {m.quando.tipo === "datas" ? <CalendarDays size={14} aria-hidden="true" /> : <Clock size={14} aria-hidden="true" />}
                        <span><strong>{ROTULOS_TIPO[m.quando.tipo]}:</strong> {descreverQuando(m.quando)}</span>
                      </p>
                      <p className="automaticas-item-texto">{m.texto}</p>
                      <p className="conversas-modal-ajuda">
                        Uma vez a cada {m.intervaloHoras} h por contato
                        {m.atualizadaPorNome ? ` · alterada por ${m.atualizadaPorNome}` : ""}
                      </p>
                      {confirmandoExclusao === m.id ? (
                        <div className="automaticas-confirmar" role="group" aria-label={`Confirmar exclusão de ${m.nome}`}>
                          <p>Excluir "{m.nome}"? Os clientes deixam de receber esta resposta. Não dá para desfazer.</p>
                          <div className="automaticas-acoes">
                            <button type="button" className="conversas-botao-secundario" onClick={() => setConfirmandoExclusao(null)} disabled={excluindo}>
                              Cancelar
                            </button>
                            <button type="button" className="conversas-botao-secundario materiais-perigo" onClick={() => void excluir(m)} disabled={excluindo}>
                              {excluindo ? "Excluindo…" : "Excluir mensagem"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="automaticas-acoes">
                          <label htmlFor={ativaId} className="automaticas-interruptor">
                            <input
                              id={ativaId}
                              type="checkbox"
                              checked={m.ativa}
                              disabled={ocupado}
                              onChange={() => void alternarAtiva(m)}
                            />
                            {alternando === m.id ? "Salvando…" : "Ativa"}
                          </label>
                          <button type="button" className="conversas-botao-secundario" onClick={() => abrirFormulario(m)} disabled={ocupado} aria-label={`Editar ${m.nome}`}>
                            <Pencil size={14} aria-hidden="true" /> Editar
                          </button>
                          <button type="button" className="conversas-botao-secundario" onClick={() => setConfirmandoExclusao(m.id)} disabled={ocupado} aria-label={`Excluir ${m.nome}`}>
                            <Trash2 size={14} aria-hidden="true" /> Excluir
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="conversas-modal-acoes">
              <button type="button" className="conversas-botao-secundario" onClick={onFechar} disabled={ocupado}>Fechar</button>
            </div>
          </>
        ) : (
          <form
            className="automaticas-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void salvar();
            }}
          >
            <label htmlFor={id("nome")} className="conversas-modal-label">Nome (só a equipe vê)</label>
            <input
              ref={nomeRef}
              id={id("nome")}
              className="conversas-modal-input"
              value={form.nome}
              maxLength={TAMANHO_MAXIMO_NOME_MENSAGEM_AUTOMATICA}
              placeholder="Ex.: Fora do expediente"
              autoComplete="off"
              onChange={(e) => atualizar({ nome: e.target.value })}
              aria-invalid={!!erros.nome}
              aria-describedby={erros.nome ? id("erro-nome") : undefined}
            />
            {erros.nome && <p id={id("erro-nome")} className="conversas-modal-erro">{erros.nome}</p>}

            <label htmlFor={id("texto")} className="conversas-modal-label">Mensagem que o cliente recebe</label>
            <textarea
              id={id("texto")}
              className="conversas-modal-input automaticas-texto"
              value={form.texto}
              rows={4}
              maxLength={TAMANHO_MAXIMO_TEXTO_MENSAGEM_AUTOMATICA}
              placeholder="Ex.: Olá! Nosso atendimento é de segunda a sexta, das 8h às 18h. Respondemos assim que voltarmos."
              onChange={(e) => atualizar({ texto: e.target.value })}
              aria-invalid={!!erros.texto}
              aria-describedby={`${id("contador")}${erros.texto ? ` ${id("erro-texto")}` : ""}`}
            />
            <p id={id("contador")} className="conversas-modal-ajuda">
              {form.texto.length}/{TAMANHO_MAXIMO_TEXTO_MENSAGEM_AUTOMATICA} caracteres. Sai sem o nome de quem atende,
              como no WhatsApp (use *negrito* e _itálico_ se quiser).
            </p>
            {erros.texto && <p id={id("erro-texto")} className="conversas-modal-erro">{erros.texto}</p>}

            <fieldset className="automaticas-grupo">
              <legend className="conversas-modal-label">Quando enviar</legend>
              {(Object.keys(ROTULOS_TIPO) as TipoQuandoEnviar[]).map((tipo) => (
                <label key={tipo} className={`automaticas-tipo${form.tipo === tipo ? " selecionado" : ""}`}>
                  <input type="radio" name={id("tipo")} value={tipo} checked={form.tipo === tipo} onChange={() => atualizar({ tipo })} />
                  <span>
                    <strong>{ROTULOS_TIPO[tipo]}</strong>
                    <small>{DESCRICOES_TIPO[tipo]}</small>
                  </span>
                </label>
              ))}
            </fieldset>

            {form.tipo === "fora_expediente" && (
              <fieldset className="automaticas-grupo">
                <legend className="conversas-modal-label">Horário de atendimento</legend>
                <p className="conversas-modal-ajuda">A mensagem sai fora desses horários. Dia sem atendimento conta o dia todo.</p>
                <div className="automaticas-expediente">
                  {form.expediente.map((dia, indice) => (
                    <div key={indice} className="automaticas-expediente-dia">
                      <label className="automaticas-check">
                        <input
                          type="checkbox"
                          checked={dia.atende}
                          onChange={(e) => atualizar({ expediente: form.expediente.map((d, i) => (i === indice ? { ...d, atende: e.target.checked } : d)) })}
                        />
                        {NOMES_DIAS_SEMANA[indice]}
                      </label>
                      {dia.atende ? (
                        <span className="automaticas-horas">
                          <input
                            type="time"
                            className="conversas-modal-input"
                            value={dia.inicio}
                            aria-label={`${NOMES_DIAS_SEMANA[indice]}: início do atendimento`}
                            onChange={(e) => atualizar({ expediente: form.expediente.map((d, i) => (i === indice ? { ...d, inicio: e.target.value } : d)) })}
                          />
                          <span aria-hidden="true">às</span>
                          <input
                            type="time"
                            className="conversas-modal-input"
                            value={dia.fim}
                            aria-label={`${NOMES_DIAS_SEMANA[indice]}: fim do atendimento`}
                            onChange={(e) => atualizar({ expediente: form.expediente.map((d, i) => (i === indice ? { ...d, fim: e.target.value } : d)) })}
                          />
                        </span>
                      ) : (
                        <span className="automaticas-sem-expediente">Sem atendimento</span>
                      )}
                    </div>
                  ))}
                </div>
                <label className="automaticas-check">
                  <input
                    type="checkbox"
                    checked={form.feriadosSemAtendimento}
                    onChange={(e) => atualizar({ feriadosSemAtendimento: e.target.checked })}
                  />
                  Feriados contam como dia sem atendimento (a mensagem sai o dia todo)
                </label>
                <p className="conversas-modal-ajuda">
                  Os feriados nacionais já vêm no calendário; os estaduais, municipais e recessos ficam em
                  <strong> Feriados</strong>, na lista de mensagens.
                </p>
              </fieldset>
            )}

            {form.tipo === "dias_semana" && (
              <fieldset className="automaticas-grupo">
                <legend className="conversas-modal-label">Dias da semana</legend>
                <div className="automaticas-dias">
                  {SIGLAS_DIAS_SEMANA.map((sigla, dia) => (
                    <label key={sigla} className={`automaticas-dia${form.dias[dia] ? " marcado" : ""}`} title={NOMES_DIAS_SEMANA[dia]}>
                      <input
                        type="checkbox"
                        checked={form.dias[dia]}
                        aria-label={NOMES_DIAS_SEMANA[dia]}
                        onChange={(e) => atualizar({ dias: form.dias.map((v, i) => (i === dia ? e.target.checked : v)) })}
                      />
                      <span aria-hidden="true">{sigla}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {form.tipo === "datas" && (
              <fieldset className="automaticas-grupo">
                <legend className="conversas-modal-label">Datas</legend>
                <p className="conversas-modal-ajuda">Para um dia só, deixe o "até" em branco. Use um período para recessos.</p>
                <ul className="automaticas-periodos">
                  {form.periodos.map((p, indice) => (
                    <li key={p.chave} className="automaticas-periodo">
                      <input
                        type="date"
                        className="conversas-modal-input"
                        value={p.inicio}
                        aria-label={`Data ${indice + 1}`}
                        onChange={(e) => atualizar({ periodos: form.periodos.map((x) => (x.chave === p.chave ? { ...x, inicio: e.target.value } : x)) })}
                      />
                      <span aria-hidden="true">até</span>
                      <input
                        type="date"
                        className="conversas-modal-input"
                        value={p.fim}
                        aria-label={`Data ${indice + 1}: até (opcional)`}
                        onChange={(e) => atualizar({ periodos: form.periodos.map((x) => (x.chave === p.chave ? { ...x, fim: e.target.value } : x)) })}
                      />
                      <button
                        type="button"
                        className="conversas-botao-icone"
                        onClick={() => atualizar({ periodos: form.periodos.filter((x) => x.chave !== p.chave) })}
                        disabled={form.periodos.length === 1}
                        aria-label={`Remover data ${indice + 1}`}
                        title="Remover data"
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="automaticas-barra">
                  <button
                    type="button"
                    className="conversas-botao-secundario"
                    onClick={() => atualizar({ periodos: [...form.periodos, novoPeriodo()] })}
                    disabled={form.periodos.length >= MAXIMO_PERIODOS_DATAS}
                  >
                    <Plus size={14} aria-hidden="true" /> Adicionar data
                  </button>
                  <label className="automaticas-check">
                    <input type="checkbox" checked={form.repetirTodoAno} onChange={(e) => atualizar({ repetirTodoAno: e.target.checked })} />
                    Repetir todo ano (feriados fixos)
                  </label>
                </div>
              </fieldset>
            )}

            {form.tipo !== "fora_expediente" && (
              <fieldset className="automaticas-grupo">
                <legend className="conversas-modal-label">Horário</legend>
                <label className="automaticas-check">
                  <input type="checkbox" checked={form.diaTodo} onChange={(e) => atualizar({ diaTodo: e.target.checked })} />
                  O dia todo
                </label>
                {!form.diaTodo && (
                  <span className="automaticas-horas">
                    <input type="time" className="conversas-modal-input" value={form.horaInicio} aria-label="Início" onChange={(e) => atualizar({ horaInicio: e.target.value })} />
                    <span aria-hidden="true">às</span>
                    <input type="time" className="conversas-modal-input" value={form.horaFim} aria-label="Fim" onChange={(e) => atualizar({ horaFim: e.target.value })} />
                  </span>
                )}
              </fieldset>
            )}
            {erros.quando && <p className="conversas-modal-erro" role="alert">{erros.quando}</p>}

            <label htmlFor={id("intervalo")} className="conversas-modal-label">Enviar ao mesmo contato no máximo uma vez a cada (horas)</label>
            <input
              id={id("intervalo")}
              type="number"
              inputMode="numeric"
              min={INTERVALO_MINIMO_HORAS}
              max={INTERVALO_MAXIMO_HORAS}
              className="conversas-modal-input automaticas-intervalo"
              value={form.intervaloHoras}
              onChange={(e) => atualizar({ intervaloHoras: e.target.value })}
              aria-invalid={!!erros.intervaloHoras}
              aria-describedby={erros.intervaloHoras ? id("erro-intervalo") : undefined}
            />
            {erros.intervaloHoras && <p id={id("erro-intervalo")} className="conversas-modal-erro">{erros.intervaloHoras}</p>}

            <label className="automaticas-check">
              <input type="checkbox" checked={form.ativa} onChange={(e) => atualizar({ ativa: e.target.checked })} />
              Ativa (desmarque para guardar sem enviar)
            </label>

            {erroSalvar && <p className="conversas-modal-erro" role="alert">{erroSalvar}</p>}
            {tentouSalvar && !validacao.dados && !erroSalvar && (
              <p className="conversas-modal-erro" role="alert">Confira os campos destacados acima.</p>
            )}

            <div className="conversas-modal-acoes">
              <button type="button" className="conversas-botao-secundario" onClick={voltarParaLista} disabled={salvando}>Cancelar</button>
              <button type="submit" className="conversas-botao-primario" disabled={salvando}>
                {salvando ? "Salvando…" : "Salvar mensagem"}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
