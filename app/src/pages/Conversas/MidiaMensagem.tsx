import { useEffect, useState, type CSSProperties } from "react";
import { Download, FileText, Pause, Play, RotateCw } from "lucide-react";
import { baixarMidiaChat, type MensagemChat } from "../../services/conversasWhatsApp";
import { ROTULO_TIPO_MENSAGEM, diaBrasilia, formatarTamanho, horaBrasilia } from "./formatacaoChat";
import { VisualizadorImagem } from "./VisualizadorImagem";
import { formatarTempo, tocadorAudio, useTocadorAudio } from "./tocadorAudio";

/**
 * Endereços locais (blob:) dos arquivos já baixados nesta aba. Limitado para não acumular
 * memória: os mais antigos são liberados e baixados de novo se voltarem à tela.
 */
const cacheArquivos = new Map<string, string>();
const LIMITE_CACHE = 60;

function guardarNoCache(mensagemId: string, blob: Blob): string {
  const url = URL.createObjectURL(blob);
  cacheArquivos.set(mensagemId, url);
  while (cacheArquivos.size > LIMITE_CACHE) {
    const [maisAntigo, urlAntiga] = cacheArquivos.entries().next().value as [string, string];
    cacheArquivos.delete(maisAntigo);
    // O áudio que está tocando (talvez de outra conversa) continua válido.
    if (urlAntiga !== tocadorAudio.urlEmUso()) URL.revokeObjectURL(urlAntiga);
  }
  return url;
}

const PREFIXO_DOWNLOAD: Record<string, string> = { imagem: "imagem", figurinha: "figurinha", video: "video", audio: "audio" };

/** Nome do arquivo baixado: o original, ou tipo + data e hora da mensagem ("imagem-2026-12-01-1530.jpg"). */
function nomeParaDownload(mensagem: MensagemChat): string {
  if (mensagem.midia?.nome) return mensagem.midia.nome;
  const subtipo = (mensagem.midia?.mime || "").split(";")[0].split("/")[1] || "bin";
  const extensao = subtipo === "jpeg" ? "jpg" : subtipo.replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
  const [dia, mes, ano] = diaBrasilia(mensagem.enviadaEm).split("/");
  const hora = horaBrasilia(mensagem.enviadaEm).replace(":", "");
  return `${PREFIXO_DOWNLOAD[mensagem.tipo] ?? "arquivo"}-${ano}-${mes}-${dia}-${hora}.${extensao}`;
}

