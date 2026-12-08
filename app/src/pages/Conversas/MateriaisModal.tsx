import { useCallback, useEffect, useId, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  Clapperboard,
  ChevronRight,
  ImagePlus,
  Images,
  Link2,
  Maximize2,
  Pencil,
  Plus,
  RefreshCw,
  Replace,
  Send,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmacaoModal } from "../../components/ConfirmacaoModal";
import type { MensagemChat } from "../../services/conversasWhatsApp";
import {
  MAXIMO_MATERIAIS_POR_ENVIO,
  TAMANHO_MAXIMO_IMAGEM_MATERIAL,
  TAMANHO_MAXIMO_LINK_MATERIAL,
  TAMANHO_MAXIMO_NOME_SECAO,
  TAMANHO_MAXIMO_TITULO_MATERIAL,
  TIPOS_IMAGEM_MATERIAL,
  adicionarImagemMaterial,
  alterarImagemMaterial,
  criarSecaoMaterial,
  enviarMateriais,
  excluirImagemMaterial,
  excluirSecaoMaterial,
  listarMateriais,
  ordenarItensMaterial,
  ordenarSecoesMaterial,
  renomearSecaoMaterial,
  urlImagemMaterial,
  type ItemMaterial,
  type SecaoMaterial,
} from "../../services/materiaisChat";
import { formatarTamanho, normalizarBusca } from "./formatacaoChat";
import { lerComoBase64, tituloDoArquivo } from "./lerArquivo";
import { VisualizadorImagem } from "./VisualizadorImagem";

interface Props {
  conversaId: string;
  nomeContato: string;
  /** WhatsApp conectado: sem isso dá para organizar, mas não enviar. */
  podeEnviar: boolean;
  onEnviadas: (mensagens: MensagemChat[]) => void;
  /**
   * Links dos materiais escolhidos (um por linha), para o campo de mensagem da conversa: a
   * pessoa confere e envia. `false` quando não couberam no campo.
   */
  onInserirLinks: (texto: string) => boolean;
  onFechar: () => void;
}

