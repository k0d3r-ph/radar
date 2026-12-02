import { useEffect, useRef, useState } from "react";
import { User } from "lucide-react";
import { iniciaisContato, matizContato, urlFotoContato } from "./fotosContato";

interface Props {
  conversaId: string;
  /** Nome exibido da conversa, para as iniciais quando não há foto. */
  titulo: string;
  tamanho?: number;
  /** Com foto, o avatar vira botão que amplia a imagem (no cabeçalho da conversa). */
  onAmpliar?: (url: string) => void;
}

/**
 * Foto de perfil do contato, carregada só quando aparece na tela. Sem foto (ou enquanto
 * carrega), mostra as iniciais numa cor fixa da conversa. É decorativa: o nome já está ao lado.
 */
export function AvatarContato({ conversaId, titulo, tamanho = 40, onAmpliar }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visivel, setVisivel] = useState(false);
  const [foto, setFoto] = useState<{ conversaId: string; url: string | null } | null>(null);
  const [falhouId, setFalhouId] = useState<string | null>(null);

  useEffect(() => {
    const elemento = ref.current;
    if (!elemento) return;
    const observador = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting)) {
        setVisivel(true);
        observador.disconnect();
      }
    }, { rootMargin: "120px" });
    observador.observe(elemento);
    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    if (!visivel) return;
    let ativo = true;
    urlFotoContato(conversaId).then((url) => {
      if (ativo) setFoto({ conversaId, url });
    });
    return () => {
      ativo = false;
    };
  }, [visivel, conversaId]);

  const url = foto?.conversaId === conversaId && falhouId !== conversaId ? foto.url : null;
  const iniciais = iniciaisContato(titulo);

  const estilo = { width: tamanho, height: tamanho, fontSize: tamanho * 0.38, backgroundColor: `hsl(${matizContato(conversaId)} 40% 36%)` };

  if (url && onAmpliar) {
    return (
      <span ref={ref} className="conversas-avatar-ampliavel">
        <button
          type="button"
          className="conversas-avatar conversas-avatar-botao"
          style={estilo}
          onClick={() => onAmpliar(url)}
          aria-label={`Ampliar a foto de ${titulo || "contato"}`}
          title="Ampliar foto"
        >
          <img src={url} alt="" decoding="async" onError={() => setFalhouId(conversaId)} />
        </button>
      </span>
    );
  }

  return (
    <span
      ref={ref}
      className="conversas-avatar"
      aria-hidden="true"
      style={estilo}
    >
      {url ? (
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFalhouId(conversaId)} />
      ) : iniciais ? (
        iniciais
      ) : (
        <User size={tamanho * 0.5} />
      )}
    </span>
  );
}