function salvarArquivo(url: string, nome: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

interface PropsAudio {
  mensagemId: string;
  conversaId: string;
  titulo: string;
  url: string;
  onBaixar: () => void;
  baixando: boolean;
}

/**
 * Player de áudio no estilo do WhatsApp: play/pausa, barra para avançar, tempo e velocidade.
 * Quem toca é o tocador único da tela (ver tocadorAudio.ts), então o áudio segue ao trocar
 * de conversa; aqui só se mostra o estado dele quando esta mensagem é a carregada.
 */
function AudioMensagem({ mensagemId, conversaId, titulo, url, onBaixar, baixando }: PropsAudio) {
  const tocador = useTocadorAudio();
  const ativo = tocador.mensagemId === mensagemId;
  // Duração lida só dos metadados (sem tocar), para mostrar antes do play.
  const [duracaoPrevia, setDuracaoPrevia] = useState(0);
  const tocando = ativo && tocador.tocando;
  const atual = ativo ? tocador.atual : 0;
  const duracao = ativo && Number.isFinite(tocador.duracao) && tocador.duracao > 0 ? tocador.duracao : duracaoPrevia;
  const rotuloVelocidade = `${String(tocador.velocidade).replace(".", ",")}x`;
  // Áudios do WhatsApp às vezes chegam sem duração conhecida até tocar até o fim.
  const temDuracao = Number.isFinite(duracao) && duracao > 0;
  const progresso = temDuracao ? Math.min(100, (atual / duracao) * 100) : 0;

  function alternar() {
    if (tocando) tocadorAudio.pausar();
    else tocadorAudio.tocar({ mensagemId, conversaId, titulo, url });
  }

  return (
    <span className="conversas-audio">
      {!ativo && (
        <audio
          src={url}
          preload="metadata"
          onLoadedMetadata={(e) => setDuracaoPrevia(e.currentTarget.duration)}
          onDurationChange={(e) => setDuracaoPrevia(e.currentTarget.duration)}
        />
      )}
      <button
        type="button"
        className="conversas-audio-play"
        onClick={alternar}
        aria-label={tocando ? "Pausar áudio" : "Tocar áudio"}
      >
        {tocando ? <Pause size={18} fill="currentColor" aria-hidden="true" /> : <Play size={18} fill="currentColor" className="conversas-audio-icone-play" aria-hidden="true" />}
      </button>
      <span className="conversas-audio-meio">
        <input
          type="range"
          className="conversas-audio-barra"
          min={0}
          max={temDuracao ? duracao : 0}
          step={0.1}
          value={temDuracao ? Math.min(atual, duracao) : 0}
          disabled={!temDuracao}
          style={{ "--progresso": `${progresso}%` } as CSSProperties}
          onChange={(e) => {
            const posicao = Number(e.target.value);
            if (ativo) tocadorAudio.posicionar(posicao);
            else tocadorAudio.tocar({ mensagemId, conversaId, titulo, url }, posicao);
          }}
          aria-label="Posição do áudio"
          aria-valuetext={`${formatarTempo(atual)} de ${temDuracao ? formatarTempo(duracao) : "duração desconhecida"}`}
        />
        <span className="conversas-audio-tempo" aria-hidden="true">
          {tocando || atual > 0 || !temDuracao ? formatarTempo(atual) : formatarTempo(duracao)}
          {temDuracao && (tocando || atual > 0) ? ` / ${formatarTempo(duracao)}` : ""}
        </span>
      </span>
      <button
        type="button"
        className="conversas-audio-velocidade"
        onClick={() => tocadorAudio.trocarVelocidade()}
        aria-label={`Velocidade do áudio: ${rotuloVelocidade}. Clique para mudar.`}
        title="Mudar a velocidade"
      >
        {rotuloVelocidade}
      </button>
      <button
        type="button"
        className="conversas-audio-baixar"
        onClick={onBaixar}
        disabled={baixando}
        aria-label="Baixar áudio"
        title="Baixar áudio"
      >
        <Download size={16} aria-hidden="true" />
      </button>
    </span>
  );
}

/** Imagem, figurinha e áudio carregam sozinhos; vídeo e documento só quando a pessoa pede. */
const CARREGA_SOZINHO = new Set(["imagem", "figurinha", "audio"]);

interface Props {
  mensagem: MensagemChat;
  /** Nome do contato, para a barra do áudio que continua tocando em outra conversa. */
  tituloConversa: string;
}

export function MidiaMensagem({ mensagem, tituloConversa }: Props) {
  const { midia, tipo } = mensagem;
  const [url, setUrl] = useState<string | null>(() => cacheArquivos.get(mensagem.id) ?? null);
  const [carregando, setCarregando] = useState(false);
  const [ampliada, setAmpliada] = useState(false);
  // O erro vale só para a situação em que aconteceu: se o arquivo ficar pronto, some.
  const [falha, setFalha] = useState<{ status: string | undefined; texto: string } | null>(null);
  const erro = falha && falha.status === midia?.status ? falha.texto : "";
  const rotulo = tipo === "texto" ? "" : ROTULO_TIPO_MENSAGEM[tipo];
  const tamanho = formatarTamanho(midia?.tamanho);

  async function carregar(): Promise<string | null> {
    const emCache = cacheArquivos.get(mensagem.id);
    if (emCache) {
      setUrl(emCache);
      return emCache;
    }
    setCarregando(true);
    setFalha(null);
    try {
      const novo = guardarNoCache(mensagem.id, await baixarMidiaChat(mensagem.id));
      setUrl(novo);
      return novo;
    } catch (e) {
      setFalha({ status: midia?.status, texto: e instanceof Error ? e.message : "Não foi possível abrir o arquivo." });
      return null;
    } finally {
      setCarregando(false);
    }
  }

  const deveCarregarSozinho = midia?.status === "disponivel" && CARREGA_SOZINHO.has(tipo) && !url;
  useEffect(() => {
    if (!deveCarregarSozinho) return;
    let ativo = true;
    baixarMidiaChat(mensagem.id)
      .then((blob) => {
        if (ativo) setUrl(guardarNoCache(mensagem.id, blob));
      })
      .catch((e) => {
        if (ativo) setFalha({ status: "disponivel", texto: e instanceof Error ? e.message : "Não foi possível abrir o arquivo." });
      });
    return () => {
      ativo = false;
    };
  }, [deveCarregarSozinho, mensagem.id]);

  async function baixar() {
    const endereco = url ?? (await carregar());
    if (endereco) salvarArquivo(endereco, nomeParaDownload(mensagem));
  }

  const botaoBaixar = (
    <button
      type="button"
      className="conversas-midia-botao"
      onClick={() => void baixar()}
      disabled={carregando}
      aria-label={`Baixar ${tipo === "video" ? "vídeo" : tipo === "documento" ? midia?.nome || "documento" : "imagem"}`}
    >
      <Download size={14} aria-hidden="true" /> {carregando ? "Baixando…" : "Baixar"}
    </button>
  );

  // Mensagens sem arquivo guardado (localização, contato, tipos não suportados ou gravadas
  // antes dos anexos) mostram só o rótulo.
  if (!midia) {
    return (
      <span className="conversas-mensagem-midia">
        {rotulo}
        {tipo !== "outro" && <span className="conversas-mensagem-midia-dica"> · abra no celular para ver</span>}
      </span>
    );
  }

  if (midia.status === "grande" || midia.status === "expirada") {
    return (
      <span className="conversas-mensagem-midia">
        {rotulo}
        {tamanho ? ` · ${tamanho}` : ""}
        <span className="conversas-mensagem-midia-dica">
          {midia.status === "grande"
            ? " · grande demais para o Radar, abra no celular"
            : " · apagado do Radar após 90 dias, abra no celular"}
        </span>
      </span>
    );
  }

  const erroOuIndisponivel = erro || (midia.status === "indisponivel" ? "O WhatsApp não entregou este arquivo." : "");
  if (erroOuIndisponivel && !url) {
    return (
      <span className="conversas-midia-erro" role="status">
        <span className="conversas-mensagem-midia">{rotulo}</span>
        <span className="conversas-mensagem-midia-dica">{erroOuIndisponivel}</span>
        <button type="button" className="conversas-midia-botao" onClick={() => void carregar()} disabled={carregando}>
          <RotateCw size={14} aria-hidden="true" /> {carregando ? "Tentando…" : "Tentar de novo"}
        </button>
      </span>
    );
  }

  if (midia.status === "pendente" && !url) {
    return (
      <span className="conversas-midia-erro" role="status">
        <span className="conversas-mensagem-midia">{rotulo}</span>
        <span className="conversas-mensagem-midia-dica">O arquivo ainda não está no Radar.</span>
        <button type="button" className="conversas-midia-botao" onClick={() => void carregar()} disabled={carregando}>
          <Download size={14} aria-hidden="true" /> {carregando ? "Carregando…" : "Carregar agora"}
        </button>
      </span>
    );
  }

  if (tipo === "imagem" || tipo === "figurinha") {
    if (!url) return <span className="conversas-midia-carregando">Carregando imagem…</span>;
    const descricao = tipo === "figurinha"
      ? "Figurinha"
      : mensagem.texto ? `Imagem: ${mensagem.texto.slice(0, 80)}` : "Imagem enviada na conversa";
    return (
      <span className="conversas-midia-bloco">
        <button
          type="button"
          className="conversas-midia-ampliar"
          onClick={() => setAmpliada(true)}
          aria-label={`Ampliar ${tipo === "figurinha" ? "figurinha" : "imagem"}`}
          title="Clique para ampliar"
        >
          <img
            src={url}
            alt={descricao}
            className={tipo === "figurinha" ? "conversas-midia-figurinha" : "conversas-midia-imagem"}
          />
        </button>
        {botaoBaixar}
        {ampliada && (
          <VisualizadorImagem
            url={url}
            descricao={descricao}
            legenda={`${diaBrasilia(mensagem.enviadaEm)} às ${horaBrasilia(mensagem.enviadaEm)}`}
            onBaixar={() => void baixar()}
            onFechar={() => setAmpliada(false)}
          />
        )}
      </span>
    );
  }

  if (tipo === "audio") {
    if (!url) return <span className="conversas-midia-carregando">Carregando áudio…</span>;
    return (
      <AudioMensagem
        mensagemId={mensagem.id}
        conversaId={mensagem.conversaId}
        titulo={tituloConversa}
        url={url}
        onBaixar={() => void baixar()}
        baixando={carregando}
      />
    );
  }

  if (tipo === "video") {
    if (url) {
      return (
        <span className="conversas-midia-bloco">
          <video className="conversas-midia-video" controls preload="metadata" src={url} aria-label="Vídeo da mensagem" />
          {botaoBaixar}
        </span>
      );
    }
    return (
      <button type="button" className="conversas-midia-botao" onClick={() => void carregar()} disabled={carregando}>
        <Play size={14} aria-hidden="true" /> {carregando ? "Carregando vídeo…" : `Carregar vídeo${tamanho ? ` (${tamanho})` : ""}`}
      </button>
    );
  }

  // Documento (e qualquer outro arquivo).
  return (
    <span className="conversas-midia-documento">
      <FileText size={18} aria-hidden="true" />
      <span className="conversas-midia-documento-info">
        <span className="conversas-midia-documento-nome">{midia.nome || "Documento"}</span>
        {tamanho && <span className="conversas-mensagem-midia-dica">{tamanho}</span>}
      </span>
      {botaoBaixar}
    </span>
  );
}
