import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Ban, BellRing, Bot, Forward, Headset, Images, Link2, MessagesSquare, Mic, Paperclip, Pencil, RefreshCw, Reply, Search, Send, Smile, Square, SquarePen, Trash2, X } from "lucide-react";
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
  excluirConversaChat,
  iniciarConversaChat,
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
import type { Empresa } from "../../types";
import { contatoDoAvisoSuporte, type AvisoSuporte } from "../../utils/avisosSuporte";
import { chaveTelefone } from "../../utils/telefone";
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
  ehConversaDaEquipe,
  ehSemVinculoDeCliente,
  NOME_EQUIPE,
} from "./formatacaoChat";
import { AcoesMensagem, type AcaoMensagem } from "./AcoesMensagem";
import { AvatarContato } from "./AvatarContato";
import { AvisoSuporteItem, PainelAvisosSuporte } from "./AvisosSuporte";
import { CitacaoMensagem } from "./CitacaoMensagem";
import { EncaminharModal } from "./EncaminharModal";
import { BarraSelecao } from "./BarraSelecao";
import { ResumoAtendimentoModal } from "./ResumoAtendimentoModal";
import { TranscricaoAudio } from "./TranscricaoAudio";
import { BarraAudioTocando } from "./BarraAudioTocando";
import { MenuConversa } from "./MenuConversa";
import { tocadorAudio } from "./tocadorAudio";
import { obterArquivo } from "./arquivosChat";
import { NomeContatoModal } from "./NomeContatoModal";
import { PainelPlantao } from "./PainelPlantao";
import { usePlantao } from "./usePlantao";
import { MidiaMensagem } from "./MidiaMensagem";
import { NovaConversaModal } from "./NovaConversaModal";
import { PreviaAnexo } from "./PreviaAnexo";
import { useRascunhosChat } from "./useRascunhosChat";
import { lerComoBase64 } from "./lerArquivo";
import { MateriaisModal } from "./MateriaisModal";
import { MensagensAutomaticasModal } from "./MensagensAutomaticasModal";
import { formatarDuracaoGravacao, useGravadorAudio } from "./useGravadorAudio";
import { ReacoesMensagem } from "./ReacoesMensagem";
import { SeletorEmoji } from "./SeletorEmoji";
import { posicaoSeletorEmoji, type PosicaoSeletor } from "./emojis";
import { StatusEntrega } from "./StatusEntrega";
import { TextoWhatsApp } from "./TextoWhatsApp";
import { VincularConversaModal } from "./VincularConversaModal";
import { VisualizadorImagem } from "./VisualizadorImagem";
import { useAvisosSuporte } from "./useAvisosSuporte";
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
const LARGURA_MENU_CONVERSA = 200;
const ALTURA_MENU_CONVERSA = 60;

