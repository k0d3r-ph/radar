import { Mic, Pause, Play, X } from "lucide-react";
import { formatarTempo, tocadorAudio, useTocadorAudio } from "./tocadorAudio";

interface Props {
  /** Conversa aberta na tela: a barra só aparece quando o áudio é de outra. */
  conversaAbertaId: string | null;
  onIrParaConversa: (conversaId: string) => void;
}

/** Áudio que continua tocando depois de trocar de conversa: pausar, fechar ou voltar a ela. */
export function BarraAudioTocando({ conversaAbertaId, onIrParaConversa }: Props) {
  const tocador = useTocadorAudio();
  if (!tocador.mensagemId || !tocador.conversaId || tocador.conversaId === conversaAbertaId) return null;
  const conversaId = tocador.conversaId;
  const temDuracao = Number.isFinite(tocador.duracao) && tocador.duracao > 0;

  return (
    <div className="conversas-barra-audio" role="region" aria-label={`Áudio de ${tocador.titulo}`}>
      <button
        type="button"
        className="conversas-barra-audio-play"
        onClick={() => (tocador.tocando ? tocadorAudio.pausar() : tocadorAudio.tocar({
          mensagemId: tocador.mensagemId!, conversaId, titulo: tocador.titulo, url: tocador.url!,
        }))}
        aria-label={tocador.tocando ? "Pausar áudio" : "Continuar áudio"}
      >
        {tocador.tocando ? <Pause size={16} fill="currentColor" aria-hidden="true" /> : <Play size={16} fill="currentColor" aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="conversas-barra-audio-info"
        onClick={() => onIrParaConversa(conversaId)}
        title="Abrir a conversa deste áudio"
      >
        <Mic size={13} aria-hidden="true" />
        <span className="conversas-barra-audio-nome">{tocador.titulo || "Áudio"}</span>
        <span className="conversas-barra-audio-tempo">
          {formatarTempo(tocador.atual)}{temDuracao ? ` / ${formatarTempo(tocador.duracao)}` : ""}
        </span>
      </button>
      <button
        type="button"
        className="conversas-barra-audio-velocidade"
        onClick={() => tocadorAudio.trocarVelocidade()}
        aria-label={`Velocidade: ${String(tocador.velocidade).replace(".", ",")}x. Clique para mudar.`}
      >
        {String(tocador.velocidade).replace(".", ",")}x
      </button>
      <button type="button" className="conversas-barra-audio-fechar" onClick={() => tocadorAudio.parar()} aria-label="Parar e fechar o áudio">
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
