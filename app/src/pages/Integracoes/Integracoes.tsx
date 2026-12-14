import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Ban, Check, ChevronDown, Copy, Download, KeyRound, Pencil, Plug, RefreshCw, Send, ShieldCheck, Webhook,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { useConfirmacao } from "../../hooks/useConfirmacao";
import { copiarTexto } from "../../utils/clipboard";
import {
  criarChaveIntegracao, editarChaveIntegracao, listarChavesIntegracao, listarEntregasIntegracao, obterDocumentacaoIntegracoes,
  revogarChaveIntegracao, testarWebhookIntegracao, ESCOPOS_INTEGRACAO,
  type ChaveIntegracao, type DocumentacaoIntegracoes, type EndpointDocumentado, type EntregaWebhook, type EscopoIntegracao,
} from "../../services/integracoes";
import "./Integracoes.css";

const formatarData = (ms: number | null) =>
  ms ? new Date(ms).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

const json = (valor: unknown) => JSON.stringify(valor, null, 2);

function BotaoCopiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      className="integracoes-btn-copiar"
      aria-label={rotulo}
      title={rotulo}
      onClick={async () => {
        if (await copiarTexto(texto)) {
          setCopiado(true);
          setTimeout(() => setCopiado(false), 1500);
        } else toast.error("Não foi possível copiar. Selecione o texto e copie manualmente.");
      }}
    >
      {copiado ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      <span>{copiado ? "Copiado" : "Copiar"}</span>
    </button>
  );
}

function BlocoCodigo({ titulo, codigo }: { titulo: string; codigo: string }) {
  return (
    <div className="integracoes-codigo">
      <div className="integracoes-codigo-topo">
        <span>{titulo}</span>
        <BotaoCopiar texto={codigo} rotulo={`Copiar ${titulo.toLowerCase()}`} />
      </div>
      <pre tabIndex={0}><code>{codigo}</code></pre>
    </div>
  );
}