/** Posição do menu da conversa: no cursor, ou junto ao item quando aberto pela tecla de menu. */
function posicaoMenuConversa(evento: { clientX: number; clientY: number; currentTarget: Element }) {
  const rect = evento.currentTarget.getBoundingClientRect();
  const x = evento.clientX || rect.left + 24;
  const y = evento.clientY || rect.top + rect.height / 2;
  return {
    x: Math.max(8, Math.min(x, window.innerWidth - LARGURA_MENU_CONVERSA - 8)),
    y: Math.max(8, Math.min(y, window.innerHeight - ALTURA_MENU_CONVERSA - 8)),
  };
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

  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState("");
  /** Arquivo escolhido para enviar, preso à conversa em que foi anexado. */
  const [anexo, setAnexo] = useState<{ conversaId: string; arquivo: File; voz?: boolean } | null>(null);
  const seletorArquivoRef = useRef<HTMLInputElement>(null);

  const [sessao, setSessao] = useState<WhatsAppSessionState | null>(null);
  const [erroSocket, setErroSocket] = useState("");
  const [vinculando, setVinculando] = useState<ConversaChat | null>(null);

  const { user } = useAuth();
  // Texto digitado e ainda não enviado, por conversa: fica no navegador ao sair da tela.
  const [rascunhos, setRascunhos] = useRascunhosChat(user?.uid ?? null);
  const uid = user?.uid ?? null;
  /** Mensagem sendo respondida (citada), presa à conversa em que a resposta começou. */
  const [resposta, setResposta] = useState<MensagemChat | null>(null);
  /** Mensagem própria em edição: o campo passa a mostrar o texto dela. */
  const [edicao, setEdicao] = useState<{ mensagem: MensagemChat; texto: string } | null>(null);
  const [apagando, setApagando] = useState<MensagemChat | null>(null);
  const [apagandoEmAndamento, setApagandoEmAndamento] = useState(false);
  /** Mensagens a encaminhar (uma pelo menu, ou as marcadas no modo de seleção). */
  const [encaminhando, setEncaminhando] = useState<MensagemChat[] | null>(null);
  /** Conversa para a qual os Materiais estão abertos. */
  const [materiaisPara, setMateriaisPara] = useState<string | null>(null);
  /** Modo de seleção: mensagens marcadas, presas à conversa em que a seleção começou. */
  const [selecao, setSelecao] = useState<{ conversaId: string; ids: string[] } | null>(null);
  /** Resumo do atendimento com a IA (janela de tabulação). */
  const [resumindo, setResumindo] = useState<{ conversa: ConversaChat; mensagens: MensagemChat[] } | null>(null);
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
  const [automaticasAbertas, setAutomaticasAbertas] = useState(false);
  /** Menu do botão direito numa conversa da lista. */
  const [menuConversa, setMenuConversa] = useState<{ conversa: ConversaChat; posicao: { x: number; y: number } } | null>(null);
  const [excluindoConversa, setExcluindoConversa] = useState<ConversaChat | null>(null);
  /** Conversa sem vínculo recebendo um nome (botão direito ou lápis no cabeçalho). */
  const [renomeando, setRenomeando] = useState<ConversaChat | null>(null);
  const [exclusaoEmAndamento, setExclusaoEmAndamento] = useState(false);
  /** Conversa que esta tela está excluindo: o aviso do socket não vira "excluída por outra pessoa". */
  const excluindoIdRef = useRef<string | null>(null);
  /** Foto do contato ampliada (clique no avatar do cabeçalho). */
  const [fotoAmpliada, setFotoAmpliada] = useState<{ url: string; titulo: string } | null>(null);

  const { avisos: avisosSuporte, marcarContatado, alternarContatoRealizado, ...estadoAvisos } = useAvisosSuporte(uid);

  /** Plantão: quem recebe o pop-up de mensagem nova (painel aberto pelo botão do cabeçalho). */
  const plantao = usePlantao();
  const { aplicarPlantao, recarregar: recarregarPlantao } = plantao;
  const [plantaoAberto, setPlantaoAberto] = useState(false);
  const euDePlantao = !!uid && !!plantao.plantonistas?.includes(uid);
  const [abrindoAvisoId, setAbrindoAvisoId] = useState<string | null>(null);
  /** Aviso mais recente de cada cliente (a lista já vem do mais recente para o mais antigo). */
  const avisoPorEmpresa = useMemo(() => {
    const mapa = new Map<string, AvisoSuporte<Empresa>>();
    for (const aviso of avisosSuporte) {
      if (aviso.empresa.id && !mapa.has(aviso.empresa.id)) mapa.set(aviso.empresa.id, aviso);
    }
    return mapa;
  }, [avisosSuporte]);
  const avisoDaConversa = useCallback(
    (conversa: ConversaChat) => conversa.vinculos.map((v) => avisoPorEmpresa.get(v.empresaId)).find(Boolean) ?? null,
    [avisoPorEmpresa],
  );

  const selecionadaRef = useRef(selecionadaId);
  useEffect(() => {
    selecionadaRef.current = selecionadaId;
  }, [selecionadaId]);
  const listaMensagensRef = useRef<HTMLDivElement>(null);
  const campoRef = useRef<HTMLTextAreaElement>(null);
  /** Conversa em que a gravação começou: o áudio fica anexado nela. */
  const gravacaoConversaRef = useRef<string | null>(null);
  const gravador = useGravadorAudio(
    (arquivo) => {
      const conversaId = gravacaoConversaRef.current;
      gravacaoConversaRef.current = null;
      if (!conversaId) return;
      if (arquivo.size > TAMANHO_MAXIMO_ANEXO) {
        setErroEnvio("A gravação passou de 16 MB. Grave um áudio mais curto.");
        return;
      }
      setErroEnvio("");
      setAnexo({ conversaId, arquivo, voz: true });
    },
    (mensagem) => {
      gravacaoConversaRef.current = null;
      setErroEnvio(mensagem);
    },
  );
  const gravando = gravador.estado !== "parado";
  const cancelarGravacao = gravador.cancelar;

  // Trocar de conversa no meio da gravação descarta o áudio (não vai para o contato errado).
  useEffect(() => {
    if (gravacaoConversaRef.current && gravacaoConversaRef.current !== selecionadaId) {
      gravacaoConversaRef.current = null;
      cancelarGravacao();
    }
  }, [selecionadaId, cancelarGravacao]);

  function iniciarGravacao() {
    if (!selecionadaId) return;
    setErroEnvio("");
    gravacaoConversaRef.current = selecionadaId;
    void gravador.iniciar();
  }
  const estavaNoFimRef = useRef(true);
  const alturaAntesAnterioresRef = useRef<number | null>(null);
  const marcandoLidaRef = useRef(new Set<string>());

  const conversaSelecionada = useMemo(
    () => conversas?.find((c) => c.id === selecionadaId) ?? null,
    [conversas, selecionadaId],
  );

  /** Tira a conversa excluída da lista e do histórico carregado; se estava aberta, volta para a lista. */
  const removerConversaLocal = useCallback((conversaId: string) => {
    setConversas((lista) => lista?.filter((c) => c.id !== conversaId) ?? lista);
    setMensagens((atual) => {
      if (!(conversaId in atual)) return atual;
      const resto = { ...atual };
      delete resto[conversaId];
      return resto;
    });
    if (selecionadaRef.current === conversaId) {
      setSearchParams({}, { replace: true });
      return true;
    }
    return false;
  }, [setSearchParams]);
  // O áudio segue tocando entre conversas, mas para ao sair da tela Conversas.
  useEffect(() => () => tocadorAudio.parar(), []);

  // Áudios seguidos tocam em sequência, como no WhatsApp: ao terminar um, toca o seguinte da
  // mesma conversa se a próxima mensagem também for áudio (de quem quer que tenha enviado).
  // Lê as mensagens pela ref para enxergar inclusive as que chegaram durante o áudio.
  const mensagensRef = useRef(mensagens);
  useEffect(() => {
    mensagensRef.current = mensagens;
  }, [mensagens]);
  useEffect(() => tocadorAudio.definirBuscaProximo(async ({ mensagemId, conversaId }) => {
    const itens = mensagensRef.current[conversaId]?.itens ?? [];
    const indice = itens.findIndex((m) => m.id === mensagemId);
    const proxima = indice >= 0 ? itens[indice + 1] : undefined;
    if (!proxima || proxima.tipo !== "audio" || !proxima.midia) return null;
    if (proxima.midia.status !== "disponivel" && proxima.midia.status !== "pendente") return null;
    return { mensagemId: proxima.id, url: await obterArquivo(proxima.id) };
  }), []);

  const removerConversaLocalRef = useRef(removerConversaLocal);
  useEffect(() => {
    removerConversaLocalRef.current = removerConversaLocal;
  }, [removerConversaLocal]);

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
        void recarregarPlantao();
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
      if (evento.tipo === "conversa-excluida") {
        const porOutraPessoa = excluindoIdRef.current !== evento.conversaId;
        const estavaAberta = removerConversaLocalRef.current(evento.conversaId);
        if (estavaAberta && porOutraPessoa) toast.info("A conversa aberta foi excluída do Radar por outra pessoa da equipe.");
        return;
      }
      if (evento.tipo === "plantao") {
        aplicarPlantao(evento.plantonistas);
        return;
      }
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
  }, [aplicarPlantao, atualizarConversa, carregarConversas, carregarMensagens, marcarComoLida, recarregarPlantao]);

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
  const anexoEhVoz = !!anexoAtual && anexo?.voz === true;
  const respostaAtual = resposta && resposta.conversaId === selecionadaId ? resposta : null;
  const edicaoAtual = edicao && edicao.mensagem.conversaId === selecionadaId ? edicao : null;
  const selecaoAtual = selecao && selecao.conversaId === selecionadaId ? selecao : null;
  /** Mensagens marcadas, na ordem da conversa. */
  const mensagensMarcadas = useMemo(
    () => (selecaoAtual && mensagensAbertas ? mensagensAbertas.itens.filter((m) => selecaoAtual.ids.includes(m.id)) : []),
    [selecaoAtual, mensagensAbertas],
  );

  /** Ids das mensagens carregadas de cada dia (Brasília), para marcar o dia inteiro. */
  const idsPorDia = useMemo(() => {
    const mapa = new Map<string, string[]>();
    for (const m of mensagensAbertas?.itens ?? []) {
      const dia = diaBrasilia(m.enviadaEm);
      const lista = mapa.get(dia);
      if (lista) lista.push(m.id);
      else mapa.set(dia, [m.id]);
    }
    return mapa;
  }, [mensagensAbertas]);

  /** Marca todas as mensagens do dia ou, se já estavam todas marcadas, desmarca o dia. */
  function alternarDia(dia: string) {
    const doDia = idsPorDia.get(dia) ?? [];
    setSelecao((atual) => {
      if (!atual) return atual;
      const marcadas = new Set(atual.ids);
      const todas = doDia.every((id) => marcadas.has(id));
      return {
        ...atual,
        ids: todas ? atual.ids.filter((id) => !doDia.includes(id)) : [...atual.ids, ...doDia.filter((id) => !marcadas.has(id))],
      };
    });
  }

  function alternarSelecao(mensagem: MensagemChat) {
    setSelecao((atual) => {
      if (!atual || atual.conversaId !== mensagem.conversaId) return atual;
      const ids = atual.ids.includes(mensagem.id) ? atual.ids.filter((id) => id !== mensagem.id) : [...atual.ids, mensagem.id];
      return { ...atual, ids };
    });
  }

  // Esc sai do modo de seleção (com uma janela aberta, o Esc é dela).
  const modoSelecao = !!selecaoAtual;
  const janelaAberta = !!encaminhando || !!resumindo;
  useEffect(() => {
    if (!modoSelecao || janelaAberta) return;
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === "Escape" && !evento.defaultPrevented) setSelecao(null);
    }
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [modoSelecao, janelaAberta]);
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
      setEncaminhando([mensagem]);
    } else if (acao === "selecionar") {
      setResposta(null);
      setEdicao(null);
      setSelecao({ conversaId: mensagem.conversaId, ids: [mensagem.id] });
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

  function escolherAnexo(arquivo: File | undefined, voz = false) {
    if (!arquivo || !selecionadaId || gravando) return;
    if (arquivo.size === 0) {
      setErroEnvio("O arquivo escolhido está vazio.");
      return;
    }
    if (arquivo.size > TAMANHO_MAXIMO_ANEXO) {
      setErroEnvio(`"${arquivo.name}" tem ${formatarTamanho(arquivo.size)}. O limite é 16 MB: envie um arquivo menor ou mande pelo celular.`);
      return;
    }
    setErroEnvio("");
    setAnexo({ conversaId: selecionadaId, arquivo, voz });
    campoRef.current?.focus();
  }

  async function enviar() {
    // Sem conexão dá para escrever (o rascunho fica guardado), mas não enviar nem editar.
    if (!whatsappConectado) {
      setErroEnvio("WhatsApp desconectado: a mensagem fica no campo e pode ser enviada quando a conexão voltar.");
      return;
    }
    if (edicaoAtual) {
      await salvarEdicao();
      return;
    }
    if (!selecionadaId || enviando || gravando) return;
    const texto = rascunho.trim();
    const arquivo = anexoAtual;
    const voz = anexoEhVoz;
    if (!texto && !arquivo) return;
    const conversaId = selecionadaId;
    const citadaId = respostaAtual?.id;
    setEnviando(true);
    setErroEnvio("");
    try {
      const mensagem = arquivo
        ? await enviarMidiaChat(
          conversaId,
          { base64: await lerComoBase64(arquivo), mime: arquivo.type || "application/octet-stream", nome: arquivo.name, voz },
          // Mensagem de voz não leva legenda: o texto digitado fica no campo.
          voz ? "" : texto,
          citadaId,
        )
        : await enviarMensagemChat(conversaId, texto, citadaId);
      estavaNoFimRef.current = true;
      setMensagens((atual) => {
        const existente = atual[conversaId] ?? { itens: [], temMais: false };
        return { ...atual, [conversaId]: { ...existente, itens: mesclarMensagens(existente.itens, [mensagem]) } };
      });
      if (!voz) setRascunhos((atual) => ({ ...atual, [conversaId]: "" }));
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
    if (selecao && selecao.conversaId !== id) setSelecao(null);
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

  /**
   * "Abrir conversa" de um aviso de Suporte: prioriza quem falou com o Suporte (número vindo
   * do SSX Desk); sem ele, a conversa já existente com o cliente ou o primeiro telefone do cadastro.
   */
  function conversaDoAviso(aviso: AvisoSuporte<Empresa>) {
    const destinatario = contatoDoAvisoSuporte(aviso.ocorrencia, aviso.empresa);
    const chaveDesk =
      destinatario?.origem === "desk" ? chaveTelefone(destinatario.telefone) : null;
    const existente = chaveDesk
      ? conversas?.find((c) => chaveTelefone(c.telefone) === chaveDesk)
      : conversas?.find((c) => c.vinculos.some((v) => v.empresaId === aviso.empresa.id));
    if (existente) return { abrir: () => abrirConversa(existente.id), motivo: null };
    const nada = () => undefined;
    if (!destinatario?.telefone) return { abrir: nada, motivo: "O cliente não tem telefone no cadastro." };
    if (!whatsappConectado) return { abrir: nada, motivo: "WhatsApp desconectado: reconecte para chamar o cliente." };
    return {
      abrir: async () => {
        setAbrindoAvisoId(aviso.ocorrencia.id ?? null);
        try {
          conversaIniciada(await iniciarConversaChat(`+${destinatario.telefone}`, destinatario.nome));
        } catch (erro) {
          toast.error(erro instanceof Error ? erro.message : "Não foi possível abrir a conversa com o cliente.");
        } finally {
          setAbrindoAvisoId(null);
        }
      },
      motivo: null,
    };
  }

  async function confirmarExclusaoConversa() {
    if (!excluindoConversa || exclusaoEmAndamento) return;
    const { id } = excluindoConversa;
    setExclusaoEmAndamento(true);
    excluindoIdRef.current = id;
    try {
      await excluirConversaChat(id);
      removerConversaLocal(id);
      setExcluindoConversa(null);
      toast.success("Conversa excluída do Radar.");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível excluir a conversa.");
    } finally {
      setExclusaoEmAndamento(false);
      excluindoIdRef.current = null;
    }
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
    semVinculo: (conversas ?? []).filter(ehSemVinculoDeCliente).length,
  }), [conversas]);

  const conversasVisiveis = useMemo(() => {
    const termo = normalizarBusca(busca);
    const digitos = busca.replace(/\D/g, "");
    return (conversas ?? []).filter((c) => {
      if (filtro === "naoLidas" && c.naoLidas === 0) return false;
      if (filtro === "semVinculo" && !ehSemVinculoDeCliente(c)) return false;
      if (!termo) return true;
      const textos = [tituloConversa(c), c.nomePersonalizado ?? "", c.usuarioRadar?.nome ?? "", c.nomeContato ?? "", ...c.vinculos.map((v) => v.nomeEmpresa)];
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
          const rascunhoDaConversa = ativa ? "" : (rascunhos[conversa.id] ?? "").trim();
          return (
            <li key={conversa.id}>
              <button
                type="button"
                className={`conversas-item${ativa ? " ativa" : ""}${conversa.naoLidas > 0 ? " nao-lida" : ""}`}
                aria-current={ativa ? "true" : undefined}
                onClick={() => abrirConversa(conversa.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenuConversa({ conversa, posicao: posicaoMenuConversa(e) });
                }}
              >
                <AvatarContato conversaId={conversa.id} titulo={tituloConversa(conversa)} tamanho={44} />
                <span className="conversas-item-corpo">
                  <span className="conversas-item-topo">
                    <span className="conversas-item-titulo">{tituloConversa(conversa)}</span>
                    <span className="conversas-item-hora">{horarioLista(conversa.ultimaMensagemEm)}</span>
                  </span>
                  <span className="conversas-item-empresa">
                    {ehConversaDaEquipe(conversa) ? (
                      <span
                        className="conversas-selo-equipe"
                        title={conversa.vinculos.length > 0 ? "Contato do cliente interno Systemsat" : "Telefone cadastrado em um usuário do Radar"}
                      >
                        {NOME_EQUIPE}
                      </span>
                    ) : conversa.vinculos.length > 0 ? subtitulo : (
                      <span className="conversas-selo-sem-vinculo">Sem vínculo</span>
                    )}
                    {avisoDaConversa(conversa) && (
                      <span className="conversas-selo-suporte" title="Cliente em treinamento que contatou o Suporte nas últimas 24 h">
                        <Headset size={11} aria-hidden="true" /> Contatou o Suporte
                      </span>
                    )}
                  </span>
                  <span className="conversas-item-rodape">
                    <span className="conversas-item-previa">
                      {rascunhoDaConversa ? (
                        <>
                          <span className="conversas-item-rascunho">Rascunho:</span> {rascunhoDaConversa.replace(/\s+/g, " ")}
                        </>
                      ) : (
                      <>
                      {conversa.ultimaMensagemDeMim && <StatusEntrega ack={conversa.ultimaMensagemAck} />}
                      {conversa.ultimaMensagemDeMim ? `${autorUltimaMensagem(conversa)}: ` : ""}
                      {semFormatacaoWhatsApp(
                        (conversa.ultimaMensagemDeMim && conversa.ultimaMensagemPrevia
                          ? removerAssinaturaPrevia(conversa.ultimaMensagemPrevia)
                          : conversa.ultimaMensagemPrevia) || "",
                      ) || "Sem mensagens"}
                      </>
                      )}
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
          const marcada = !!selecaoAtual?.ids.includes(mensagem.id);
          return (
            <Fragment key={mensagem.id}>
              {mostrarDia && !selecaoAtual && (
                <div className="conversas-separador-dia" role="separator">
                  <span>{rotuloDia(mensagem.enviadaEm)}</span>
                </div>
              )}
              {mostrarDia && selecaoAtual && (() => {
                const doDia = idsPorDia.get(dia) ?? [];
                const marcadasNoDia = doDia.filter((id) => selecaoAtual.ids.includes(id)).length;
                const todas = marcadasNoDia === doDia.length && doDia.length > 0;
                // O dia mais antigo da tela pode ter mensagens ainda não carregadas.
                const incompleto = mensagensAbertas.temMais && dia === diaBrasilia(mensagensAbertas.itens[0].enviadaEm);
                return (
                  <div className="conversas-separador-dia selecionavel">
                    <label
                      className={`conversas-separador-dia-marcar${todas ? " marcado" : ""}`}
                      title={incompleto ? "Só as mensagens já carregadas deste dia. Use \"Carregar mensagens anteriores\" para incluir as mais antigas." : undefined}
                    >
                      <input
                        type="checkbox"
                        checked={todas}
                        ref={(el) => {
                          if (el) el.indeterminate = marcadasNoDia > 0 && !todas;
                        }}
                        onChange={() => alternarDia(dia)}
                      />
                      <span>
                        {rotuloDia(mensagem.enviadaEm)} · {todas ? "desmarcar o dia" : `selecionar o dia (${doDia.length})`}
                      </span>
                    </label>
                  </div>
                );
              })()}
              <div
                className={`conversas-linha-mensagem${selecaoAtual ? " selecionavel" : ""}${marcada ? " marcada" : ""}`}
                onClick={selecaoAtual ? (e) => {
                  // Como no WhatsApp, a linha toda marca a mensagem; tocar o áudio, abrir a
                  // imagem ou seguir um link não marca.
                  if ((e.target as HTMLElement).closest("button, a, audio, video, input, img")) return;
                  alternarSelecao(mensagem);
                } : undefined}
              >
                {selecaoAtual && (
                  <input
                    type="checkbox"
                    className="conversas-mensagem-marcar"
                    checked={marcada}
                    onChange={() => alternarSelecao(mensagem)}
                    aria-label={`Selecionar mensagem ${mensagem.deMim ? "enviada" : "recebida"} às ${horaBrasilia(mensagem.enviadaEm)}`}
                  />
                )}
              <div
                data-mensagem-id={mensagem.id}
                className={`conversas-mensagem ${mensagem.deMim ? "de-mim" : "do-contato"}${mensagem.apagadaEm ? " apagada" : ""}${destaqueId === mensagem.id ? " destacada" : ""}${edicaoAtual?.mensagem.id === mensagem.id ? " em-edicao" : ""}`}
              >
                {!selecaoAtual && (
                  <AcoesMensagem mensagem={mensagem} uid={uid} conectado={whatsappConectado} onAcao={tratarAcao} onReagir={reagir} />
                )}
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
                {mensagem.tipo !== "texto" && <MidiaMensagem mensagem={mensagem} tituloConversa={nomeContatoAberto} />}
                {mensagem.tipo === "audio" && !mensagem.apagadaEm && <TranscricaoAudio mensagem={mensagem} onTranscrita={aplicarMensagem} />}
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
              </div>
            </Fragment>
          );
        })}
      </>
    );
  }

  return (
    <div className={`conversas-pagina${selecionadaId ? " com-conversa" : ""}`}>
      <aside className="conversas-painel-lista" aria-label="Lista de conversas" data-tour="conversas-lista">
        <div className="conversas-cabecalho" data-tour="conversas-cabecalho">
          <h1 className="conversas-titulo">Conversas</h1>
          <button
            type="button"
            className="conversas-botao-secundario conversas-botao-nova"
            data-tour="conversas-nova-conversa"
            onClick={() => setNovaConversa(true)}
            title="Iniciar conversa com um número"
          >
            <SquarePen size={15} aria-hidden="true" /> <span className="conversas-rotulo-compacto">Nova conversa</span>
          </button>
          <button
            type="button"
            className={`conversas-botao-secundario conversas-botao-plantao${euDePlantao ? " ativo" : ""}`}
            onClick={() => setPlantaoAberto((aberto) => !aberto)}
            aria-expanded={plantaoAberto}
            aria-controls="conversas-plantao"
            data-tour="conversas-plantao"
            title={euDePlantao ? "Você está de plantão: recebe aviso de mensagem nova" : "Escolher quem recebe aviso de mensagem nova"}
          >
            <BellRing size={15} aria-hidden="true" /> <span className="conversas-rotulo-compacto">Plantão</span>
            {plantao.plantonistas && <span className="conversas-plantao-contagem">{plantao.plantonistas.length}</span>}
          </button>
          <button
            type="button"
            className="conversas-botao-secundario conversas-botao-automaticas"
            data-tour="conversas-automaticas"
            onClick={() => setAutomaticasAbertas(true)}
            aria-haspopup="dialog"
            title="Respostas automáticas: fora do expediente, feriados e outras datas"
          >
            <Bot size={15} aria-hidden="true" /> <span className="conversas-rotulo-compacto">Automáticas</span>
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

        {plantaoAberto && (
          <PainelPlantao
            id="conversas-plantao"
            uid={uid}
            plantonistas={plantao.plantonistas}
            pessoas={plantao.pessoas}
            erro={plantao.erro}
            salvando={plantao.salvando}
            permissao={plantao.permissao}
            som={plantao.som}
            onAlternarSom={plantao.alternarSom}
            onTestarSom={plantao.testarSom}
            onAlternar={plantao.alternar}
            onPedirPermissao={plantao.pedirPermissao}
            onRecarregar={() => void recarregarPlantao()}
            onFechar={() => setPlantaoAberto(false)}
          />
        )}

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
              data-tour={valor === "semVinculo" ? "conversas-filtro-sem-vinculo" : undefined}
              onClick={() => setFiltro(valor)}
            >
              {rotulo}
              {contagem ? ` (${contagem})` : ""}
            </button>
          ))}
        </div>

        <PainelAvisosSuporte
          avisos={avisosSuporte}
          conversaDoAviso={conversaDoAviso}
          abrindoId={abrindoAvisoId}
          onContatado={marcarContatado}
          onContatoRealizado={alternarContatoRealizado}
          {...estadoAvisos}
        />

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
                onAmpliar={(url) => setFotoAmpliada({ url, titulo: conversaSelecionada ? tituloConversa(conversaSelecionada) : "Contato" })}
              />
              <div className="conversas-chat-identificacao">
                <div className="conversas-chat-nome">
                  <h2>{conversaSelecionada ? tituloConversa(conversaSelecionada) : "Conversa"}</h2>
                  {conversaSelecionada && conversaSelecionada.vinculos.length === 0 && (
                    <button
                      type="button"
                      className="conversas-botao-icone conversas-botao-renomear"
                      onClick={() => setRenomeando(conversaSelecionada)}
                      aria-label={conversaSelecionada.nomePersonalizado ? "Mudar o nome do contato" : "Dar nome ao contato"}
                      title={conversaSelecionada.nomePersonalizado ? "Mudar o nome do contato" : "Dar nome ao contato"}
                    >
                      <Pencil size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p>
                  {conversaSelecionada && subtituloConversa(conversaSelecionada)
                    ? `${subtituloConversa(conversaSelecionada)} · `
                    : ""}
                  {conversaSelecionada ? telefoneConversa(conversaSelecionada) : ""}
                </p>
              </div>
              {conversaSelecionada && (
                <button
                  type="button"
                  className="conversas-botao-icone conversas-botao-excluir"
                  onClick={() => setExcluindoConversa(conversaSelecionada)}
                  aria-label="Excluir conversa do Radar"
                  title="Excluir conversa do Radar"
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              )}
              {conversaSelecionada && conversaSelecionada.vinculos.length === 0 && (
                <button
                  type="button"
                  className="conversas-botao-secundario conversas-botao-vincular"
                  onClick={() => setVinculando(conversaSelecionada)}
                  title="Vincular a um cliente"
                >
                  <Link2 size={15} aria-hidden="true" /> <span className="conversas-rotulo-compacto">Vincular a um cliente</span>
                </button>
              )}
            </header>

            {conversaSelecionada && avisoDaConversa(conversaSelecionada) && (
              <div className="conversas-chat-aviso-suporte" role="note" aria-label="Este cliente contatou o Suporte">
                <Headset size={16} aria-hidden="true" />
                <AvisoSuporteItem
                  aviso={avisoDaConversa(conversaSelecionada)!}
                  compacto
                  onContatado={marcarContatado}
                  onContatoRealizado={alternarContatoRealizado}
                  {...estadoAvisos}
                />
              </div>
            )}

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

            {selecaoAtual ? (
              <BarraSelecao
                selecionadas={mensagensMarcadas}
                conectado={whatsappConectado}
                vinculada={!!conversaSelecionada?.vinculos.length}
                onEncaminhar={() => setEncaminhando(mensagensMarcadas)}
                onResumir={() => conversaSelecionada && setResumindo({ conversa: conversaSelecionada, mensagens: mensagensMarcadas })}
                onCancelar={() => setSelecao(null)}
              />
            ) : (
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
                <PreviaAnexo
                  arquivo={anexoAtual}
                  voz={anexoEhVoz}
                  tamanho={formatarTamanho(anexoAtual.size)}
                  desabilitado={enviando}
                  onRemover={() => setAnexo(null)}
                />
              )}
              {gravando && (
                <div className="conversas-gravacao" role="status" aria-live="polite">
                  <button
                    type="button"
                    className="conversas-botao-icone conversas-gravacao-cancelar"
                    onClick={() => {
                      gravacaoConversaRef.current = null;
                      gravador.cancelar();
                    }}
                    aria-label="Cancelar a gravação"
                    title="Cancelar gravação"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                  <span className="conversas-gravacao-ponto" aria-hidden="true" />
                  <span className="conversas-gravacao-texto">
                    {gravador.estado === "pedindo"
                      ? "Aguardando permissão do microfone…"
                      : `Gravando ${formatarDuracaoGravacao(gravador.segundos)}`}
                  </span>
                  <button
                    type="button"
                    className="conversas-gravacao-parar"
                    onClick={gravador.parar}
                    disabled={gravador.estado !== "gravando"}
                  >
                    <Square size={14} aria-hidden="true" /> Parar e ouvir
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
                  disabled={!whatsappConectado || enviando || !conversaSelecionada || !!edicaoAtual || gravando}
                  aria-label="Anexar arquivo (imagem, vídeo, áudio ou documento, até 16 MB)"
                  title="Anexar arquivo (até 16 MB)"
                >
                  <Paperclip size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="conversas-botao-anexar"
                  onClick={() => setMateriaisPara(selecionadaId)}
                  disabled={!conversaSelecionada || !!edicaoAtual || gravando}
                  aria-label="Materiais: imagens de apoio para enviar ao cliente"
                  aria-haspopup="dialog"
                  title="Materiais"
                >
                  <Images size={18} aria-hidden="true" />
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
                <button
                  type="button"
                  className={`conversas-botao-anexar${gravando ? " gravando" : ""}`}
                  onClick={iniciarGravacao}
                  disabled={!whatsappConectado || enviando || !conversaSelecionada || !!edicaoAtual || !!anexoAtual || gravando}
                  aria-label="Gravar mensagem de voz"
                  title={anexoAtual ? "Envie ou remova o anexo antes de gravar" : "Gravar áudio"}
                >
                  <Mic size={18} aria-hidden="true" />
                </button>
                <textarea
                  ref={campoRef}
                  className="conversas-envio-campo"
                  aria-label="Mensagem"
                  placeholder={
                    !whatsappConectado
                      ? "WhatsApp desconectado: escreva agora e envie quando a conexão voltar"
                      : edicaoAtual
                        ? "Novo texto da mensagem (Enter salva, Esc cancela)"
                        : anexoEhVoz
                        ? "Mensagem de voz pronta: Enter envia (sem legenda)"
                        : anexoAtual
                        ? "Legenda (opcional). Enter envia o arquivo"
                        : "Digite a mensagem ou cole um print (Enter envia, Shift+Enter quebra a linha)"
                  }
                  value={edicaoAtual ? edicaoAtual.texto : rascunho}
                  rows={1}
                  maxLength={4096}
                  disabled={!conversaSelecionada}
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
                      if (whatsappConectado) escolherAnexo(arquivo);
                      else setErroEnvio("WhatsApp desconectado: anexe o arquivo quando a conexão voltar.");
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
                    !whatsappConectado || enviando || !conversaSelecionada || gravando ||
                    (edicaoAtual ? !edicaoAtual.texto.trim() : !rascunho.trim() && !anexoAtual)
                  }
                  aria-label={
                    enviando ? "Enviando" : edicaoAtual ? "Salvar edição" : anexoEhVoz ? "Enviar mensagem de voz" : anexoAtual ? "Enviar arquivo" : "Enviar mensagem"
                  }
                  title={edicaoAtual ? "Salvar edição" : "Enviar"}
                >
                  <Send size={18} aria-hidden="true" />
                </button>
              </div>
            </form>
            )}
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

      {materiaisPara && (
        <MateriaisModal
          conversaId={materiaisPara}
          nomeContato={nomeContatoAberto}
          podeEnviar={whatsappConectado}
          onEnviadas={(enviadas) => {
            if (enviadas.length === 0) return;
            toast.success(enviadas.length === 1 ? "Imagem enviada." : `${enviadas.length} imagens enviadas.`);
            estavaNoFimRef.current = true;
            setMensagens((atual) => {
              const existente = atual[materiaisPara] ?? { itens: [], temMais: false };
              return { ...atual, [materiaisPara]: { ...existente, itens: mesclarMensagens(existente.itens, enviadas) } };
            });
          }}
          onInserirLinks={(links) => {
            // Vai para o fim do rascunho, numa linha própria; a pessoa confere e envia.
            const atual = (rascunhos[materiaisPara] ?? "").trimEnd();
            const novo = atual ? `${atual}\n${links}` : links;
            if (novo.length > 4096) return false;
            setRascunhos((r) => ({ ...r, [materiaisPara]: novo }));
            requestAnimationFrame(() => {
              const campo = campoRef.current;
              if (!campo || campo.disabled) return;
              campo.focus();
              campo.setSelectionRange(novo.length, novo.length);
            });
            return true;
          }}
          onFechar={() => {
            setMateriaisPara(null);
          }}
        />
      )}

      {encaminhando && conversas && (
        <EncaminharModal
          mensagens={encaminhando}
          nomeContato={nomeContatoAberto}
          conversas={conversas}
          onFechar={() => setEncaminhando(null)}
          onConcluido={(resultado) => {
            setEncaminhando(null);
            setSelecao(null);
            const total = resultado.encaminhadas.length;
            const oQue = resultado.mensagens === 1 ? "Mensagem encaminhada" : `${resultado.mensagens} mensagens encaminhadas`;
            if (resultado.falhas.length === 0) {
              toast.success(total === 1 ? `${oQue}.` : `${oQue} para ${total} conversas.`);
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

      {resumindo && (
        <ResumoAtendimentoModal
          conversa={resumindo.conversa}
          mensagens={resumindo.mensagens}
          onFechar={() => setResumindo(null)}
          onSalvo={() => {
            setResumindo(null);
            setSelecao(null);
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

      <BarraAudioTocando conversaAbertaId={selecionadaId} onIrParaConversa={abrirConversa} />

      {menuConversa && (
        <MenuConversa
          posicao={menuConversa.posicao}
          titulo={tituloConversa(menuConversa.conversa)}
          onExcluir={() => {
            setExcluindoConversa(menuConversa.conversa);
            setMenuConversa(null);
          }}
          onRenomear={menuConversa.conversa.vinculos.length === 0 ? () => {
            setRenomeando(menuConversa.conversa);
            setMenuConversa(null);
          } : undefined}
          onFechar={() => setMenuConversa(null)}
        />
      )}

      {renomeando && (
        <NomeContatoModal
          conversa={renomeando}
          onFechar={() => setRenomeando(null)}
          onSalvo={(conversa) => {
            setRenomeando(null);
            atualizarConversa(conversa);
            toast.success(conversa.nomePersonalizado ? `Contato salvo como ${conversa.nomePersonalizado}.` : "Nome removido: volta o nome do WhatsApp.");
          }}
        />
      )}

      {excluindoConversa && (
        <ConfirmacaoModal
          titulo="Excluir conversa?"
          descricao={`A conversa com ${tituloConversa(excluindoConversa)} sai do Radar, com todas as mensagens, reações e arquivos guardados. No WhatsApp do celular ela continua. Se o contato mandar mensagem de novo, a conversa volta a aparecer só com as mensagens novas. Não dá para desfazer.`}
          textoConfirmar={exclusaoEmAndamento ? "Excluindo…" : "Excluir conversa"}
          textoCancelar="Voltar"
          destrutivo
          onConfirmar={confirmarExclusaoConversa}
          onCancelar={() => {
            if (!exclusaoEmAndamento) setExcluindoConversa(null);
          }}
        />
      )}

      {fotoAmpliada && (
        <VisualizadorImagem
          url={fotoAmpliada.url}
          descricao={`Foto de perfil de ${fotoAmpliada.titulo}`}
          legenda={fotoAmpliada.titulo}
          onBaixar={() => {
            const link = document.createElement("a");
            link.href = fotoAmpliada.url;
            link.download = `foto-${fotoAmpliada.titulo.replace(/[^\p{L}\p{N}]+/gu, "-")}.jpg`;
            link.click();
          }}
          onFechar={() => setFotoAmpliada(null)}
        />
      )}

      {automaticasAbertas && <MensagensAutomaticasModal onFechar={() => setAutomaticasAbertas(false)} />}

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