/** Mesma regra do servidor (domain/materiaisChat.ts): http(s) completo, sem espaços. */
function linkValido(link: string): boolean {
  if (/\s/.test(link)) return false;
  try {
    const url = new URL(link);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

type Exclusao = { tipo: "secao"; secao: SecaoMaterial } | { tipo: "item"; item: ItemMaterial };

const EXTENSAO: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function problemaDoArquivo(arquivo: File): string | null {
  if (!TIPOS_IMAGEM_MATERIAL.includes(arquivo.type)) return `"${arquivo.name}" não é JPG, PNG ou WEBP.`;
  if (arquivo.size > TAMANHO_MAXIMO_IMAGEM_MATERIAL) {
    return `"${arquivo.name}" tem ${formatarTamanho(arquivo.size)}; o limite é 8 MB.`;
  }
  return null;
}

function mover<T>(lista: T[], de: number, para: number): T[] {
  const copia = [...lista];
  const [item] = copia.splice(de, 1);
  copia.splice(para, 0, item);
  return copia;
}

/** Miniatura baixada com o token do usuário (cache por versão em services/materiaisChat). */
function Miniatura({ item }: { item: ItemMaterial }) {
  const chave = `${item.id}:${item.atualizadoEm}`;
  const [carregada, setCarregada] = useState<{ chave: string; url: string | null }>({ chave: "", url: null });
  useEffect(() => {
    let ativo = true;
    urlImagemMaterial(item).then(
      (url) => ativo && setCarregada({ chave, url }),
      () => ativo && setCarregada({ chave, url: null }),
    );
    return () => {
      ativo = false;
    };
    // `chave` já cobre id e versão.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  if (carregada.chave !== chave) return <span className="materiais-miniatura materiais-miniatura-carregando" aria-hidden="true" />;
  if (!carregada.url) return <span className="materiais-miniatura materiais-miniatura-falha">Imagem indisponível</span>;
  return <img className="materiais-miniatura" src={carregada.url} alt="" draggable={false} />;
}

/**
 * Materiais do chat: escolhe imagens de apoio por seção e envia ao contato (até 10 de uma vez,
 * na ordem escolhida, com a legenda na primeira). Material com link não envia a imagem: o link
 * vai para o campo de mensagem. Em "Organizar", cria e edita seções, imagens e links.
 */
export function MateriaisModal({ conversaId, nomeContato, podeEnviar, onEnviadas, onInserirLinks, onFechar }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  const seletorNovasRef = useRef<HTMLInputElement>(null);
  const seletorTrocaRef = useRef<HTMLInputElement>(null);
  const trocandoRef = useRef<string | null>(null);
  const tituloId = useId();
  const legendaId = useId();

  const [secoes, setSecoes] = useState<SecaoMaterial[] | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [secaoAtivaId, setSecaoAtivaId] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [legenda, setLegenda] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [organizando, setOrganizando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [nomeSecao, setNomeSecao] = useState<{ id: string | null; nome: string } | null>(null);
  const [tituloItem, setTituloItem] = useState<{ id: string; titulo: string } | null>(null);
  const [linkItem, setLinkItem] = useState<{ id: string; link: string } | null>(null);
  /** Formulário "Adicionar Drop": título, link do vídeo e capa opcional (sem ela, a do YouTube). */
  const [novoDrop, setNovoDrop] = useState<{ titulo: string; link: string; capa: File | null; erro: string } | null>(null);
  const seletorCapaRef = useRef<HTMLInputElement>(null);
  const dropTituloId = useId();
  const dropLinkId = useId();
  const dropCapaId = useId();
  const dropErroId = useId();
  const [excluindo, setExcluindo] = useState<Exclusao | null>(null);
  const [ampliada, setAmpliada] = useState<{ item: ItemMaterial; url: string } | null>(null);

  const carregar = useCallback(async () => {
    setErroCarga("");
    try {
      const lista = await listarMateriais();
      setSecoes(lista);
      setSecaoAtivaId((atual) => (atual && lista.some((s) => s.id === atual) ? atual : lista[0]?.id ?? null));
      // Imagem apagada por outra pessoa sai da seleção.
      const existentes = new Set(lista.flatMap((s) => s.itens.map((i) => i.id)));
      setSelecionados((atual) => atual.filter((id) => existentes.has(id)));
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : "Não foi possível carregar os materiais.");
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focoAnterior = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    buscaRef.current?.focus();
    void carregar();
    return () => {
      if (dialog.open) dialog.close();
      focoAnterior?.focus?.();
    };
  }, [carregar]);

  const itensPorId = useMemo(
    () => new Map((secoes ?? []).flatMap((s) => s.itens.map((i) => [i.id, i] as const))),
    [secoes],
  );
  const nomeDaSecao = useMemo(() => new Map((secoes ?? []).map((s) => [s.id, s.nome])), [secoes]);
  const secaoAtiva = secoes?.find((s) => s.id === secaoAtivaId) ?? null;
  const termo = normalizarBusca(busca.trim());
  const itensVisiveis = useMemo(() => {
    if (!secoes) return [];
    if (!termo) return secaoAtiva?.itens ?? [];
    return secoes.flatMap((s) => s.itens.filter((i) => normalizarBusca(`${i.titulo} ${s.nome}`).includes(termo)));
  }, [secoes, secaoAtiva, termo]);
  /** Imagens primeiro; abaixo, separados, os materiais com link (Drops). */
  const grupos = useMemo(
    () =>
      [
        { chave: "imagens", titulo: null, itens: itensVisiveis.filter((i) => !i.link) },
        { chave: "drops", titulo: "Drops", itens: itensVisiveis.filter((i) => !!i.link) },
      ].filter((g) => g.itens.length > 0),
    [itensVisiveis],
  );
  const noLimite = selecionados.length >= MAXIMO_MATERIAIS_POR_ENVIO;
  const linksSelecionados = selecionados.filter((id) => !!itensPorId.get(id)?.link).length;
  const imagensSelecionadas = selecionados.length - linksSelecionados;

  /** Ação de edição: uma por vez; erro de conflito recarrega a lista. */
  async function editar(rotulo: string, acao: () => Promise<void>) {
    if (ocupado) return;
    setOcupado(rotulo);
    setErro("");
    try {
      await acao();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar a alteração.");
      await carregar();
    } finally {
      setOcupado(null);
    }
  }

  function atualizarItem(item: ItemMaterial) {
    setSecoes((atual) =>
      (atual ?? []).map((s) => {
        const semItem = s.itens.filter((i) => i.id !== item.id);
        if (s.id !== item.secaoId) return semItem.length === s.itens.length ? s : { ...s, itens: semItem };
        const indice = s.itens.findIndex((i) => i.id === item.id);
        const itens = indice >= 0 ? s.itens.map((i) => (i.id === item.id ? item : i)) : [...semItem, item];
        return { ...s, itens };
      }),
    );
  }

  function alternarSelecao(id: string) {
    setErro("");
    setSelecionados((atual) => (atual.includes(id) ? atual.filter((s) => s !== id) : noLimite ? atual : [...atual, id]));
  }

  async function enviar() {
    if (!podeEnviar || enviando || selecionados.length === 0) return;
    setErro("");
    // Materiais com link vão para o campo de mensagem (na ordem escolhida); só as imagens saem daqui.
    const links = selecionados.map((id) => itensPorId.get(id)?.link).filter((l): l is string => !!l);
    const imagens = selecionados.filter((id) => !itensPorId.get(id)?.link);
    if (links.length) {
      if (!onInserirLinks(links.join("\n"))) {
        setErro("Os links não cabem no campo de mensagem. Envie ou apague parte do texto já digitado e tente de novo.");
        return;
      }
      // Já estão no campo: saem da seleção para não entrarem de novo se o envio das imagens falhar.
      setSelecionados(imagens);
      if (imagens.length === 0) {
        onFechar();
        return;
      }
    }
    setEnviando(true);
    try {
      const resultado = await enviarMateriais(conversaId, imagens, legenda.trim());
      onEnviadas(resultado.enviadas);
      if (resultado.naoEnviadas.length === 0) {
        onFechar();
        return;
      }
      // Parte saiu: fica só o que faltou, sem repetir a legenda.
      setSelecionados(resultado.naoEnviadas);
      setLegenda("");
      setErro(
        `${resultado.enviadas.length} de ${resultado.enviadas.length + resultado.naoEnviadas.length} enviadas. ` +
        `As outras não saíram (${resultado.erro ?? "falha no WhatsApp"}). Tente enviar de novo.`,
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível enviar os materiais.");
    } finally {
      setEnviando(false);
    }
  }

  async function abrirAmpliada(item: ItemMaterial) {
    try {
      setAmpliada({ item, url: await urlImagemMaterial(item) });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível abrir a imagem.");
    }
  }

  function baixar(item: ItemMaterial, url: string) {
    const link = document.createElement("a");
    link.href = url;
    link.download = `${item.titulo}.${EXTENSAO[item.mime] ?? "jpg"}`;
    link.click();
  }

  // ---------------------------------------------------------------- edição de seções

  function salvarNomeSecao() {
    if (!nomeSecao) return;
    const nome = nomeSecao.nome.trim();
    if (!nome) {
      setErro("Dê um nome para a seção.");
      return;
    }
    const { id } = nomeSecao;
    void editar(id ? "Renomeando a seção…" : "Criando a seção…", async () => {
      if (id) {
        const secao = await renomearSecaoMaterial(id, nome);
        setSecoes((atual) => (atual ?? []).map((s) => (s.id === id ? { ...s, nome: secao.nome } : s)));
      } else {
        const secao = await criarSecaoMaterial(nome);
        setSecoes((atual) => [...(atual ?? []), secao]);
        setSecaoAtivaId(secao.id);
        setBusca("");
      }
      setNomeSecao(null);
    });
  }

  function moverSecao(indice: number, para: number) {
    if (!secoes || para < 0 || para >= secoes.length) return;
    const novas = mover(secoes, indice, para);
    setSecoes(novas);
    void editar("Reordenando…", () => ordenarSecoesMaterial(novas.map((s) => s.id)));
  }

  // ---------------------------------------------------------------- edição de imagens

  async function adicionarArquivos(arquivos: File[], nomear = false) {
    if (!secaoAtiva || arquivos.length === 0) return;
    const secaoId = secaoAtiva.id;
    const problemas = arquivos.map(problemaDoArquivo).filter((p): p is string => !!p);
    const validos = arquivos.filter((a) => !problemaDoArquivo(a));
    await editar("Adicionando…", async () => {
      let ultimo: ItemMaterial | null = null;
      for (const [indice, arquivo] of validos.entries()) {
        setOcupado(`Adicionando ${indice + 1} de ${validos.length}…`);
        const titulo = nomear ? `Print de ${new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : tituloDoArquivo(arquivo.name);
        ultimo = await adicionarImagemMaterial(secaoId, titulo, await lerComoBase64(arquivo));
        atualizarItem(ultimo);
      }
      // Print colado não tem nome: já abre o título para editar.
      if (nomear && ultimo) setTituloItem({ id: ultimo.id, titulo: ultimo.titulo });
    });
    if (problemas.length) setErro(`${problemas.join(" ")} ${validos.length ? "As demais foram adicionadas." : ""}`.trim());
  }

  function trocarImagem(arquivo: File | undefined) {
    const id = trocandoRef.current;
    trocandoRef.current = null;
    if (!arquivo || !id) return;
    const problema = problemaDoArquivo(arquivo);
    if (problema) {
      setErro(problema);
      return;
    }
    void editar("Trocando a imagem…", async () => {
      atualizarItem(await alterarImagemMaterial(id, { imagem: await lerComoBase64(arquivo) }));
    });
  }

  function salvarTitulo() {
    if (!tituloItem) return;
    const titulo = tituloItem.titulo.trim();
    if (!titulo) {
      setErro("Dê um título para a imagem.");
      return;
    }
    const { id } = tituloItem;
    void editar("Salvando o título…", async () => {
      atualizarItem(await alterarImagemMaterial(id, { titulo }));
      setTituloItem(null);
    });
  }

  /** Vazio remove o link: o material volta a ser enviado como imagem. */
  function salvarLink() {
    if (!linkItem) return;
    const link = linkItem.link.trim();
    if (link && !linkValido(link)) {
      setErro("Informe o link completo, começando com https://");
      return;
    }
    const { id } = linkItem;
    void editar(link ? "Salvando o link…" : "Removendo o link…", async () => {
      const item = await alterarImagemMaterial(id, { link: link || null });
      atualizarItem(item);
      setLinkItem(null);
    });
  }

  /** Troca de lugar com o vizinho do mesmo bloco (imagens ou Drops), que são exibidos separados. */
  function moverItem(item: ItemMaterial, passo: -1 | 1) {
    const secao = secoes?.find((s) => s.id === item.secaoId);
    if (!secao) return;
    const indice = secao.itens.findIndex((i) => i.id === item.id);
    if (indice < 0) return;
    let para = indice + passo;
    while (para >= 0 && para < secao.itens.length && !secao.itens[para].link !== !item.link) para += passo;
    if (para < 0 || para >= secao.itens.length) return;
    const itens = mover(secao.itens, indice, para);
    setSecoes((atual) => (atual ?? []).map((s) => (s.id === secao.id ? { ...s, itens } : s)));
    void editar("Reordenando…", () => ordenarItensMaterial(secao.id, itens.map((i) => i.id)));
  }

  function moverParaSecao(item: ItemMaterial, secaoId: string) {
    if (secaoId === item.secaoId) return;
    void editar("Movendo…", async () => {
      atualizarItem(await alterarImagemMaterial(item.id, { secaoId }));
    });
  }

  function confirmarExclusao() {
    const alvo = excluindo;
    if (!alvo) return;
    void editar("Excluindo…", async () => {
      if (alvo.tipo === "secao") {
        await excluirSecaoMaterial(alvo.secao.id);
        const apagados = new Set(alvo.secao.itens.map((i) => i.id));
        setSecoes((atual) => (atual ?? []).filter((s) => s.id !== alvo.secao.id));
        setSelecionados((atual) => atual.filter((id) => !apagados.has(id)));
        setSecaoAtivaId((atual) => (atual === alvo.secao.id ? secoes?.find((s) => s.id !== alvo.secao.id)?.id ?? null : atual));
      } else {
        await excluirImagemMaterial(alvo.item.id);
        setSecoes((atual) => (atual ?? []).map((s) => ({ ...s, itens: s.itens.filter((i) => i.id !== alvo.item.id) })));
        setSelecionados((atual) => atual.filter((id) => id !== alvo.item.id));
      }
      setExcluindo(null);
    });
  }

  function aoColar(e: ClipboardEvent) {
    if (!organizando || !secaoAtiva) return;
    const arquivos = Array.from(e.clipboardData.files ?? []).filter((a) => a.type.startsWith("image/"));
    if (arquivos.length === 0) return;
    e.preventDefault();
    // Com o formulário do Drop aberto, o print colado vira a capa dele.
    if (novoDrop) {
      escolherCapaDrop(arquivos[0]);
      return;
    }
    void adicionarArquivos(arquivos, true);
  }

  function escolherCapaDrop(arquivo: File | undefined) {
    if (!novoDrop || !arquivo) return;
    setNovoDrop({ ...novoDrop, capa: arquivo, erro: problemaDoArquivo(arquivo) ?? "" });
  }

  function salvarDrop() {
    if (!novoDrop || !secaoAtiva) return;
    const titulo = novoDrop.titulo.trim();
    const link = novoDrop.link.trim();
    const erro = !titulo
      ? "Dê um título para o Drop."
      : !linkValido(link)
        ? "Informe o link completo do vídeo, começando com https://"
        : novoDrop.capa ? problemaDoArquivo(novoDrop.capa) ?? "" : "";
    if (erro) {
      setNovoDrop({ ...novoDrop, erro });
      return;
    }
    const secaoId = secaoAtiva.id;
    const { capa } = novoDrop;
    void editar(capa ? "Adicionando o Drop…" : "Buscando a capa do vídeo…", async () => {
      try {
        const item = await adicionarImagemMaterial(secaoId, titulo, capa ? await lerComoBase64(capa) : null, link);
        atualizarItem(item);
        setNovoDrop(null);
      } catch (e) {
        // O erro fica junto do formulário, que continua aberto com o que foi digitado.
        setNovoDrop((atual) => atual && { ...atual, erro: e instanceof Error ? e.message : "Não foi possível adicionar o Drop." });
      }
    });
  }

  /** Esc no campo em edição cancela só a edição, não fecha os materiais. */
  function escCancela(e: KeyboardEvent, cancelar: () => void) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cancelar();
    }
  }

  const bloqueado = !!ocupado || enviando;

  return (
    <dialog
      ref={dialogRef}
      className="conversas-modal materiais-modal"
      aria-labelledby={tituloId}
      onCancel={(e) => {
        // O React repassa o cancel dos modais internos (confirmação, imagem ampliada): só o deste fecha.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!enviando) onFechar();
      }}
      onPaste={aoColar}
    >
      <div className="materiais-cabecalho">
        <h2 id={tituloId} className="conversas-modal-titulo">
          <Images size={20} aria-hidden="true" /> Materiais
        </h2>
        <input
          ref={buscaRef}
          type="search"
          className="conversas-modal-input materiais-busca"
          placeholder="Buscar material por título ou seção"
          aria-label="Buscar nos materiais"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <button
          type="button"
          className={`conversas-botao-secundario materiais-organizar${organizando ? " ativo" : ""}`}
          onClick={() => {
            setOrganizando((v) => !v);
            setNomeSecao(null);
            setTituloItem(null);
            setLinkItem(null);
            setNovoDrop(null);
            setErro("");
          }}
          aria-pressed={organizando}
          disabled={bloqueado || !secoes}
        >
          {organizando ? <Check size={16} aria-hidden="true" /> : <Settings2 size={16} aria-hidden="true" />}
          {organizando ? "Concluir" : "Organizar"}
        </button>
        <button type="button" className="conversas-botao-icone" onClick={onFechar} disabled={enviando} aria-label="Fechar materiais" title="Fechar (Esc)">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {secoes === null ? (
        <div className="materiais-estado" role={erroCarga ? "alert" : "status"}>
          {erroCarga ? (
            <>
              <p>{erroCarga}</p>
              <button type="button" className="conversas-botao-secundario" onClick={() => void carregar()}>
                <RefreshCw size={16} aria-hidden="true" /> Tentar de novo
              </button>
            </>
          ) : (
            <p>Carregando materiais…</p>
          )}
        </div>
      ) : (
        <div className="materiais-corpo">
          <nav className="materiais-secoes" aria-label="Seções dos materiais">
            <ul>
              {secoes.map((secao, indice) => {
                const ativa = !termo && secao.id === secaoAtivaId;
                const renomeando = nomeSecao?.id === secao.id;
                return (
                  <li key={secao.id} className={`materiais-secao${ativa ? " ativa" : ""}`}>
                    {renomeando ? (
                      <form className="materiais-form-inline" onSubmit={(e) => { e.preventDefault(); salvarNomeSecao(); }}>
                        <input
                          autoFocus
                          className="conversas-modal-input"
                          aria-label="Nome da seção"
                          maxLength={TAMANHO_MAXIMO_NOME_SECAO}
                          value={nomeSecao.nome}
                          onChange={(e) => setNomeSecao({ id: secao.id, nome: e.target.value })}
                          onKeyDown={(e) => escCancela(e, () => setNomeSecao(null))}
                          disabled={bloqueado}
                        />
                        <button type="submit" className="conversas-botao-icone" aria-label="Salvar nome da seção" disabled={bloqueado}>
                          <Check size={16} aria-hidden="true" />
                        </button>
                        <button type="button" className="conversas-botao-icone" onClick={() => setNomeSecao(null)} disabled={bloqueado} aria-label="Cancelar renomear seção" title="Cancelar (Esc)">
                          <X size={16} aria-hidden="true" />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="materiais-secao-botao"
                        aria-current={ativa ? "true" : undefined}
                        onClick={() => {
                          setSecaoAtivaId(secao.id);
                          setBusca("");
                        }}
                      >
                        <span className="materiais-secao-nome">{secao.nome}</span>
                        <span className="materiais-secao-total" aria-label={`${secao.itens.length} imagens`}>{secao.itens.length}</span>
                      </button>
                    )}
                    {organizando && !renomeando && (
                      <span className="materiais-secao-acoes">
                        <button type="button" className="conversas-botao-icone" onClick={() => moverSecao(indice, indice - 1)} disabled={bloqueado || indice === 0} aria-label={`Subir a seção ${secao.nome}`} title="Subir">
                          <ArrowUp size={14} aria-hidden="true" />
                        </button>
                        <button type="button" className="conversas-botao-icone" onClick={() => moverSecao(indice, indice + 1)} disabled={bloqueado || indice === secoes.length - 1} aria-label={`Descer a seção ${secao.nome}`} title="Descer">
                          <ArrowDown size={14} aria-hidden="true" />
                        </button>
                        <button type="button" className="conversas-botao-icone" onClick={() => setNomeSecao({ id: secao.id, nome: secao.nome })} disabled={bloqueado} aria-label={`Renomear a seção ${secao.nome}`} title="Renomear">
                          <Pencil size={14} aria-hidden="true" />
                        </button>
                        <button type="button" className="conversas-botao-icone materiais-perigo" onClick={() => setExcluindo({ tipo: "secao", secao })} disabled={bloqueado} aria-label={`Excluir a seção ${secao.nome}`} title="Excluir">
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {organizando && (
              nomeSecao && nomeSecao.id === null ? (
                <form className="materiais-form-inline materiais-nova-secao" onSubmit={(e) => { e.preventDefault(); salvarNomeSecao(); }}>
                  <input
                    autoFocus
                    className="conversas-modal-input"
                    aria-label="Nome da nova seção"
                    placeholder="Nome da seção"
                    maxLength={TAMANHO_MAXIMO_NOME_SECAO}
                    value={nomeSecao.nome}
                    onChange={(e) => setNomeSecao({ id: null, nome: e.target.value })}
                    onKeyDown={(e) => escCancela(e, () => setNomeSecao(null))}
                    disabled={bloqueado}
                  />
                  <button type="submit" className="conversas-botao-icone" aria-label="Criar seção" disabled={bloqueado}>
                    <Check size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="conversas-botao-icone" onClick={() => setNomeSecao(null)} disabled={bloqueado} aria-label="Cancelar nova seção" title="Cancelar (Esc)">
                    <X size={16} aria-hidden="true" />
                  </button>
                </form>
              ) : (
                <button type="button" className="conversas-botao-secundario materiais-nova-secao" onClick={() => setNomeSecao({ id: null, nome: "" })} disabled={bloqueado}>
                  <Plus size={16} aria-hidden="true" /> Nova seção
                </button>
              )
            )}
          </nav>

          <section className="materiais-area" aria-label={termo ? "Resultados da busca" : secaoAtiva?.nome ?? "Imagens"}>
            <div className="materiais-area-topo">
              <h3 className="materiais-area-titulo">
                {termo ? `Resultados para "${busca.trim()}"` : secaoAtiva?.nome ?? "Nenhuma seção"}
              </h3>
              {organizando && secaoAtiva && !termo && (
                <>
                  <input
                    ref={seletorNovasRef}
                    type="file"
                    accept={TIPOS_IMAGEM_MATERIAL.join(",")}
                    multiple
                    hidden
                    onChange={(e) => {
                      void adicionarArquivos(Array.from(e.target.files ?? []));
                      e.target.value = "";
                    }}
                  />
                  <button type="button" className="conversas-botao-primario" onClick={() => seletorNovasRef.current?.click()} disabled={bloqueado}>
                    <ImagePlus size={16} aria-hidden="true" /> Adicionar imagens
                  </button>
                  <button
                    type="button"
                    className="conversas-botao-secundario"
                    onClick={() => setNovoDrop({ titulo: "", link: "", capa: null, erro: "" })}
                    disabled={bloqueado || !!novoDrop}
                  >
                    <Clapperboard size={16} aria-hidden="true" /> Adicionar Drop
                  </button>
                </>
              )}
            </div>
            {organizando && secaoAtiva && !termo && novoDrop && (
              <form
                className="materiais-novo-drop"
                aria-label={`Novo Drop em ${secaoAtiva.nome}`}
                onSubmit={(e) => { e.preventDefault(); salvarDrop(); }}
                onKeyDown={(e) => escCancela(e, () => setNovoDrop(null))}
                noValidate
              >
                <div className="materiais-novo-drop-campos">
                  <label htmlFor={dropTituloId} className="conversas-modal-label">Título</label>
                  <input
                    id={dropTituloId}
                    autoFocus
                    className="conversas-modal-input"
                    placeholder="Ex.: Relatório de Abastecimento"
                    maxLength={TAMANHO_MAXIMO_TITULO_MATERIAL}
                    value={novoDrop.titulo}
                    onChange={(e) => setNovoDrop({ ...novoDrop, titulo: e.target.value, erro: "" })}
                    aria-describedby={novoDrop.erro ? dropErroId : undefined}
                    disabled={bloqueado}
                  />
                  <label htmlFor={dropLinkId} className="conversas-modal-label">Link do vídeo</label>
                  <input
                    id={dropLinkId}
                    type="url"
                    inputMode="url"
                    className="conversas-modal-input"
                    placeholder="https://www.youtube.com/watch?v=…"
                    maxLength={TAMANHO_MAXIMO_LINK_MATERIAL}
                    value={novoDrop.link}
                    onChange={(e) => setNovoDrop({ ...novoDrop, link: e.target.value, erro: "" })}
                    aria-describedby={novoDrop.erro ? dropErroId : undefined}
                    disabled={bloqueado}
                  />
                  <span id={dropCapaId} className="conversas-modal-label">Capa (opcional)</span>
                  <div className="materiais-novo-drop-capa">
                    <input
                      ref={seletorCapaRef}
                      type="file"
                      accept={TIPOS_IMAGEM_MATERIAL.join(",")}
                      hidden
                      onChange={(e) => {
                        escolherCapaDrop(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    <button type="button" className="conversas-botao-secundario" onClick={() => seletorCapaRef.current?.click()} disabled={bloqueado} aria-describedby={dropCapaId}>
                      <ImagePlus size={16} aria-hidden="true" /> {novoDrop.capa ? "Trocar capa" : "Escolher capa"}
                    </button>
                    {novoDrop.capa ? (
                      <>
                        <span className="materiais-novo-drop-arquivo" title={novoDrop.capa.name}>{novoDrop.capa.name}</span>
                        <button type="button" className="conversas-botao-icone" onClick={() => setNovoDrop({ ...novoDrop, capa: null, erro: "" })} disabled={bloqueado} aria-label="Remover a capa escolhida" title="Remover capa">
                          <X size={14} aria-hidden="true" />
                        </button>
                      </>
                    ) : (
                      <span className="conversas-modal-ajuda">Sem capa, usamos a imagem do vídeo do YouTube (ou cole um print com Ctrl+V).</span>
                    )}
                  </div>
                </div>
                {novoDrop.erro && (
                  <p id={dropErroId} className="conversas-modal-erro" role="alert">{novoDrop.erro}</p>
                )}
                <div className="materiais-novo-drop-acoes">
                  <button type="button" className="conversas-botao-secundario" onClick={() => setNovoDrop(null)} disabled={bloqueado}>
                    Cancelar
                  </button>
                  <button type="submit" className="conversas-botao-primario" disabled={bloqueado}>
                    <Check size={16} aria-hidden="true" /> {ocupado ?? "Adicionar Drop"}
                  </button>
                </div>
              </form>
            )}
            {organizando && secaoAtiva && !termo && (
              <p className="conversas-modal-ajuda">
                JPG, PNG ou WEBP até 8 MB. O título vem do nome do arquivo; também dá para colar um print (Ctrl+V).
              </p>
            )}

            {secoes.length === 0 ? (
              <p className="materiais-vazio">
                Nenhum material ainda. {organizando ? "Crie a primeira seção ao lado." : "Clique em Organizar para criar a primeira seção."}
              </p>
            ) : itensVisiveis.length === 0 ? (
              <p className="materiais-vazio">
                {termo
                  ? `Nenhum material encontrado para "${busca.trim()}".`
                  : organizando
                    ? "Esta seção está vazia. Adicione imagens pelo botão acima."
                    : "Esta seção está vazia. Use Organizar para adicionar imagens."}
              </p>
            ) : (
              grupos.map((grupo) => (
              <div key={grupo.chave} className={`materiais-grupo materiais-grupo-${grupo.chave}`}>
                {grupo.titulo && (
                  <h4 className="materiais-grupo-titulo">
                    <Link2 size={16} aria-hidden="true" /> {grupo.titulo}
                    <span className="materiais-grupo-ajuda">o link vai para o campo de mensagem</span>
                  </h4>
                )}
              <ul className="materiais-grade" aria-label={grupo.titulo ?? "Imagens"}>
                {grupo.itens.map((item, indice) => {
                  const posicao = selecionados.indexOf(item.id);
                  const marcado = posicao >= 0;
                  const editandoTitulo = tituloItem?.id === item.id;
                  const editandoLink = linkItem?.id === item.id;
                  return (
                    <li key={item.id} className={`materiais-card${marcado && !organizando ? " selecionado" : ""}`}>
                      {organizando ? (
                        <button type="button" className="materiais-card-imagem" onClick={() => void abrirAmpliada(item)} aria-label={`Ampliar ${item.titulo}`}>
                          <Miniatura item={item} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="materiais-card-imagem"
                          aria-pressed={marcado}
                          aria-label={`${marcado ? "Tirar da seleção" : "Selecionar"}: ${item.titulo}${item.link ? " (link para o campo de mensagem)" : ""}`}
                          onClick={() => alternarSelecao(item.id)}
                          disabled={enviando || (!marcado && noLimite)}
                        >
                          <Miniatura item={item} />
                          {marcado && <span className="materiais-card-ordem" aria-hidden="true">{posicao + 1}</span>}
                        </button>
                      )}
                      {editandoTitulo ? (
                        <form className="materiais-form-inline" onSubmit={(e) => { e.preventDefault(); salvarTitulo(); }}>
                          <input
                            autoFocus
                            className="conversas-modal-input"
                            aria-label="Título da imagem"
                            maxLength={TAMANHO_MAXIMO_TITULO_MATERIAL}
                            value={tituloItem.titulo}
                            onChange={(e) => setTituloItem({ id: item.id, titulo: e.target.value })}
                            onKeyDown={(e) => escCancela(e, () => setTituloItem(null))}
                            disabled={bloqueado}
                          />
                          <button type="submit" className="conversas-botao-icone" aria-label="Salvar título" disabled={bloqueado}>
                            <Check size={16} aria-hidden="true" />
                          </button>
                          <button type="button" className="conversas-botao-icone" onClick={() => setTituloItem(null)} disabled={bloqueado} aria-label="Cancelar renomear imagem" title="Cancelar (Esc)">
                            <X size={16} aria-hidden="true" />
                          </button>
                        </form>
                      ) : editandoLink ? (
                        <form className="materiais-form-inline" onSubmit={(e) => { e.preventDefault(); salvarLink(); }}>
                          <input
                            autoFocus
                            type="url"
                            inputMode="url"
                            className="conversas-modal-input"
                            aria-label={`Link de ${item.titulo} (vazio remove)`}
                            placeholder="https://… (vazio remove o link)"
                            maxLength={TAMANHO_MAXIMO_LINK_MATERIAL}
                            value={linkItem.link}
                            onChange={(e) => setLinkItem({ id: item.id, link: e.target.value })}
                            onKeyDown={(e) => escCancela(e, () => setLinkItem(null))}
                            disabled={bloqueado}
                          />
                          <button type="submit" className="conversas-botao-icone" aria-label="Salvar link" disabled={bloqueado}>
                            <Check size={16} aria-hidden="true" />
                          </button>
                          <button type="button" className="conversas-botao-icone" onClick={() => setLinkItem(null)} disabled={bloqueado} aria-label="Cancelar edição do link" title="Cancelar (Esc)">
                            <X size={16} aria-hidden="true" />
                          </button>
                        </form>
                      ) : (
                        <div className="materiais-card-texto">
                          <span className="materiais-card-titulo" title={item.titulo}>{item.titulo}</span>
                          {organizando && item.link && (
                            <a className="materiais-card-url" href={item.link} target="_blank" rel="noopener noreferrer" title={item.link}>
                              {item.link}
                            </a>
                          )}
                          {termo && <span className="materiais-card-secao">{nomeDaSecao.get(item.secaoId)}</span>}
                        </div>
                      )}
                      {!organizando && (
                        <button type="button" className="conversas-botao-icone materiais-card-ampliar" onClick={() => void abrirAmpliada(item)} aria-label={`Ampliar ${item.titulo}`} title="Ampliar">
                          <Maximize2 size={14} aria-hidden="true" />
                        </button>
                      )}
                      {organizando && !editandoTitulo && !editandoLink && (
                        <div className="materiais-card-acoes">
                          {!termo && (
                            <>
                              <button type="button" className="conversas-botao-icone" onClick={() => moverItem(item, -1)} disabled={bloqueado || indice === 0} aria-label={`Mover ${item.titulo} para antes`} title="Mover para antes">
                                <ChevronLeft size={14} aria-hidden="true" />
                              </button>
                              <button type="button" className="conversas-botao-icone" onClick={() => moverItem(item, 1)} disabled={bloqueado || indice === grupo.itens.length - 1} aria-label={`Mover ${item.titulo} para depois`} title="Mover para depois">
                                <ChevronRight size={14} aria-hidden="true" />
                              </button>
                            </>
                          )}
                          <button type="button" className="conversas-botao-icone" onClick={() => { setLinkItem(null); setTituloItem({ id: item.id, titulo: item.titulo }); }} disabled={bloqueado} aria-label={`Renomear ${item.titulo}`} title="Renomear">
                            <Pencil size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="conversas-botao-icone"
                            onClick={() => {
                              setTituloItem(null);
                              setLinkItem({ id: item.id, link: item.link ?? "" });
                            }}
                            disabled={bloqueado}
                            aria-label={item.link ? `Editar o link de ${item.titulo}` : `Adicionar link a ${item.titulo}`}
                            title={item.link ? "Editar link" : "Adicionar link (a imagem vira capa e o link vai para o campo de mensagem)"}
                          >
                            <Link2 size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="conversas-botao-icone"
                            onClick={() => {
                              trocandoRef.current = item.id;
                              seletorTrocaRef.current?.click();
                            }}
                            disabled={bloqueado}
                            aria-label={`Trocar a imagem de ${item.titulo}`}
                            title="Trocar imagem"
                          >
                            <Replace size={14} aria-hidden="true" />
                          </button>
                          <button type="button" className="conversas-botao-icone materiais-perigo" onClick={() => setExcluindo({ tipo: "item", item })} disabled={bloqueado} aria-label={`Excluir ${item.titulo}`} title="Excluir">
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                          <select
                            className="materiais-mover-secao"
                            aria-label={`Seção de ${item.titulo}`}
                            title="Mover para outra seção"
                            value={item.secaoId}
                            onChange={(e) => moverParaSecao(item, e.target.value)}
                            disabled={bloqueado || secoes.length < 2}
                          >
                            {secoes.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
                          </select>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              </div>
              ))
            )}
          </section>
        </div>
      )}

      <input
        ref={seletorTrocaRef}
        type="file"
        accept={TIPOS_IMAGEM_MATERIAL.join(",")}
        hidden
        onChange={(e) => {
          trocarImagem(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {(erro || ocupado) && (
        <p className={ocupado ? "materiais-status" : "conversas-modal-erro materiais-erro"} role={ocupado ? "status" : "alert"}>
          {ocupado ?? erro}
        </p>
      )}

      {!organizando && secoes && (
        <form className="materiais-rodape" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
          <p className="materiais-contagem" aria-live="polite">
            {selecionados.length === 0
              ? `Escolha até ${MAXIMO_MATERIAIS_POR_ENVIO} materiais para ${nomeContato}.`
              : `${selecionados.length} de ${MAXIMO_MATERIAIS_POR_ENVIO} selecionado(s)${noLimite ? " (limite)" : ""}` +
                (linksSelecionados === 0
                  ? ", enviados na ordem numerada."
                  : imagensSelecionadas === 0
                    ? ". Os links vão para o campo de mensagem, para você conferir e enviar."
                    : ". As imagens são enviadas agora; os links vão para o campo de mensagem.")}
            {selecionados.length > 0 && (
              <button type="button" className="materiais-limpar" onClick={() => setSelecionados([])} disabled={enviando}>
                Limpar seleção
              </button>
            )}
          </p>
          {(imagensSelecionadas > 0 || selecionados.length === 0) && (
            <>
              <label htmlFor={legendaId} className="sr-only">Legenda (vai com a primeira imagem)</label>
              <input
                id={legendaId}
                className="conversas-modal-input materiais-legenda"
                placeholder="Legenda opcional (vai com a primeira imagem)"
                maxLength={4096}
                value={legenda}
                onChange={(e) => setLegenda(e.target.value)}
                disabled={enviando}
              />
            </>
          )}
          <button
            type="submit"
            className="conversas-botao-primario"
            disabled={!podeEnviar || enviando || selecionados.length === 0}
            title={podeEnviar ? undefined : "WhatsApp desconectado"}
          >
            {imagensSelecionadas === 0 && linksSelecionados > 0
              ? <Link2 size={16} aria-hidden="true" />
              : <Send size={16} aria-hidden="true" />}
            {enviando
              ? "Enviando…"
              : imagensSelecionadas === 0 && linksSelecionados > 0
                ? linksSelecionados > 1 ? "Colocar links no campo" : "Colocar link no campo"
                : imagensSelecionadas > 1 ? `Enviar ${imagensSelecionadas} imagens` : "Enviar"}
          </button>
        </form>
      )}

      {excluindo && (
        <ConfirmacaoModal
          titulo={excluindo.tipo === "secao" ? `Excluir a seção "${excluindo.secao.nome}"?` : "Excluir esta imagem?"}
          descricao={
            excluindo.tipo === "secao"
              ? excluindo.secao.itens.length
                ? `As ${excluindo.secao.itens.length} imagens desta seção também serão excluídas dos materiais de toda a equipe. Mensagens já enviadas aos clientes não mudam. Não dá para desfazer.`
                : "A seção está vazia e sai da lista de toda a equipe."
              : `"${excluindo.item.titulo}" sai dos materiais de toda a equipe. Mensagens já enviadas aos clientes não mudam. Não dá para desfazer.`
          }
          textoConfirmar={excluindo.tipo === "secao" ? "Excluir seção" : "Excluir imagem"}
          textoCancelar="Voltar"
          destrutivo
          onConfirmar={confirmarExclusao}
          onCancelar={() => {
            if (!ocupado) setExcluindo(null);
          }}
        />
      )}

      {ampliada && itensPorId.has(ampliada.item.id) && (
        <VisualizadorImagem
          url={ampliada.url}
          descricao={ampliada.item.titulo}
          legenda={`${ampliada.item.titulo} · ${nomeDaSecao.get(ampliada.item.secaoId) ?? ""}${ampliada.item.link ? ` · ${ampliada.item.link}` : ""}`}
          onBaixar={() => baixar(ampliada.item, ampliada.url)}
          onFechar={() => setAmpliada(null)}
        />
      )}
    </dialog>
  );
}
