import { Fragment } from "react";

/** Marcações de formatação do WhatsApp numa mesma linha: *negrito*, _itálico_ e ~riscado~. */
const MARCACAO = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;

/** Texto da mensagem com a formatação do WhatsApp aplicada (sem interpretar HTML). */
export function TextoWhatsApp({ texto }: { texto: string }) {
  const partes = texto.split(MARCACAO);
  return (
    <>
      {partes.map((parte, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{parte}</Fragment>;
        const conteudo = parte.slice(1, -1);
        if (parte.startsWith("*")) return <strong key={i}>{conteudo}</strong>;
        if (parte.startsWith("_")) return <em key={i}>{conteudo}</em>;
        return <s key={i}>{conteudo}</s>;
      })}
    </>
  );
}
