import modelo from "../assets/certificado/modelo.jpg";
import fonteTexto from "../assets/certificado/open-sans-latin.woff2";
import { especialidadeCertificado, montarPeriodoCertificado, rotuloTipoCertificado } from "./certificadoTreinamento";
import type { ConteudoCertificado } from "./certificadoTreinamento";

/*
 * O modelo é a arte do certificado (Systemsat · Infinity) com nome, faixa,
 * valores e data apagados; rótulos, logos e assinatura ficam na imagem.
 * As medidas abaixo são do modelo, 2480 × 1753 px.
 */
const LARGURA = 2480;
const ALTURA = 1753;
const CENTRO = LARGURA / 2;
const FAMILIA = "RadarCertificadoTexto";
const COR_TEXTO = "#0a2444";

let recursos: Promise<HTMLImageElement> | null = null;

function carregarImagem(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Não foi possível carregar o modelo do certificado."));
    img.src = src;
  });
}

async function carregarRecursos(): Promise<HTMLImageElement> {
  // Open Sans variável (400–700): o certificado usa o peso 700.
  const fonte = new FontFace(FAMILIA, `url(${fonteTexto})`, { weight: "400 700" });
  const [imagem] = await Promise.all([
    carregarImagem(modelo),
    fonte.load().then((f) => {
      document.fonts.add(f);
    }),
  ]);
  return imagem;
}

/** Carrega modelo e fonte uma única vez por sessão; uma falha permite nova tentativa. */
function obterRecursos(): Promise<HTMLImageElement> {
  if (!recursos) {
    recursos = carregarRecursos().catch((erro) => {
      recursos = null;
      throw erro;
    });
  }
  return recursos;
}

/** Escreve centralizado em `x`, reduzindo a fonte até caber em `larguraMax`. */
function escreverCentralizado(
  ctx: CanvasRenderingContext2D,
  texto: string,
  x: number,
  linhaBase: number,
  tamanho: number,
  larguraMax: number,
  cor: string,
) {
  let atual = tamanho;
  ctx.font = `700 ${atual}px "${FAMILIA}", "Open Sans", sans-serif`;
  const minimo = Math.round(tamanho * 0.5);
  while (atual > minimo && ctx.measureText(texto).width > larguraMax) {
    atual -= 2;
    ctx.font = `700 ${atual}px "${FAMILIA}", "Open Sans", sans-serif`;
  }
  ctx.fillStyle = cor;
  ctx.fillText(texto, x, linhaBase, larguraMax);
}

/** Desenha o certificado e devolve o canvas (2480 × 1753). */
export async function desenharCertificado(conteudo: ConteudoCertificado): Promise<HTMLCanvasElement> {
  const imagem = await obterRecursos();
  const canvas = document.createElement("canvas");
  canvas.width = LARGURA;
  canvas.height = ALTURA;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("O navegador não permitiu desenhar o certificado.");

  ctx.drawImage(imagem, 0, 0, LARGURA, ALTURA);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";

  const nome = conteudo.participante.replace(/\s+/g, " ").trim();
  escreverCentralizado(ctx, nome, CENTRO, 742, 168, 1800, COR_TEXTO);
  escreverCentralizado(ctx, especialidadeCertificado(conteudo.tipo), CENTRO, 874, 54, 1300, "#ffffff");

  // Ênfase · Carga horária · Período, alinhados aos rótulos da arte.
  escreverCentralizado(ctx, rotuloTipoCertificado(conteudo.tipo), 560, 1257, 58, 600, COR_TEXTO);
  escreverCentralizado(ctx, conteudo.cargaHoraria.trim(), 1195, 1257, 58, 480, COR_TEXTO);
  escreverCentralizado(ctx, montarPeriodoCertificado(conteudo.inicio, conteudo.fim), 1872, 1257, 58, 760, COR_TEXTO);

  // Data de emissão, sobre a linha.
  escreverCentralizado(ctx, conteudo.dataGeracao.trim(), 558, 1456, 54, 560, COR_TEXTO);

  return canvas;
}

/** Certificado em JPEG (data URL), pronto para pré-visualizar, baixar ou enviar. */
export async function gerarCertificadoImagem(conteudo: ConteudoCertificado): Promise<string> {
  const canvas = await desenharCertificado(conteudo);
  return canvas.toDataURL("image/jpeg", 0.9);
}
