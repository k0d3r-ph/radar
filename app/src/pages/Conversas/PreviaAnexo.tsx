import { useEffect, useMemo, useState } from "react";
import { FileText, Mic, X } from "lucide-react";

interface Props {
  arquivo: File;
  /** Áudio gravado na tela (sai como mensagem de voz). */
  voz: boolean;
  tamanho: string;
  desabilitado: boolean;
  onRemover: () => void;
}

/**
 * Endereços da prévia aguardando liberação. A liberação espera um instante para o
 * modo estrito do React (que desmonta e remonta) não invalidar a prévia ainda na tela.
 */
const revogacoesPendentes = new Map<string, number>();

type TipoPrevia = "imagem" | "video" | "audio" | "outro";

function tipoPrevia(arquivo: File): TipoPrevia {
  if (arquivo.type.startsWith("image/")) return "imagem";
  if (arquivo.type.startsWith("video/")) return "video";
  if (arquivo.type.startsWith("audio/")) return "audio";
  return "outro";
}

/**
 * Anexo pronto para enviar, com prévia: imagem (inclusive print colado), vídeo e áudio
 * aparecem como no envio; outros arquivos mostram nome e tamanho.
 */
export function PreviaAnexo({ arquivo, voz, tamanho, desabilitado, onRemover }: Props) {
  const tipo = tipoPrevia(arquivo);
  const url = useMemo(() => (tipo === "outro" ? null : URL.createObjectURL(arquivo)), [arquivo, tipo]);
  /** Arquivo cuja prévia o navegador não conseguiu exibir. */
  const [falhouEm, setFalhouEm] = useState<File | null>(null);
  const falhou = falhouEm === arquivo;
  const setFalhou = () => setFalhouEm(arquivo);

  useEffect(() => {
    if (!url) return;
    const pendente = revogacoesPendentes.get(url);
    if (pendente !== undefined) {
      window.clearTimeout(pendente);
      revogacoesPendentes.delete(url);
    }
    return () => {
      revogacoesPendentes.set(url, window.setTimeout(() => {
        URL.revokeObjectURL(url);
        revogacoesPendentes.delete(url);
      }, 1000));
    };
  }, [url]);

  const rotulo = voz ? "Mensagem de voz" : arquivo.name;
  const comPrevia = url && !falhou;

  return (
    <div className={`conversas-anexo${comPrevia && tipo !== "audio" ? " com-previa" : ""}`}>
      {comPrevia && tipo === "imagem" && (
        <img className="conversas-anexo-previa" src={url} alt={`Prévia de ${arquivo.name}`} onError={setFalhou} />
      )}
      {comPrevia && tipo === "video" && (
        <video
          className="conversas-anexo-previa"
          src={url}
          controls
          preload="metadata"
          aria-label={`Prévia do vídeo ${arquivo.name}`}
          onError={setFalhou}
        />
      )}
      <div className="conversas-anexo-info">
        <div className="conversas-anexo-cabecalho">
          {voz ? <Mic size={16} aria-hidden="true" /> : !comPrevia && <FileText size={16} aria-hidden="true" />}
          <span className="conversas-anexo-nome" title={rotulo}>{rotulo}</span>
          <span className="conversas-anexo-tamanho">{tamanho}</span>
          <button
            type="button"
            className="conversas-botao-icone conversas-anexo-remover"
            onClick={onRemover}
            disabled={desabilitado}
            aria-label={voz ? "Descartar a gravação" : `Remover o anexo ${arquivo.name}`}
            title={voz ? "Descartar gravação" : "Remover anexo"}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
        {comPrevia && tipo === "audio" && (
          <audio
            className="conversas-anexo-audio"
            src={url}
            controls
            preload="metadata"
            aria-label={voz ? "Ouvir a gravação antes de enviar" : `Ouvir ${arquivo.name}`}
            onError={setFalhou}
          />
        )}
        {voz && <span className="conversas-anexo-dica">Ouça antes de enviar. Mensagem de voz vai sem legenda.</span>}
        {falhou && <span className="conversas-anexo-dica">O navegador não consegue mostrar a prévia deste arquivo, mas ele pode ser enviado.</span>}
      </div>
    </div>
  );
}