function TabelaChaveValor({ dados, cabecalho }: { dados: Record<string, string>; cabecalho: [string, string] }) {
  return (
    <div className="integracoes-tabela-wrap">
      <table className="integracoes-tabela">
        <thead><tr><th scope="col">{cabecalho[0]}</th><th scope="col">{cabecalho[1]}</th></tr></thead>
        <tbody>
          {Object.entries(dados).map(([chave, valor]) => (
            <tr key={chave}><td><code>{chave}</code></td><td>{valor}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Endpoint({ endpoint, baseUrl }: { endpoint: EndpointDocumentado; baseUrl: string }) {
  const exemploCurl = [
    `curl -X ${endpoint.metodo} "${baseUrl}${endpoint.caminho.replace("{idCentral}", "4521").replace("{id}", "aB12cD34eF56gH78iJ90")}" \\`,
    `  -H "Authorization: Bearer <chave>"${endpoint.exemploCorpo ? " \\" : ""}`,
    ...(endpoint.exemploCorpo ? [`  -H "Content-Type: application/json" \\`, `  -d '${JSON.stringify(endpoint.exemploCorpo)}'`] : []),
  ].join("\n");
  return (
    <details className="integracoes-endpoint">
      <summary>
        <span className={`integracoes-metodo integracoes-metodo--${endpoint.metodo.toLowerCase()}`}>{endpoint.metodo}</span>
        <code className="integracoes-caminho">{endpoint.caminho}</code>
        <span className="integracoes-escopo" title="Permissão exigida da chave">{endpoint.escopo}</span>
        <ChevronDown className="integracoes-endpoint-seta" size={16} aria-hidden="true" />
      </summary>
      <div className="integracoes-endpoint-corpo">
        <p>{endpoint.descricao}</p>
        {endpoint.parametros && <TabelaChaveValor dados={endpoint.parametros} cabecalho={["Parâmetro (query)", "Descrição"]} />}
        {endpoint.corpo && <TabelaChaveValor dados={endpoint.corpo} cabecalho={["Campo do corpo (JSON)", "Descrição"]} />}
        {endpoint.status && <TabelaChaveValor dados={endpoint.status} cabecalho={["Status HTTP", "Significado"]} />}
        <BlocoCodigo titulo="Exemplo de requisição" codigo={exemploCurl} />
        {endpoint.exemploResposta !== undefined && <BlocoCodigo titulo="Exemplo de resposta (JSON)" codigo={json(endpoint.exemploResposta)} />}
      </div>
    </details>
  );
}

interface PropsDocumentacao {
  doc: DocumentacaoIntegracoes | null;
  erro: string;
  carregando: boolean;
  carregar: () => void;
}

function Documentacao({ doc, erro, carregando, carregar }: PropsDocumentacao) {
  function baixarJson() {
    if (!doc) return;
    const url = URL.createObjectURL(new Blob([json(doc)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "radar-api-integracoes-v1.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  if (carregando) return <section className="integracoes-card" aria-busy="true"><p className="integracoes-vazio">Carregando a documentação da API…</p></section>;
  if (erro || !doc) {
    return (
      <section className="integracoes-card" role="alert">
        <p className="integracoes-erro">{erro || "Documentação indisponível."}</p>
        <button type="button" className="integracoes-btn-secundario" onClick={carregar}>
          <RefreshCw size={14} aria-hidden="true" /> Tentar de novo
        </button>
      </section>
    );
  }

  return (
    <>
      <section className="integracoes-card" aria-labelledby="integracoes-conectar">
        <div className="integracoes-card-titulo">
          <h2 id="integracoes-conectar"><Plug size={20} className="integracoes-icone" aria-hidden="true" /> Como conectar</h2>
          <div className="integracoes-acoes">
            <BotaoCopiar texto={json(doc)} rotulo="Copiar documentação em JSON" />
            <button type="button" className="integracoes-btn-secundario" onClick={baixarJson}>
              <Download size={14} aria-hidden="true" /> Baixar JSON
            </button>
          </div>
        </div>
        <p className="integracoes-texto">{doc.formato}</p>
        <dl className="integracoes-dl">
          <div><dt>Endereço base</dt><dd><code>{doc.baseUrl}</code> <BotaoCopiar texto={doc.baseUrl} rotulo="Copiar endereço base" /></dd></div>
          <div><dt>Autenticação</dt><dd>{doc.autenticacao.descricao}<br /><code>{doc.autenticacao.cabecalho}</code> ou <code>{doc.autenticacao.alternativa}</code></dd></div>
          <div><dt>Limite</dt><dd>{doc.limites.requisicoesPorMinuto} requisições por minuto por chave. {doc.limites.observacao}</dd></div>
          <div><dt>Documentação em JSON</dt><dd><code>GET {doc.baseUrl}</code> (sem chave)</dd></div>
        </dl>
        <h3 className="integracoes-subtitulo">Permissões das chaves</h3>
        <TabelaChaveValor dados={Object.fromEntries(doc.autenticacao.escopos.map(e => [e.escopo, e.descricao]))} cabecalho={["Permissão", "O que libera"]} />
        <h3 className="integracoes-subtitulo">Erros</h3>
        <TabelaChaveValor dados={doc.erros.status} cabecalho={["Status HTTP", "Significado"]} />
        <BlocoCodigo titulo="Formato do erro (JSON)" codigo={json(doc.erros.formato)} />
      </section>

      <section className="integracoes-card" aria-labelledby="integracoes-endpoints">
        <h2 id="integracoes-endpoints"><KeyRound size={20} className="integracoes-icone" aria-hidden="true" /> Endpoints</h2>
        <p className="integracoes-texto">Clique em um endpoint para ver parâmetros e exemplos.</p>
        <div className="integracoes-endpoints">
          {doc.endpoints.map(e => <Endpoint key={`${e.metodo} ${e.caminho}`} endpoint={e} baseUrl={doc.baseUrl} />)}
        </div>
      </section>

      <section className="integracoes-card" aria-labelledby="integracoes-webhooks">
        <h2 id="integracoes-webhooks"><Webhook size={20} className="integracoes-icone" aria-hidden="true" /> Webhooks (notificações da esteira)</h2>
        <p className="integracoes-texto">{doc.webhooks.descricao}</p>
        <p className="integracoes-texto">{doc.webhooks.deteccao}</p>
        <p className="integracoes-texto">{doc.webhooks.reenvio.descricao}</p>
        <h3 className="integracoes-subtitulo">Eventos</h3>
        <TabelaChaveValor dados={Object.fromEntries(doc.webhooks.eventos.map(e => [e.tipo, e.descricao]))} cabecalho={["Evento", "Quando acontece"]} />
        <h3 className="integracoes-subtitulo">Cabeçalhos enviados</h3>
        <TabelaChaveValor dados={doc.webhooks.cabecalhos} cabecalho={["Cabeçalho", "Conteúdo"]} />
        <BlocoCodigo titulo="Exemplo de corpo (JSON)" codigo={json(doc.webhooks.exemploCorpo)} />
        <BlocoCodigo titulo="Conferir a assinatura (Node.js)" codigo={doc.webhooks.assinatura.exemploNode} />
      </section>
    </>
  );
}

const ROTULO_ESCOPO: Record<EscopoIntegracao, string> = {
  "ocorrencias:ler": "Consultar clientes, ocorrências e eventos",
  "ocorrencias:atualizar": "Registrar atualizações nas ocorrências",
};

const ROTULO_STATUS: Record<EntregaWebhook["status"], string> = { pendente: "Pendente", entregue: "Entregue", falhou: "Falhou" };

function Entregas({ chaveId }: { chaveId: string }) {
  const [entregas, setEntregas] = useState<EntregaWebhook[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let ativo = true;
    listarEntregasIntegracao(chaveId)
      .then(lista => { if (ativo) setEntregas(lista); })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível carregar as entregas."); });
    return () => { ativo = false; };
  }, [chaveId]);
  if (erro) return <p className="integracoes-erro" role="alert">{erro}</p>;
  if (!entregas) return <p className="integracoes-vazio" aria-busy="true">Carregando entregas…</p>;
  if (!entregas.length) return <p className="integracoes-vazio">Nenhum evento enviado para este webhook ainda.</p>;
  return (
    <div className="integracoes-tabela-wrap">
      <table className="integracoes-tabela">
        <thead>
          <tr><th scope="col">Evento</th><th scope="col">IdCentral</th><th scope="col">Situação</th><th scope="col">Tentativas</th><th scope="col">Criado</th><th scope="col">Detalhe</th></tr>
        </thead>
        <tbody>
          {entregas.map(e => (
            <tr key={e.eventoId}>
              <td><code>evt_{e.eventoId}</code> · {e.tipo}</td>
              <td>{e.idCentral ?? "—"}</td>
              <td><span className={`integracoes-status integracoes-status--${e.status}`}>{ROTULO_STATUS[e.status]}</span></td>
              <td>{e.tentativas}</td>
              <td>{formatarData(e.criadoEm)}</td>
              <td>{e.status === "entregue" ? `Entregue em ${formatarData(e.entregueEm)}` : e.ultimoErro ?? "Aguardando envio"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Segredos exibidos uma única vez: chave nova ou segredo gerado ao incluir webhook numa chave existente. */
interface SegredosExibidos { mensagem: string; chave: string | null; webhookSegredo: string | null }

type Evento = { tipo: string; descricao: string };

function alternar<T>(lista: T[], item: T): T[] {
  return lista.includes(item) ? lista.filter(i => i !== item) : [...lista, item];
}

interface PropsCampos {
  idBase: string;
  escopos: EscopoIntegracao[];
  onEscopos: (escopos: EscopoIntegracao[]) => void;
  webhookUrl: string;
  onWebhookUrl: (url: string) => void;
  eventosDisponiveis: Evento[];
  eventosMarcados: string[];
  onEventos: (eventos: string[]) => void;
  desabilitado: boolean;
  ajudaWebhook?: string;
}

/** Permissões, URL e eventos do webhook: mesmos campos ao criar e ao editar uma chave. */
function CamposConfiguracao(p: PropsCampos) {
  return (
    <>
      <fieldset className="integracoes-campo" disabled={p.desabilitado}>
        <legend>Permissões</legend>
        {ESCOPOS_INTEGRACAO.map(escopo => (
          <label key={escopo} className="integracoes-check">
            <input type="checkbox" checked={p.escopos.includes(escopo)} onChange={() => p.onEscopos(alternar(p.escopos, escopo))} />
            <span>{ROTULO_ESCOPO[escopo]} <code>{escopo}</code></span>
          </label>
        ))}
      </fieldset>
      <div className="integracoes-campo">
        <label htmlFor={`${p.idBase}-webhook`}>URL do webhook (opcional)</label>
        <input id={`${p.idBase}-webhook`} type="url" value={p.webhookUrl} onChange={e => p.onWebhookUrl(e.target.value)} placeholder="https://sistema-do-cs.exemplo.com/webhooks/radar" maxLength={500} disabled={p.desabilitado} aria-describedby={`${p.idBase}-webhook-ajuda`} />
        <small id={`${p.idBase}-webhook-ajuda`}>{p.ajudaWebhook ?? "Recebe um POST JSON a cada evento escolhido abaixo. Deixe em branco se o sistema só vai consultar."}</small>
      </div>
      {p.webhookUrl.trim() && (
        <fieldset className="integracoes-campo integracoes-eventos" disabled={p.desabilitado}>
          <legend>Eventos enviados ao webhook</legend>
          {p.eventosDisponiveis.map(e => (
            <label key={e.tipo} className="integracoes-check">
              <input type="checkbox" checked={p.eventosMarcados.includes(e.tipo)} onChange={() => p.onEventos(alternar(p.eventosMarcados, e.tipo))} />
              <span><code>{e.tipo}</code> {e.descricao}</span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}

function validarConfiguracao(escopos: EscopoIntegracao[], webhookUrl: string, eventos: string[]): string {
  if (!escopos.length) return "Escolha ao menos uma permissão.";
  if (webhookUrl.trim() && !eventos.length) return "Escolha ao menos um evento para o webhook.";
  return "";
}

interface PropsEditar {
  chave: ChaveIntegracao;
  eventosDisponiveis: Evento[];
  onSalva: (webhookSegredo: string | null) => void;
  onCancelar: () => void;
}

/** Edição de permissões e webhook de uma chave ativa (a chave em si não muda). */
function EditarChave({ chave, eventosDisponiveis, onSalva, onCancelar }: PropsEditar) {
  const idBase = `editar-${chave.id}`;
  const [escopos, setEscopos] = useState<EscopoIntegracao[]>(chave.escopos);
  const [webhookUrl, setWebhookUrl] = useState(chave.webhookUrl ?? "");
  const [eventos, setEventos] = useState<string[]>(
    chave.webhookEventos.length ? chave.webhookEventos : eventosDisponiveis.map(e => e.tipo),
  );
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => { formRef.current?.querySelector<HTMLInputElement>("input")?.focus(); }, []);

  const removeuWebhook = !!chave.webhookUrl && !webhookUrl.trim();
  const ajuda = removeuWebhook
    ? "Sem URL, a chave deixa de receber avisos e os pendentes não serão enviados."
    : chave.webhookUrl
      ? "Trocar a URL mantém o mesmo segredo do webhook. Eventos desmarcados deixam de ser enviados, inclusive os que estão na fila."
      : "Ao incluir uma URL, o Radar gera o segredo do webhook e o mostra uma única vez.";

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    if (salvando) return;
    const problema = validarConfiguracao(escopos, webhookUrl, eventos);
    if (problema) { setErro(problema); return; }
    setErro("");
    setSalvando(true);
    try {
      const r = await editarChaveIntegracao(chave.id, { escopos, webhookUrl, webhookEventos: webhookUrl.trim() ? eventos : [] });
      onSalva(r.webhookSegredo);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar a chave.");
      setSalvando(false);
    }
  }

  return (
    <form
      ref={formRef}
      className="integracoes-form integracoes-form-edicao"
      onSubmit={salvar}
      onKeyDown={e => { if (e.key === "Escape" && !salvando) { e.stopPropagation(); onCancelar(); } }}
      aria-label={`Editar a chave ${chave.nome}`}
      noValidate
    >
      <p className="integracoes-texto"><strong>Editando "{chave.nome}"</strong> — a chave de API continua a mesma; o sistema não precisa trocá-la.</p>
      <CamposConfiguracao
        idBase={idBase} escopos={escopos} onEscopos={setEscopos} webhookUrl={webhookUrl} onWebhookUrl={setWebhookUrl}
        eventosDisponiveis={eventosDisponiveis} eventosMarcados={eventos} onEventos={setEventos} desabilitado={salvando} ajudaWebhook={ajuda}
      />
      {erro && <p className="integracoes-erro" role="alert">{erro}</p>}
      <div className="integracoes-acoes">
        <button type="submit" className="integracoes-btn-primario" disabled={salvando}>{salvando ? "Salvando…" : "Salvar alterações"}</button>
        <button type="button" className="integracoes-btn-secundario" onClick={onCancelar} disabled={salvando}>Cancelar</button>
      </div>
    </form>
  );
}

function GestaoChaves({ eventos }: { eventos: Evento[] }) {
  const { confirmar, modalConfirmacao } = useConfirmacao();
  const [chaves, setChaves] = useState<ChaveIntegracao[] | null>(null);
  const [erroLista, setErroLista] = useState("");
  const [nome, setNome] = useState("");
  const [escopos, setEscopos] = useState<EscopoIntegracao[]>([...ESCOPOS_INTEGRACAO]);
  const [webhookUrl, setWebhookUrl] = useState("");
  const eventosDisponiveis = eventos.filter(e => e.tipo !== "integracao.teste");
  const [webhookEventos, setWebhookEventos] = useState<string[] | null>(null);
  const eventosMarcados = webhookEventos ?? eventosDisponiveis.map(e => e.tipo);
  const [erroForm, setErroForm] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [segredos, setSegredos] = useState<SegredosExibidos | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [acaoEmAndamento, setAcaoEmAndamento] = useState<string | null>(null);
  const [entregasAbertas, setEntregasAbertas] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setErroLista("");
    try { setChaves(await listarChavesIntegracao()); }
    catch (e) { setErroLista(e instanceof Error ? e.message : "Não foi possível carregar as chaves."); }
  }, []);

  useEffect(() => {
    let ativo = true;
    listarChavesIntegracao()
      .then(lista => { if (ativo) setChaves(lista); })
      .catch(e => { if (ativo) setErroLista(e instanceof Error ? e.message : "Não foi possível carregar as chaves."); });
    return () => { ativo = false; };
  }, []);

  async function criar(evento: FormEvent) {
    evento.preventDefault();
    if (salvando) return;
    if (!nome.trim()) { setErroForm("Dê um nome à chave, ex.: Sistema do CS."); return; }
    const problema = validarConfiguracao(escopos, webhookUrl, eventosMarcados);
    if (problema) { setErroForm(problema); return; }
    setErroForm("");
    setSalvando(true);
    try {
      const r = await criarChaveIntegracao({ nome: nome.trim(), escopos, webhookUrl, webhookEventos: webhookUrl.trim() ? eventosMarcados : [] });
      setSegredos({
        mensagem: `Chave "${nome.trim()}" criada. Copie e entregue ao responsável pelo sistema agora: ela não será exibida de novo.`,
        chave: r.chave, webhookSegredo: r.webhookSegredo,
      });
      setNome("");
      setWebhookUrl("");
      setWebhookEventos(null);
      setEscopos([...ESCOPOS_INTEGRACAO]);
      toast.success("Chave criada. Copie-a agora: ela não aparece de novo.");
      void carregar();
    } catch (e) {
      setErroForm(e instanceof Error ? e.message : "Não foi possível criar a chave.");
    } finally {
      setSalvando(false);
    }
  }

  async function revogar(chave: ChaveIntegracao) {
    const ok = await confirmar({
      titulo: `Revogar a chave "${chave.nome}"?`,
      descricao: "O sistema que usa esta chave perde o acesso à API em até 30 segundos e os webhooks pendentes dela deixam de ser enviados. Não é possível desfazer; para voltar a integrar, crie uma nova chave.",
      textoConfirmar: "Revogar chave",
      destrutivo: true,
    });
    if (!ok) return;
    setAcaoEmAndamento(chave.id);
    try {
      await revogarChaveIntegracao(chave.id);
      toast.success(`Chave "${chave.nome}" revogada.`);
      await carregar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível revogar a chave.");
    } finally {
      setAcaoEmAndamento(null);
    }
  }

  function fecharEdicao(id: string) {
    setEditando(null);
    requestAnimationFrame(() => document.getElementById(`btn-editar-${id}`)?.focus());
  }

  function aoSalvarEdicao(chave: ChaveIntegracao, webhookSegredo: string | null) {
    fecharEdicao(chave.id);
    if (webhookSegredo) {
      setSegredos({
        mensagem: `Webhook incluído na chave "${chave.nome}". Copie o segredo e entregue ao responsável pelo sistema agora: ele não será exibido de novo.`,
        chave: null, webhookSegredo,
      });
    }
    toast.success(`Chave "${chave.nome}" atualizada.`);
    void carregar();
  }

  async function testar(chave: ChaveIntegracao) {
    setAcaoEmAndamento(chave.id);
    try {
      const r = await testarWebhookIntegracao(chave.id);
      if (r.ok) toast.success(`Webhook respondeu HTTP ${r.statusHttp}. Teste entregue.`);
      else toast.error(r.erro ?? "O webhook não aceitou o teste.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível testar o webhook.");
    } finally {
      setAcaoEmAndamento(null);
    }
  }

  return (
    <section className="integracoes-card integracoes-card--master" aria-labelledby="integracoes-chaves" data-tour="integracoes-chaves">
      <h2 id="integracoes-chaves"><ShieldCheck size={20} className="integracoes-icone" aria-hidden="true" /> Chaves de API <span className="integracoes-selo">Só Master</span></h2>
      <p className="integracoes-texto">Crie uma chave para cada sistema que vai acessar o Radar. A chave e o segredo do webhook aparecem uma única vez.</p>

      {segredos && (
        <div className="integracoes-chave-criada" role="status">
          <strong>{segredos.mensagem}</strong>
          {segredos.chave && (
            <div className="integracoes-segredo"><span>Chave de API</span><code>{segredos.chave}</code><BotaoCopiar texto={segredos.chave} rotulo="Copiar chave de API" /></div>
          )}
          {segredos.webhookSegredo && (
            <div className="integracoes-segredo"><span>Segredo do webhook</span><code>{segredos.webhookSegredo}</code><BotaoCopiar texto={segredos.webhookSegredo} rotulo="Copiar segredo do webhook" /></div>
          )}
          <button type="button" className="integracoes-btn-secundario" onClick={() => setSegredos(null)}>Já copiei</button>
        </div>
      )}

      <form className="integracoes-form" onSubmit={criar} noValidate>
        <div className="integracoes-campo">
          <label htmlFor="integracao-nome">Nome da chave</label>
          <input id="integracao-nome" value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Sistema do CS" maxLength={80} disabled={salvando} />
        </div>
        <CamposConfiguracao
          idBase="integracao-nova" escopos={escopos} onEscopos={setEscopos} webhookUrl={webhookUrl} onWebhookUrl={setWebhookUrl}
          eventosDisponiveis={eventosDisponiveis} eventosMarcados={eventosMarcados} onEventos={setWebhookEventos} desabilitado={salvando}
        />
        {erroForm && <p className="integracoes-erro" role="alert">{erroForm}</p>}
        <button type="submit" className="integracoes-btn-primario" disabled={salvando}>
          <KeyRound size={16} aria-hidden="true" /> {salvando ? "Criando…" : "Criar chave"}
        </button>
      </form>

      <h3 className="integracoes-subtitulo">Chaves criadas</h3>
      {erroLista ? (
        <div role="alert">
          <p className="integracoes-erro">{erroLista}</p>
          <button type="button" className="integracoes-btn-secundario" onClick={() => void carregar()}><RefreshCw size={14} aria-hidden="true" /> Tentar de novo</button>
        </div>
      ) : !chaves ? (
        <p className="integracoes-vazio" aria-busy="true">Carregando chaves…</p>
      ) : !chaves.length ? (
        <p className="integracoes-vazio">Nenhuma chave criada ainda. Crie a primeira no formulário acima.</p>
      ) : (
        <div className="integracoes-tabela-wrap">
          <table className="integracoes-tabela integracoes-tabela-chaves">
            <thead>
              <tr>
                <th scope="col">Nome</th><th scope="col">Chave</th><th scope="col">Permissões</th><th scope="col">Webhook</th>
                <th scope="col">Último uso</th><th scope="col">Criada</th><th scope="col">Situação</th><th scope="col"><span className="integracoes-sr">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {chaves.map(c => {
                const ativa = !c.revogadaEm;
                const ocupado = acaoEmAndamento === c.id;
                return (
                  <Fragment key={c.id}>
                    <tr className={ativa ? "" : "integracoes-linha-revogada"}>
                      <td className="integracoes-nome">{c.nome}</td>
                      <td><code>{c.prefixo}…</code></td>
                      <td>{c.escopos.map(e => <span key={e} className="integracoes-escopo">{e}</span>)}</td>
                      <td>
                        {c.webhookUrl ? (
                          <>
                            <span className="integracoes-url" title={c.webhookUrl}>{c.webhookUrl}</span>
                            <small className="integracoes-meta">
                              {c.webhookEventos.length} evento(s)
                              {c.entregas.pendentes ? ` · ${c.entregas.pendentes} pendente(s)` : ""}
                              {c.entregas.falhas ? ` · ${c.entregas.falhas} com falha` : ""}
                              {c.entregas.ultimaEntregaEm ? ` · última entrega ${formatarData(c.entregas.ultimaEntregaEm)}` : ""}
                            </small>
                          </>
                        ) : <span className="integracoes-meta">Sem webhook</span>}
                      </td>
                      <td>{formatarData(c.ultimoUsoEm)}</td>
                      <td>{formatarData(c.criadaEm)}{c.criadaPorNome && <small className="integracoes-meta">por {c.criadaPorNome}</small>}</td>
                      <td>
                        {ativa
                          ? <span className="integracoes-status integracoes-status--entregue">Ativa</span>
                          : <><span className="integracoes-status integracoes-status--falhou">Revogada</span><small className="integracoes-meta">{formatarData(c.revogadaEm)}{c.revogadaPorNome ? ` por ${c.revogadaPorNome}` : ""}</small></>}
                      </td>
                      <td>
                        <div className="integracoes-acoes-linha">
                          {c.webhookUrl && (
                            <button type="button" className="integracoes-btn-secundario" aria-expanded={entregasAbertas === c.id} onClick={() => setEntregasAbertas(a => (a === c.id ? null : c.id))}>
                              Entregas
                            </button>
                          )}
                          {ativa && (
                            <button
                              type="button" id={`btn-editar-${c.id}`} className="integracoes-btn-secundario"
                              aria-expanded={editando === c.id} aria-label={`Editar permissões e webhook da chave ${c.nome}`}
                              onClick={() => (editando === c.id ? fecharEdicao(c.id) : setEditando(c.id))}
                            >
                              <Pencil size={14} aria-hidden="true" /> Editar
                            </button>
                          )}
                          {ativa && c.webhookUrl && (
                            <button type="button" className="integracoes-btn-secundario" disabled={ocupado} onClick={() => void testar(c)}>
                              <Send size={14} aria-hidden="true" /> Testar webhook
                            </button>
                          )}
                          {ativa && (
                            <button type="button" className="integracoes-btn-perigo" disabled={ocupado} onClick={() => void revogar(c)} aria-label={`Revogar a chave ${c.nome}`}>
                              <Ban size={14} aria-hidden="true" /> Revogar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {editando === c.id && ativa && (
                      <tr className="integracoes-linha-entregas">
                        <td colSpan={8}>
                          <EditarChave
                            chave={c} eventosDisponiveis={eventosDisponiveis}
                            onSalva={segredo => aoSalvarEdicao(c, segredo)} onCancelar={() => fecharEdicao(c.id)}
                          />
                        </td>
                      </tr>
                    )}
                    {entregasAbertas === c.id && (
                      <tr className="integracoes-linha-entregas">
                        <td colSpan={8}><Entregas chaveId={c.id} /></td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {modalConfirmacao}
    </section>
  );
}

export function Integracoes() {
  const { role } = useAuth();
  const [doc, setDoc] = useState<DocumentacaoIntegracoes | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    obterDocumentacaoIntegracoes()
      .then(d => { if (ativo) setDoc(d); })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível carregar a documentação."); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [tentativa]);

  function recarregar() {
    setCarregando(true);
    setErro("");
    setTentativa(t => t + 1);
  }

  return (
    <div className="integracoes-page">
      <header className="integracoes-header">
        <h1>Integrações</h1>
        <p>
          API do Radar para sistemas parceiros, como o sistema do CS: consulta de ocorrências pelo IdCentral,
          avisos da esteira por webhook (suspensão, risco de churn, cancelamento…) e registro de atualizações nas ocorrências.
        </p>
      </header>
      <div className="integracoes-conteudo">
        {role === "master" && <GestaoChaves eventos={doc?.webhooks.eventos ?? []} />}
        <Documentacao doc={doc} erro={erro} carregando={carregando} carregar={recarregar} />
      </div>
    </div>
  );
}
