import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Ban, FileText, Forward, Link2, MessagesSquare, Paperclip, Pencil, RefreshCw, Reply, Search, Send, Smile, SquarePen, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { ConfirmacaoModal } from "../../components/ConfirmacaoModal";
import {
  TAMANHO_MAXIMO_ANEXO,
  apagarMensagemChat,
  conectarSocketWhatsApp,
  editarMensagemChat,
  enviarMensagemChat,
  enviarMidiaChat,
  listarConversasChat,
  listarMensagensChat,
  marcarConversaChatComoLida,
  reagirMensagemChat,
  type ConversaChat,
  type EventoChat,
  type MensagemChat,
} from "../../services/conversasWhatsApp";
import type { WhatsAppSessionState } from "../../services/whatsapp";
import { invalidarCacheEmpresas } from "../../services/empresas";
import {
  autorUltimaMensagem,
  diaBrasilia,
  formatarTamanho,
  horaBrasilia,
  horarioLista,
  normalizarBusca,
  removerAssinatura,
  removerAssinaturaPrevia,
  resumoCitacao,
  rotuloDia,
  semFormatacaoWhatsApp,
  subtituloConversa,
  telefoneConversa,
  tituloConversa,
} from "./formatacaoChat";
import { AcoesMensagem, type AcaoMensagem } from "./AcoesMensagem";
import { AvatarContato } from "./AvatarContato";
import { CitacaoMensagem } from "./CitacaoMensagem";
import { EncaminharModal } from "./EncaminharModal";
import { MidiaMensagem } from "./MidiaMensagem";
import { NovaConversaModal } from "./NovaConversaModal";
import { ReacoesMensagem } from "./ReacoesMensagem";
import { SeletorEmoji } from "./SeletorEmoji";
import { posicaoSeletorEmoji, type PosicaoSeletor } from "./emojis";
import { StatusEntrega } from "./StatusEntrega";
import { TextoWhatsApp } from "./TextoWhatsApp";
import { VincularConversaModal } from "./VincularConversaModal";
import "./Conversas.css";

type Filtro = "todas" | "naoLidas" | "semVinculo";

interface MensagensConversa {
  itens: MensagemChat[];
  /** Se ainda pode haver mensagens mais antigas no servidor. */
  temMais: boolean;
}

const TAMANHO_PAGINA = 50;

function ordenarConversas(lista: ConversaChat[]): ConversaChat[] {
  return [...lista].sort((a, b) => (b.ultimaMensagemEm ?? 0) - (a.ultimaMensagemEm ?? 0) || a.id.localeCompare(b.id));
}

/** Conteúdo do arquivo em base64, sem o prefixo `data:`. */
function lerComoBase64(arquivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => {
      const resultado = String(leitor.result ?? "");
      resolve(resultado.slice(resultado.indexOf(",") + 1));
    };
    leitor.onerror = () => reject(new Error("Não foi possível ler o arquivo escolhido. Tente de novo."));
    leitor.readAsDataURL(arquivo);
  });
}

