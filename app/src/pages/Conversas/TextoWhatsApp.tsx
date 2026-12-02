import { Fragment, type ReactNode } from "react";

/** Marcações de formatação do WhatsApp numa mesma linha: *negrito*, _itálico_ e ~riscado~. */
const MARCACAO = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;

/** Endereços com http(s):// ou começando por www. (o resto da linha até um espaço). */
const LINK = /((?:https?:\/\/|www\.)[^\s<>"]+)/gi;
/** Pontuação que costuma fechar a frase, não o endereço ("veja https://x.com."). */
const PONTUACAO_FINAL = /[.,;:!?)\]}'*_~]+$/;

/** Separa a pontuação final do link e devolve o endereço que o navegador deve abrir. */
function separarLink(trecho: string): { link: string; resto: string; href: string | null } {
  let link = trecho;
  let resto = "";
  const final = PONTUACAO_FINAL.exec(link);
  if (final) {
    // Mantém o ")" que fecha um "(" do próprio endereço (ex.: links da Wikipédia).
    let corte = final[0];
    if (corte.startsWith(")") && (link.match(/\(/g)?.length ?? 0) > (link.slice(0, -corte.length).match(/\)/g)?.length ?? 0)) {
      corte = corte.slice(1);
    }
    if (corte) {
      link = link.slice(0, -corte.length);
      resto = corte;
    }
  }
  const href = /^https?:\/\//i.test(link) ? link : `https://${link}`;
  try {
    const url = new URL(href);
    if (url.protocol !== "http:" && url.protocol !== "https:") return { link: trecho, resto: "", href: null };
    if (!url.hostname.includes(".")) return { link: trecho, resto: "", href: null };
    return { link, resto, href: url.href };
  } catch {
    return { link: trecho, resto: "", href: null };
  }
}

function formatar(texto: string, chave: string): ReactNode[] {
  return texto.split(MARCACAO).map((parte, i) => {
    const key = `${chave}-${i}`;
    if (i % 2 === 0) return <Fragment key={key}>{parte}</Fragment>;
    const conteudo = parte.slice(1, -1);
    if (parte.startsWith("*")) return <strong key={key}>{conteudo}</strong>;
    if (parte.startsWith("_")) return <em key={key}>{conteudo}</em>;
    return <s key={key}>{conteudo}</s>;
  });
}

/**
 * Texto da mensagem com a formatação do WhatsApp aplicada e os links clicáveis (abrem em
 * outra aba). Nada é interpretado como HTML.
 */
export function TextoWhatsApp({ texto }: { texto: string }) {
  const partes = texto.split(LINK);
  return (
    <>
      {partes.map((parte, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{formatar(parte, String(i))}</Fragment>;
        const { link, resto, href } = separarLink(parte);
        if (!href) return <Fragment key={i}>{formatar(parte, String(i))}</Fragment>;
        return (
          <Fragment key={i}>
            <a className="conversas-link" href={href} target="_blank" rel="noopener noreferrer">
              {link}
            </a>
            {resto}
          </Fragment>
        );
      })}
    </>
  );
}