function compararMensagens(a: MensagemChat, b: MensagemChat): number {
  return a.enviadaEm - b.enviadaEm || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Junta mensagens sem repetir ids (o envio e o evento do socket trazem a mesma mensagem). */
function mesclarMensagens(atuais: MensagemChat[], novas: MensagemChat[]): MensagemChat[] {
  const porId = new Map(atuais.map((m) => [m.id, m]));
  for (const mensagem of novas) porId.set(mensagem.id, { ...porId.get(mensagem.id), ...mensagem });
  return Array.from(porId.values()).sort(compararMensagens);
}

export function Conversas() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selecionadaId = searchParams.get("conversa");

  const [conversas, setConversas] = useState<ConversaChat[] | null>(null);
  const [erroLista, setErroLista] = useState("");
  const [atualizandoLista, setAtualizandoLista] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");

  const [mensagens, setMensagens] = useState<Record<string, MensagensConversa>>({});
  /** Erro ao carregar o histórico, por conversa (o "carregando" é derivado: sem itens e sem erro). */
  const [errosMensagens, setErrosMensagens] = useState<Record<string, string>>({});
  const [carregandoAnteriores, setCarregandoAnteriores] = useState(false);

  const [rascunhos, setRascunhos] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState("");
  /** Arquivo escolhido para enviar, preso à conversa em que foi anexado. */
  const [anexo, setAnexo] = useState<{ conversaId: string; arquivo: File } | null>(null);
  const seletorArquivoRef = useRef<HTMLInputElement>(null);

  const [sessao, setSessao] = useState<WhatsAppSessionState | null>(null);
  const [erroSocket, setErroSocket] = useState("");
  const [vinculando, setVinculando] = useState<ConversaChat | null>(null);

  const { user } = useAuth();
  const uid = user?.uid ?? null;
  /** Mensagem sendo respondida (citada), presa à conversa em que a resposta começou. */
  const [resposta, setResposta] = useState<MensagemChat | null>(null);
  /** Mensagem própria em edição: o campo passa a mostrar o texto dela. */
  const [edicao, setEdicao] = useState<{ mensagem: MensagemChat; texto: string } | null>(null);
  const [apagando, setApagando] = useState<MensagemChat | null>(null);
  const [apagandoEmAndamento, setApagandoEmAndamento] = useState(false);
  const [encaminhando, setEncaminhando] = useState<MensagemChat | null>(null);
  /** Mensagem destacada depois de clicar numa citação. */
  const [destaqueId, setDestaqueId] = useState<string | null>(null);
  /** Seletor de emojis aberto: para o campo da conversa ou para reagir a uma mensagem. */
  const [seletorEmoji, setSeletorEmoji] = useState<
    | { modo: "campo"; conversaId: string; posicao: PosicaoSeletor }
    | { modo: "reacao"; mensagem: MensagemChat; posicao: PosicaoSeletor }
    | null
  >(null);
  /** Mensagens com reação a caminho do WhatsApp (evita cliques repetidos). */
  const reagindoRef = useRef(new Set<string>());
  const [novaConversa, setNovaConversa] = useState(false);

  const selecionadaRef = useRef(selecionadaId);
  useEffect(() => {
    selecionadaRef.current = selecionadaId;
  }, [selecionadaId]);
  const listaMensagensRef = useRef<HTMLDivElement>(null);
  const campoRef = useRef<HTMLTextAreaElement>(null);
  const estavaNoFimRef = useRef(true);
  const alturaAntesAnterioresRef = useRef<number | null>(null);
  const marcandoLidaRef = useRef(new Set<string>());

  const conversaSelecionada = useMemo(
    () => conversas?.find((c) => c.id === selecionadaId) ?? null,
    [conversas, selecionadaId],
  );

  const atualizarConversa = useCallback((conversa: ConversaChat) => {
    setConversas((lista) => ordenarConversas([...(lista ?? []).filter((c) => c.id !== conversa.id), conversa]));
  }, []);

  const carregarConversas = useCallback(async (opcoes: { recarregarVinculos?: boolean } = {}) => {
    setAtualizandoLista(true);
    try {
      const lista = await listarConversasChat(opcoes);
      setConversas(ordenarConversas(lista));
      setErroLista("");
    } catch (erro) {
      setErroLista(erro instanceof Error ? erro.message : "Não foi possível carregar as conversas.");
    } finally {
      setAtualizandoLista(false);
    }
  }, []);

  const marcarComoLida = useCallback(async (conversaId: string) => {
    if (marcandoLidaRef.current.has(conversaId)) return;
    marcandoLidaRef.current.add(conversaId);
    try {
      atualizarConversa(await marcarConversaChatComoLida(conversaId));
    } catch {
      // Sem impacto para quem lê: o contador volta a ser zerado na próxima abertura.
    } finally {
      marcandoLidaRef.current.delete(conversaId);
    }
  }, [atualizarConversa]);

  const buscandoMensagensRef = useRef(new Set<string>());
  // O estado só muda na resposta da requisição, então pode ser chamado ao abrir a conversa.
  const carregarMensagens = useCallback((conversaId: string) => {
    if (buscandoMensagensRef.current.has(conversaId)) return;
    buscandoMensagensRef.current.add(conversaId);
    listarMensagensChat(conversaId)
      .then((itens) => {
        estavaNoFimRef.current = true;
        setMensagens((atual) => ({
          ...atual,
          [conversaId]: { itens: mesclarMensagens(atual[conversaId]?.itens ?? [], itens), temMais: itens.length >= TAMANHO_PAGINA },
        }));
        setErrosMensagens((atual) => ({ ...atual, [conversaId]: "" }));
      })
      .catch((erro) => {
        const texto = erro instanceof Error ? erro.message : "Não foi possível carregar as mensagens.";
        setErrosMensagens((atual) => ({ ...atual, [conversaId]: texto }));
      })
      .finally(() => {
        buscandoMensagensRef.current.delete(conversaId);
      });
  }, []);

  // Carga inicial. Se a página abriu direto numa conversa com não lidas, já marca como lida.
  useEffect(() => {
    let ativo = true;
    listarConversasChat()
      .then((lista) => {
        if (!ativo) return;
        setConversas(ordenarConversas(lista));
        setErroLista("");
        const aberta = lista.find((c) => c.id === selecionadaRef.current);
        if (aberta && aberta.naoLidas > 0 && document.visibilityState === "visible") marcarComoLida(aberta.id);
      })
      .catch((erro) => {
        if (ativo) setErroLista(erro instanceof Error ? erro.message : "Não foi possível carregar as conversas.");
      });
    return () => {
      ativo = false;
    };
  }, [marcarComoLida]);

  // Tempo real: status do WhatsApp e mensagens novas de qualquer conversa.
  useEffect(() => {
    const socket = conectarSocketWhatsApp();
    let jaConectou = false;

    socket.on("connect", () => {
      setErroSocket("");
      // Na reconexão, busca o que pode ter chegado enquanto o socket esteve fora.
      if (jaConectou) {
        carregarConversas();
        const aberta = selecionadaRef.current;
        if (aberta) carregarMensagens(aberta);
      }
      jaConectou = true;
    });
    socket.on("connect_error", (erro) => {
      if (erro.message === "nao_autorizado") {
        socket.disconnect();
        setErroSocket("Seu acesso às conversas foi recusado. Entre novamente no Radar.");
      } else {
        setErroSocket("Sem conexão em tempo real com o WhatsApp. Tentando reconectar…");
      }
    });
    socket.on("whatsapp-status", (estado: WhatsAppSessionState) => setSessao(estado));
    socket.on("whatsapp-chat", (evento: EventoChat) => {
      atualizarConversa(evento.conversa);
      if (evento.tipo !== "mensagem") return;
      const { mensagem } = evento;
      setMensagens((atual) => {
        const existente = atual[mensagem.conversaId];
        if (!existente) return atual;
        return { ...atual, [mensagem.conversaId]: { ...existente, itens: mesclarMensagens(existente.itens, [mensagem]) } };
      });
      if (
        !mensagem.deMim &&
        mensagem.conversaId === selecionadaRef.current &&
        document.visibilityState === "visible"
      ) {
        marcarComoLida(mensagem.conversaId);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [atualizarConversa, carregarConversas, carregarMensagens, marcarComoLida]);

  // Ao abrir uma conversa (clique, link ou voltar do navegador), carrega o histórico uma vez.
  const historicoCarregado = selecionadaId ? !!mensagens[selecionadaId] : true;
  const historicoComErro = selecionadaId ? !!errosMensagens[selecionadaId] : false;
  useEffect(() => {
    if (selecionadaId && !historicoCarregado && !historicoComErro) carregarMensagens(selecionadaId);
  }, [selecionadaId, historicoCarregado, historicoComErro, carregarMensagens]);

  // Voltar para a aba com a conversa aberta conta como leitura.
  useEffect(() => {
    function aoMudarVisibilidade() {
      const aberta = selecionadaRef.current;
      if (document.visibilityState !== "visible" || !aberta) return;
      const conversa = conversas?.find((c) => c.id === aberta);
      if (conversa && conversa.naoLidas > 0) marcarComoLida(aberta);
    }
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    return () => document.removeEventListener("visibilitychange", aoMudarVisibilidade);
  }, [conversas, marcarComoLida]);

  const mensagensAbertas = selecionadaId ? mensagens[selecionadaId] : undefined;

  // Rolagem: vai ao fim ao abrir e quando chega mensagem com o usuário já no fim;
  // ao carregar anteriores, mantém a posição de leitura.
  useLayoutEffect(() => {
    const lista = listaMensagensRef.current;
    if (!lista) return;
    if (alturaAntesAnterioresRef.current !== null) {
      lista.scrollTop = lista.scrollHeight - alturaAntesAnterioresRef.current;
      alturaAntesAnterioresRef.current = null;
      return;
    }
    if (estavaNoFimRef.current) lista.scrollTop = lista.scrollHeight;
  }, [mensagensAbertas]);

  async function carregarAnteriores() {
    if (!selecionadaId || !mensagensAbertas?.itens.length) return;
    const conversaId = selecionadaId;
    setCarregandoAnteriores(true);
    try {
      const [maisAntiga] = mensagensAbertas.itens;
      const anteriores = await listarMensagensChat(conversaId, maisAntiga);
      alturaAntesAnterioresRef.current = listaMensagensRef.current?.scrollHeight ?? null;
      setMensagens((atual) => {
        const existente = atual[conversaId] ?? { itens: [], temMais: true };
        return {
          ...atual,
          [conversaId]: { itens: mesclarMensagens(existente.itens, anteriores), temMais: anteriores.length >= TAMANHO_PAGINA },
        };
      });
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível carregar mensagens anteriores.");
    } finally {
      setCarregandoAnteriores(false);
    }
  }

  const whatsappConectado = sessao?.status === "connected";
  const rascunho = selecionadaId ? rascunhos[selecionadaId] ?? "" : "";
  const anexoAtual = anexo && anexo.conversaId === selecionadaId ? anexo.arquivo : null;
  const respostaAtual = resposta && resposta.conversaId === selecionadaId ? resposta : null;
  const edicaoAtual = edicao && edicao.mensagem.conversaId === selecionadaId ? edicao : null;
  const nomeContatoAberto = conversaSelecionada ? tituloConversa(conversaSelecionada) : "Contato";

  /** Troca a mensagem na conversa aberta pela versão devolvida pelo servidor. */
  function aplicarMensagem(mensagem: MensagemChat) {
    setMensagens((atual) => {
      const existente = atual[mensagem.conversaId];
      if (!existente) return atual;
      return { ...atual, [mensagem.conversaId]: { ...existente, itens: mesclarMensagens(existente.itens, [mensagem]) } };
    });
  }

  function tratarAcao(acao: AcaoMensagem, mensagem: MensagemChat) {
    setErroEnvio("");
    if (acao === "responder") {
      setEdicao(null);
      setResposta(mensagem);
      campoRef.current?.focus();
    } else if (acao === "editar") {
      setResposta(null);
      setAnexo(null);
      setEdicao({ mensagem, texto: removerAssinatura(mensagem.texto, mensagem.enviadoPorNome) });
      campoRef.current?.focus();
    } else if (acao === "apagar") {
      setApagando(mensagem);
    } else if (acao === "encaminhar") {
      setEncaminhando(mensagem);
    } else if (acao === "reagir") {
      const bolha = listaMensagensRef.current?.querySelector<HTMLElement>(`[data-mensagem-id="${CSS.escape(mensagem.id)}"]`);
      if (!bolha) return;
      setSeletorEmoji({ modo: "reacao", mensagem, posicao: posicaoSeletorEmoji(bolha.getBoundingClientRect(), mensagem.deMim) });
    } else {
      const texto = mensagem.deMim ? removerAssinatura(mensagem.texto, mensagem.enviadoPorNome) : mensagem.texto;
      navigator.clipboard.writeText(texto).then(
        () => toast.success("Texto copiado."),
        () => toast.error("Não foi possível copiar. Selecione o texto e use Ctrl+C."),
      );
    }
  }

  /** Reage pelo número (emoji vazio tira). A tela mostra a versão confirmada pelo servidor. */
  async function reagir(mensagem: MensagemChat, emoji: string) {
    if (reagindoRef.current.has(mensagem.id)) return;
    reagindoRef.current.add(mensagem.id);
    try {
      aplicarMensagem(await reagirMensagemChat(mensagem.id, emoji));
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível reagir à mensagem.");
    } finally {
      reagindoRef.current.delete(mensagem.id);
    }
  }

  /** Põe o emoji onde está o cursor do campo (ou no lugar do trecho selecionado). */
  function inserirEmoji(emoji: string) {
    if (!selecionadaId) return;
    const campo = campoRef.current;
    const valor = edicaoAtual ? edicaoAtual.texto : rascunho;
    const inicio = campo?.selectionStart ?? valor.length;
    const fim = campo?.selectionEnd ?? valor.length;
    const novo = valor.slice(0, inicio) + emoji + valor.slice(fim);
    if (novo.length > 4096) return;
    if (edicaoAtual) setEdicao({ ...edicaoAtual, texto: novo });
    else setRascunhos((atual) => ({ ...atual, [selecionadaId]: novo }));
    // O cursor fica depois do emoji, para o próximo entrar em seguida.
    const posicao = inicio + emoji.length;
    requestAnimationFrame(() => campo?.setSelectionRange(posicao, posicao));
  }

  /** Rola até a mensagem citada e a destaca por alguns segundos. */
  function irParaMensagem(id: string) {
    const alvo = listaMensagensRef.current?.querySelector<HTMLElement>(`[data-mensagem-id="${CSS.escape(id)}"]`);
    if (!alvo) {
      toast.info("A mensagem respondida é mais antiga. Use \"Carregar mensagens anteriores\" para vê-la.");
      return;
    }
    alvo.scrollIntoView({ behavior: "smooth", block: "center" });
    setDestaqueId(id);
  }

  useEffect(() => {
    if (!destaqueId) return;
    const timer = setTimeout(() => setDestaqueId(null), 2500);
    return () => clearTimeout(timer);
  }, [destaqueId]);

  async function salvarEdicao() {
    if (!edicaoAtual || enviando) return;
    const texto = edicaoAtual.texto.trim();
    if (!texto) {
      setErroEnvio("A mensagem editada não pode ficar vazia. Para tirar a mensagem, use \"Apagar para todos\".");
      return;
    }
    setEnviando(true);
    setErroEnvio("");
    try {
      aplicarMensagem(await editarMensagemChat(edicaoAtual.mensagem.id, texto));
      setEdicao(null);
      toast.success("Mensagem editada.");
    } catch (erro) {
      setErroEnvio(erro instanceof Error ? erro.message : "Não foi possível editar a mensagem.");
    } finally {
      setEnviando(false);
      campoRef.current?.focus();
    }
  }

  async function confirmarApagar() {
    if (!apagando || apagandoEmAndamento) return;
    setApagandoEmAndamento(true);
    try {
      aplicarMensagem(await apagarMensagemChat(apagando.id));
      if (resposta?.id === apagando.id) setResposta(null);
      if (edicao?.mensagem.id === apagando.id) setEdicao(null);
      toast.success("Mensagem apagada para todos.");
      setApagando(null);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível apagar a mensagem.");
      setApagando(null);
    } finally {
      setApagandoEmAndamento(false);
    }
  }

  function escolherAnexo(arquivo: File | undefined) {
    if (!arquivo || !selecionadaId) return;
    if (arquivo.size === 0) {
      setErroEnvio("O arquivo escolhido está vazio.");
      return;
    }
    if (arquivo.size > TAMANHO_MAXIMO_ANEXO) {
      setErroEnvio(`"${arquivo.name}" tem ${formatarTamanho(arquivo.size)}. O limite é 16 MB: envie um arquivo menor ou mande pelo celular.`);
      return;
    }
    setErroEnvio("");
    setAnexo({ conversaId: selecionadaId, arquivo });
    campoRef.current?.focus();
  }

  async function enviar() {
    if (edicaoAtual) {
      await salvarEdicao();
      return;
    }
    if (!selecionadaId || enviando) return;
    const texto = rascunho.trim();
    const arquivo = anexoAtual;
    if (!texto && !arquivo) return;
    const conversaId = selecionadaId;
    const citadaId = respostaAtual?.id;
    setEnviando(true);
    setErroEnvio("");
    try {
      const mensagem = arquivo
        ? await enviarMidiaChat(
          conversaId,
          { base64: await lerComoBase64(arquivo), mime: arquivo.type || "application/octet-stream", nome: arquivo.name },
          texto,
          citadaId,
        )
        : await enviarMensagemChat(conversaId, texto, citadaId);
      estavaNoFimRef.current = true;
      setMensagens((atual) => {
        const existente = atual[conversaId] ?? { itens: [], temMais: false };
        return { ...atual, [conversaId]: { ...existente, itens: mesclarMensagens(existente.itens, [mensagem]) } };
      });
      setRascunhos((atual) => ({ ...atual, [conversaId]: "" }));
      if (arquivo) setAnexo(null);
      if (citadaId) setResposta(null);
    } catch (erro) {
      // O texto e o anexo ficam no campo para tentar de novo.
      setErroEnvio(erro instanceof Error ? erro.message : "Não foi possível enviar a mensagem.");
    } finally {
      setEnviando(false);
      campoRef.current?.focus();
    }
  }

  function abrirConversa(id: string) {
    setErroEnvio("");
    estavaNoFimRef.current = true;
    setSearchParams({ conversa: id }, { replace: !!selecionadaId });
    const conversa = conversas?.find((c) => c.id === id);
    if (conversa && conversa.naoLidas > 0) marcarComoLida(id);
  }

  function conversaIniciada(conversa: ConversaChat) {
    setNovaConversa(false);
    atualizarConversa(conversa);
    // Limpa busca e filtros para a conversa aparecer marcada na lista.
    setBusca("");
    setFiltro("todas");
    abrirConversa(conversa.id);
  }

  function tentarCarregarMensagens(conversaId: string) {
    setErrosMensagens((atual) => ({ ...atual, [conversaId]: "" }));
    carregarMensagens(conversaId);
  }

  function voltarParaLista() {
    setSearchParams({}, { replace: true });
  }

  const contagens = useMemo(() => ({
    naoLidas: (conversas ?? []).filter((c) => c.naoLidas > 0).length,
    semVinculo: (conversas ?? []).filter((c) => c.vinculos.length === 0).length,
  }), [conversas]);

  const conversasVisiveis = useMemo(() => {
    const termo = normalizarBusca(busca);
    const digitos = busca.replace(/\D/g, "");
    return (conversas ?? []).filter((c) => {
      if (filtro === "naoLidas" && c.naoLidas === 0) return false;
      if (filtro === "semVinculo" && c.vinculos.length > 0) return false;
      if (!termo) return true;
      const textos = [tituloConversa(c), c.nomeContato ?? "", ...c.vinculos.map((v) => v.nomeEmpresa)];
      if (textos.some((t) => normalizarBusca(t).includes(termo))) return true;
      return digitos.length >= 3 && (c.telefone ?? "").includes(digitos);
    });
  }, [conversas, busca, filtro]);

  const avisoConexao = erroSocket
    ? erroSocket
    : sessao && !whatsappConectado
      ? sessao.status === "qrcode"
        ? "O WhatsApp está aguardando a leitura do QR Code."
        : sessao.status === "authenticating"
          ? "O WhatsApp está conectando. As mensagens aparecem assim que terminar."
          : "O WhatsApp está desconectado. Mensagens novas não chegam e o envio fica bloqueado."
      : "";

  function renderizarLista() {
    if (erroLista && !conversas) {
      return (
        <div className="conversas-estado" role="alert">
          <p>{erroLista}</p>
          <button type="button" className="conversas-botao-secundario" onClick={() => carregarConversas()}>
            Tentar de novo
          </button>
        </div>
      );
    }
    if (!conversas) return <p className="conversas-estado">Carregando conversas…</p>;
    if (conversas.length === 0) {
      return (
        <p className="conversas-estado">
          Nenhuma conversa ainda. As mensagens trocadas pelo WhatsApp conectado aparecem aqui.
        </p>
      );
    }
    if (conversasVisiveis.length === 0) {
      return (
        <div className="conversas-estado">
          <p>Nenhuma conversa encontrada com esse filtro.</p>
          <button
            type="button"
            className="conversas-botao-secundario"
            onClick={() => {
              setBusca("");
              setFiltro("todas");
            }}
          >
            Limpar busca e filtros
          </button>
        </div>
      );
    }
    return (
      <ul className="conversas-lista" aria-label="Conversas">
        {conversasVisiveis.map((conversa) => {
          const subtitulo = subtituloConversa(conversa);
          const ativa = conversa.id === selecionadaId;
          return (
            <li key={conversa.id}>
              <button
                type="button"
                className={`conversas-item${ativa ? " ativa" : ""}${conversa.naoLidas > 0 ? " nao-lida" : ""}`}
                aria-current={ativa ? "true" : undefined}
                onClick={() => abrirConversa(conversa.id)}
              >
                <AvatarContato conversaId={conversa.id} titulo={tituloConversa(conversa)} tamanho={44} />
                <span className="conversas-item-corpo">
                  <span className="conversas-item-topo">
                    <span className="conversas-item-titulo">{tituloConversa(conversa)}</span>
                    <span className="conversas-item-hora">{horarioLista(conversa.ultimaMensagemEm)}</span>
                  </span>
                  <span className="conversas-item-empresa">
                    {subtitulo ?? <span className="conversas-selo-sem-vinculo">Sem vínculo</span>}
                  </span>
                  <span className="conversas-item-rodape">
                    <span className="conversas-item-previa">
                      {conversa.ultimaMensagemDeMim && <StatusEntrega ack={conversa.ultimaMensagemAck} />}
                      {conversa.ultimaMensagemDeMim ? `${autorUltimaMensagem(conversa)}: ` : ""}
                      {semFormatacaoWhatsApp(
                        (conversa.ultimaMensagemDeMim && conversa.ultimaMensagemPrevia
                          ? removerAssinaturaPrevia(conversa.ultimaMensagemPrevia)
                          : conversa.ultimaMensagemPrevia) || "",
                      ) || "Sem mensagens"}
                    </span>
                    {conversa.naoLidas > 0 && (
                      <span className="conversas-item-badge">
                        {conversa.naoLidas}
                        <span className="sr-only"> {conversa.naoLidas === 1 ? "não lida" : "não lidas"}</span>
                      </span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  function renderizarMensagens() {
    if (!selecionadaId) return null;
    if (!mensagensAbertas) {
      const erro = errosMensagens[selecionadaId];
      if (erro) {
        return (
          <div className="conversas-estado" role="alert">
            <p>{erro}</p>
            <button type="button" className="conversas-botao-secundario" onClick={() => tentarCarregarMensagens(selecionadaId)}>
              Tentar de novo
            </button>
          </div>
        );
      }
      return <p className="conversas-estado">Carregando mensagens…</p>;
    }
    if (mensagensAbertas.itens.length === 0) {
      return <p className="conversas-estado">Nenhuma mensagem gravada nesta conversa ainda.</p>;
    }
    let diaAnterior = "";
    return (
      <>
        {mensagensAbertas.temMais && (
          <div className="conversas-anteriores">
            <button
              type="button"
              className="conversas-botao-secundario"
              onClick={carregarAnteriores}
              disabled={carregandoAnteriores}
            >
              {carregandoAnteriores ? "Carregando…" : "Carregar mensagens anteriores"}
            </button>
          </div>
        )}
        {mensagensAbertas.itens.map((mensagem) => {
          const dia = diaBrasilia(mensagem.enviadaEm);
          const mostrarDia = dia !== diaAnterior;
          diaAnterior = dia;
          // A assinatura "*Nome:*" sai para o cliente; aqui o autor já aparece no rodapé.
          const texto = mensagem.deMim ? removerAssinatura(mensagem.texto, mensagem.enviadoPorNome) : mensagem.texto;
          return (
            <Fragment key={mensagem.id}>
              {mostrarDia && (
                <div className="conversas-separador-dia" role="separator">
                  <span>{rotuloDia(mensagem.enviadaEm)}</span>
                </div>
              )}
              <div
                data-mensagem-id={mensagem.id}
                className={`conversas-mensagem ${mensagem.deMim ? "de-mim" : "do-contato"}${mensagem.apagadaEm ? " apagada" : ""}${destaqueId === mensagem.id ? " destacada" : ""}${edicaoAtual?.mensagem.id === mensagem.id ? " em-edicao" : ""}`}
              >
                <AcoesMensagem mensagem={mensagem} uid={uid} conectado={whatsappConectado} onAcao={tratarAcao} onReagir={reagir} />
                {mensagem.apagadaEm && (
                  <span className="conversas-mensagem-marca conversas-mensagem-apagada">
                    <Ban size={13} aria-hidden="true" />
                    {mensagem.deMim ? "Apagada para todos · o cliente não vê mais" : "Apagada pelo contato · só a equipe vê"}
                  </span>
                )}
                {mensagem.encaminhada && (
                  <span className="conversas-mensagem-marca">
                    <Forward size={13} aria-hidden="true" /> Encaminhada
                  </span>
                )}
                {mensagem.citada && (
                  <CitacaoMensagem citada={mensagem.citada} nomeContato={nomeContatoAberto} onIr={irParaMensagem} />
                )}
                {mensagem.tipo !== "texto" && <MidiaMensagem mensagem={mensagem} />}
                {texto && <p className="conversas-mensagem-texto"><TextoWhatsApp texto={texto} /></p>}
                <span className="conversas-mensagem-rodape">
                  {mensagem.deMim && (
                    <span>{mensagem.enviadoPorNome ? `por ${mensagem.enviadoPorNome}` : "fora do Radar"} · </span>
                  )}
                  {mensagem.editadaEm && <span>Editada · </span>}
                  <time dateTime={new Date(mensagem.enviadaEm).toISOString()}>{horaBrasilia(mensagem.enviadaEm)}</time>
                  {mensagem.deMim && <StatusEntrega ack={mensagem.ack} />}
                </span>
                {!!mensagem.reacoes?.length && (
                  <ReacoesMensagem
                    reacoes={mensagem.reacoes}
                    nomeContato={nomeContatoAberto}
                    conectado={whatsappConectado}
                    onTirar={() => reagir(mensagem, "")}
                  />
                )}
              </div>
            </Fragment>
          );
        })}
      </>
    );
  }

  return (
    <div className={`conversas-pagina${selecionadaId ? " com-conversa" : ""}`}>
      <aside className="conversas-painel-lista" aria-label="Lista de conversas">
        <div className="conversas-cabecalho">
          <h1 className="conversas-titulo">Conversas</h1>
          <button
            type="button"
            className="conversas-botao-secundario conversas-botao-nova"
            onClick={() => setNovaConversa(true)}
            title="Iniciar conversa com um número"
          >
            <SquarePen size={15} aria-hidden="true" /> Nova conversa
          </button>
          <button
            type="button"
            className="conversas-botao-icone"
            onClick={() => carregarConversas()}
            disabled={atualizandoLista}
            aria-label="Atualizar conversas"
            title="Atualizar conversas"
          >
            <RefreshCw size={16} aria-hidden="true" className={atualizandoLista ? "girando" : undefined} />
          </button>
        </div>

        <div className="conversas-busca">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder="Buscar por contato, cliente ou telefone"
            aria-label="Buscar conversas"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>

        <div className="conversas-filtros" role="group" aria-label="Filtrar conversas">
          {([
            ["todas", "Todas", null],
            ["naoLidas", "Não lidas", contagens.naoLidas],
            ["semVinculo", "Sem vínculo", contagens.semVinculo],
          ] as const).map(([valor, rotulo, contagem]) => (
            <button
              key={valor}
              type="button"
              className={`conversas-filtro${filtro === valor ? " ativo" : ""}`}
              aria-pressed={filtro === valor}
              onClick={() => setFiltro(valor)}
            >
              {rotulo}
              {contagem ? ` (${contagem})` : ""}
            </button>
          ))}
        </div>

        {erroLista && conversas && (
          <p className="conversas-aviso" role="alert">{erroLista}</p>
        )}
        {renderizarLista()}
      </aside>

      <section className="conversas-painel-chat" aria-label="Conversa aberta">
        {avisoConexao && (
          <div className="conversas-aviso conversas-aviso-conexao" role="status">
            <span>{avisoConexao}</span>
            {!erroSocket && <Link to="/whatsapp">Abrir tela WhatsApp</Link>}
          </div>
        )}

        {!selecionadaId ? (
          <div className="conversas-vazio-chat">
            <MessagesSquare size={40} aria-hidden="true" />
            <p>Escolha uma conversa na lista para ler e responder.</p>
          </div>
        ) : (
          <>
            <header className="conversas-chat-cabecalho">
              <button
                type="button"
                className="conversas-botao-icone conversas-voltar"
                onClick={voltarParaLista}
                aria-label="Voltar para a lista de conversas"
              >
                <ArrowLeft size={18} aria-hidden="true" />
              </button>
              <AvatarContato
                conversaId={selecionadaId}
                titulo={conversaSelecionada ? tituloConversa(conversaSelecionada) : ""}
                tamanho={40}
              />
              <div className="conversas-chat-identificacao">
                <h2>{conversaSelecionada ? tituloConversa(conversaSelecionada) : "Conversa"}</h2>
                <p>
                  {conversaSelecionada && subtituloConversa(conversaSelecionada)
                    ? `${subtituloConversa(conversaSelecionada)} · `
                    : ""}
                  {conversaSelecionada ? telefoneConversa(conversaSelecionada) : ""}
                </p>
              </div>
              {conversaSelecionada && conversaSelecionada.vinculos.length === 0 && (
                <button
                  type="button"
                  className="conversas-botao-secundario conversas-botao-vincular"
                  onClick={() => setVinculando(conversaSelecionada)}
                >
                  <Link2 size={15} aria-hidden="true" /> Vincular a um cliente
                </button>
              )}
            </header>

            <div
              ref={listaMensagensRef}
              className="conversas-mensagens"
              role="log"
              aria-live="polite"
              aria-label="Mensagens"
              tabIndex={0}
              onScroll={(e) => {
                const alvo = e.currentTarget;
                estavaNoFimRef.current = alvo.scrollHeight - alvo.scrollTop - alvo.clientHeight < 80;
              }}
            >
              {renderizarMensagens()}
            </div>

            <form
              className="conversas-envio"
              onSubmit={(e) => {
                e.preventDefault();
                enviar();
              }}
            >
              {erroEnvio && <p className="conversas-envio-erro" role="alert">{erroEnvio}</p>}
              {(respostaAtual || edicaoAtual) && (() => {
                const alvo = edicaoAtual?.mensagem ?? respostaAtual!;
                const citacao = resumoCitacao(alvo, nomeContatoAberto);
                return (
                  <div className={`conversas-envio-contexto${edicaoAtual ? " editando" : ""}`}>
                    {edicaoAtual ? <Pencil size={16} aria-hidden="true" /> : <Reply size={16} aria-hidden="true" />}
                    <div className="conversas-envio-contexto-corpo">
                      <span className="conversas-citacao-autor">
                        {edicaoAtual ? "Editando sua mensagem" : `Respondendo a ${citacao.autor}`}
                      </span>
                      <span className="conversas-citacao-texto">{citacao.texto}</span>
                    </div>
                    <button
                      type="button"
                      className="conversas-botao-icone"
                      onClick={() => (edicaoAtual ? setEdicao(null) : setResposta(null))}
                      disabled={enviando}
                      aria-label={edicaoAtual ? "Cancelar edição" : "Cancelar resposta"}
                      title={edicaoAtual ? "Cancelar edição (Esc)" : "Cancelar resposta (Esc)"}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                );
              })()}
              {anexoAtual && (
                <div className="conversas-anexo">
                  <FileText size={16} aria-hidden="true" />
                  <span className="conversas-anexo-nome">{anexoAtual.name}</span>
                  <span className="conversas-anexo-tamanho">{formatarTamanho(anexoAtual.size)}</span>
                  <button
                    type="button"
                    className="conversas-botao-icone conversas-anexo-remover"
                    onClick={() => setAnexo(null)}
                    disabled={enviando}
                    aria-label={`Remover o anexo ${anexoAtual.name}`}
                    title="Remover anexo"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              )}
              <div className="conversas-envio-linha">
                <input
                  ref={seletorArquivoRef}
                  type="file"
                  hidden
                  onChange={(e) => {
                    escolherAnexo(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  className="conversas-botao-anexar"
                  onClick={() => seletorArquivoRef.current?.click()}
                  disabled={!whatsappConectado || enviando || !conversaSelecionada || !!edicaoAtual}
                  aria-label="Anexar arquivo (imagem, vídeo, áudio ou documento, até 16 MB)"
                  title="Anexar arquivo (até 16 MB)"
                >
                  <Paperclip size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="conversas-botao-anexar"
                  data-abre-seletor-emoji
                  onClick={(e) => {
                    if (seletorEmoji?.modo === "campo") {
                      setSeletorEmoji(null);
                      return;
                    }
                    setSeletorEmoji({ modo: "campo", conversaId: selecionadaId, posicao: posicaoSeletorEmoji(e.currentTarget.getBoundingClientRect()) });
                  }}
                  disabled={!whatsappConectado || !conversaSelecionada}
                  aria-label="Inserir emoji"
                  aria-haspopup="dialog"
                  aria-expanded={seletorEmoji?.modo === "campo"}
                  title="Emojis"
                >
                  <Smile size={18} aria-hidden="true" />
                </button>
                <textarea
                  ref={campoRef}
                  className="conversas-envio-campo"
                  aria-label="Mensagem"
                  placeholder={
                    !whatsappConectado
                      ? "Envio indisponível: WhatsApp desconectado"
                      : edicaoAtual
                        ? "Novo texto da mensagem (Enter salva, Esc cancela)"
                        : anexoAtual
                        ? "Legenda (opcional). Enter envia o arquivo"
                        : "Digite a mensagem ou cole um print (Enter envia, Shift+Enter quebra a linha)"
                  }
                  value={edicaoAtual ? edicaoAtual.texto : rascunho}
                  rows={1}
                  maxLength={4096}
                  disabled={!whatsappConectado || !conversaSelecionada}
                  onChange={(e) => {
                    const valor = e.target.value;
                    if (edicaoAtual) setEdicao({ ...edicaoAtual, texto: valor });
                    else setRascunhos((atual) => ({ ...atual, [selecionadaId]: valor }));
                    if (erroEnvio) setErroEnvio("");
                  }}
                  onPaste={(e) => {
                    // Print colado (Ctrl+V) vira anexo; texto colado segue normal.
                    const arquivo = e.clipboardData.files?.[0];
                    if (arquivo && !edicaoAtual) {
                      e.preventDefault();
                      escolherAnexo(arquivo);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && (edicaoAtual || respostaAtual)) {
                      e.preventDefault();
                      if (edicaoAtual) setEdicao(null);
                      else setResposta(null);
                      return;
                    }
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      enviar();
                    }
                  }}
                />
                <button
                  type="submit"
                  className="conversas-botao-enviar"
                  disabled={
                    !whatsappConectado || enviando || !conversaSelecionada ||
                    (edicaoAtual ? !edicaoAtual.texto.trim() : !rascunho.trim() && !anexoAtual)
                  }
                  aria-label={
                    enviando ? "Enviando" : edicaoAtual ? "Salvar edição" : anexoAtual ? "Enviar arquivo" : "Enviar mensagem"
                  }
                  title={edicaoAtual ? "Salvar edição" : "Enviar"}
                >
                  <Send size={18} aria-hidden="true" />
                </button>
              </div>
            </form>
          </>
        )}
      </section>

      {apagando && (
        <ConfirmacaoModal
          titulo="Apagar para todos?"
          descricao={`A mensagem "${resumoCitacao(apagando, nomeContatoAberto).texto}" some para o cliente e aparece como "Mensagem apagada". No Radar ela continua visível para a equipe, com a marca de apagada. Não dá para desfazer.`}
          textoConfirmar={apagandoEmAndamento ? "Apagando…" : "Apagar para todos"}
          textoCancelar="Voltar"
          destrutivo
          onConfirmar={confirmarApagar}
          onCancelar={() => {
            if (!apagandoEmAndamento) setApagando(null);
          }}
        />
      )}

      {encaminhando && conversas && (
        <EncaminharModal
          mensagem={encaminhando}
          nomeContato={nomeContatoAberto}
          conversas={conversas}
          onFechar={() => setEncaminhando(null)}
          onConcluido={(resultado) => {
            setEncaminhando(null);
            const total = resultado.encaminhadas.length;
            if (resultado.falhas.length === 0) {
              toast.success(total === 1 ? "Mensagem encaminhada." : `Mensagem encaminhada para ${total} conversas.`);
            } else {
              const nomes = resultado.falhas
                .map((f) => {
                  const conversa = conversas.find((c) => c.id === f.conversaId);
                  return conversa ? tituloConversa(conversa) : "uma conversa";
                })
                .join(", ");
              toast.warning(`Encaminhada para ${total}, mas não para: ${nomes}. Tente de novo para essas.`);
            }
          }}
        />
      )}

      {seletorEmoji?.modo === "campo" && seletorEmoji.conversaId === selecionadaId && (
        <SeletorEmoji
          posicao={seletorEmoji.posicao}
          rotulo="Inserir emoji na mensagem"
          onEscolher={inserirEmoji}
          onFechar={() => setSeletorEmoji(null)}
        />
      )}
      {seletorEmoji?.modo === "reacao" && seletorEmoji.mensagem.conversaId === selecionadaId && (
        <SeletorEmoji
          posicao={seletorEmoji.posicao}
          rotulo="Reagir com outro emoji"
          onEscolher={(emoji) => {
            const { mensagem } = seletorEmoji;
            setSeletorEmoji(null);
            reagir(mensagem, emoji);
          }}
          onFechar={() => setSeletorEmoji(null)}
        />
      )}

      {novaConversa && (
        <NovaConversaModal
          conectado={whatsappConectado}
          onFechar={() => setNovaConversa(false)}
          onCriada={conversaIniciada}
        />
      )}

      {vinculando && (
        <VincularConversaModal
          conversa={vinculando}
          onFechar={() => setVinculando(null)}
          onVinculado={(empresa) => {
            setVinculando(null);
            invalidarCacheEmpresas();
            toast.success(`Conversa vinculada a ${empresa.nomeEmpresa}.`);
            carregarConversas({ recarregarVinculos: true });
          }}
        />
      )}
    </div>
  );
}
