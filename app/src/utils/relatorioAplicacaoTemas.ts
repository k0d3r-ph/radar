import {
  isSemAplicacaoMarcada,
  linhasNoGraficoAplicacao,
  resumirAplicacaoTemas,
  DIA_APLICACAO_ANTES_DO_TREINAMENTO,
  TOTAL_DIAS_APLICACAO,
  type LinhaAplicacaoTema,
} from "./aplicacaoTemas";

const escapar = (texto: string) =>
  texto.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const formatarDias = (dias: number) =>
  `${dias.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dia${dias === 1 ? "" : "s"}`;

// D-0 (aplicou antes do treinamento) seguido de D-1 … D-30, como na tabela da tela.
const DIAS = Array.from({ length: TOTAL_DIAS_APLICACAO + 1 }, (_, i) => i + DIA_APLICACAO_ANTES_DO_TREINAMENTO);

/** Mesmo texto auxiliar que aparece sob o tema na tabela da Esteira. */
function legendaLinha(linha: LinhaAplicacaoTema): string {
  if (!linha.realizado) return linha.data ? `Previsto ${linha.data} · aguardando treinamento` : "Aguardando treinamento";
  if ((linha.diasDecorridos ?? 0) < 1) return `(${linha.data}) · D-1 liberado a partir de amanhã`;
  if (isSemAplicacaoMarcada(linha)) return `(${linha.data}) · sem aplicação marcada`;
  return `(${linha.data})`;
}

function classeLinha(linha: LinhaAplicacaoTema): string {
  if (!linha.realizado) return "previsto";
  return isSemAplicacaoMarcada(linha) ? "nao-aplicado" : "";
}

/** Dia ainda não alcançado pelo treinamento (a tela bloqueia a marcação). */
function diaFuturo(linha: LinhaAplicacaoTema, dia: number): boolean {
  return !linha.realizado || (dia > DIA_APLICACAO_ANTES_DO_TREINAMENTO && (linha.diasDecorridos ?? 0) < dia);
}

export interface ClienteRelatorioAplicacao {
  nomeEmpresa: string;
  linhas: LinhaAplicacaoTema[];
}

const LEGENDA_GRADE = `<p class="legenda"><span class="l-marcado">✕ dia em que o cliente aplicou</span><span class="l-nao">sem aplicação marcada após o D-1</span><span class="l-futuro">dia ainda não alcançado / previsto</span></p>`;

/** Contagens que valem mesmo sem nenhuma marcação (quando não há média a calcular). */
function contarTemas(linhas: LinhaAplicacaoTema[]) {
  const realizados = linhas.filter((l) => l.realizado).length;
  const noGrafico = linhasNoGraficoAplicacao(linhas);
  const aplicados = noGrafico.filter((l) => l.diaMarcado !== undefined).length;
  return { realizados, previstos: linhas.length - realizados, aplicados, naoAplicados: noGrafico.length - aplicados };
}

/** Seção de um cliente: resumo, tabela D-N (igual à da Esteira) e gráfico de barras. */
function montarSecaoCliente({ nomeEmpresa, linhas }: ClienteRelatorioAplicacao, varios: boolean): string {
  const resumo = resumirAplicacaoTemas(linhas);
  const pontos = linhasNoGraficoAplicacao(linhas);
  const { realizados, previstos, naoAplicados } = contarTemas(linhas);
  const escalaMax = Math.max(1, resumo?.maior ?? 1);

  const cartoes = [
    ["Temas ensinados", String(realizados)],
    ["Temas previstos", String(previstos)],
    ...(resumo
      ? [
          ["Média até aplicar", formatarDias(resumo.media)],
          ["Mais rápido", formatarDias(resumo.menor)],
          ["Mais demorado", formatarDias(resumo.maior)],
        ]
      : []),
    ["Não aplicados", String(naoAplicados)],
  ]
    .map(([rotulo, valor]) => `<div class="cartao"><span>${escapar(rotulo)}</span><strong>${escapar(valor)}</strong></div>`)
    .join("");

  const cabecalhoDias = DIAS.map((d) => `<th class="dia">D-${d}</th>`).join("");
  const linhasTabela = linhas
    .map((l) => {
      const nomes = l.itens.length
        ? l.itens.map((i) => `${escapar(i.nome)}${i.adicionadoId ? " <em>· incluído</em>" : ""}`).join("<br>")
        : escapar(l.temas.join(", "));
      const celulas = DIAS.map((d) => {
        const marcado = l.diaMarcado === d;
        const classes = [marcado ? "marcado" : "", !marcado && diaFuturo(l, d) ? "futuro" : ""].filter(Boolean).join(" ");
        return `<td class="dia${classes ? ` ${classes}` : ""}">${marcado ? "✕" : ""}</td>`;
      }).join("");
      return `<tr class="${classeLinha(l)}"><th class="tema" scope="row">${nomes}<small>${escapar(legendaLinha(l))}</small></th>${celulas}</tr>`;
    })
    .join("");

  const barras = pontos
    .map((p) => {
      const dias = p.diaMarcado;
      const largura = dias === undefined ? 0 : Math.max(2, (dias / escalaMax) * 100);
      const rotulo = dias === undefined ? "Não aplicado (conta como 0)" : `D-${dias}`;
      return `<div class="barra-linha${dias === undefined ? " nao-aplicado" : ""}">
        <span class="barra-tema">${escapar(p.temas.join(", "))} <small>${escapar(p.data)}</small></span>
        <span class="barra-trilha"><span class="barra" style="width:${largura}%"></span></span>
        <span class="barra-valor">${escapar(rotulo)}</span>
      </div>`;
    })
    .join("");

  return `<section class="cliente">
  ${varios ? `<h2 class="cliente-nome">${escapar(nomeEmpresa)}</h2>` : ""}
  <div class="cartoes">${cartoes}</div>

  <h3>Aplicação dos temas na base</h3>
  ${
    linhas.length
      ? `<table class="grade"><thead><tr><th class="tema">Tema (data)</th>${cabecalhoDias}</tr></thead><tbody>${linhasTabela}</tbody></table>${LEGENDA_GRADE}`
      : `<p class="nota">Nenhum tema na tabela de aplicação.</p>`
  }

  <h3>Dias até a aplicação, por tema</h3>
  ${pontos.length && resumo ? barras : `<p class="nota">Ainda não há aplicação marcada para este cliente.</p>`}
</section>`;
}

/** Primeira página quando há mais de um cliente: um quadro comparativo. */
function montarResumoClientes(clientes: ClienteRelatorioAplicacao[]): string {
  const linhas = clientes
    .map(({ nomeEmpresa, linhas }) => {
      const resumo = resumirAplicacaoTemas(linhas);
      const { realizados, previstos, aplicados, naoAplicados } = contarTemas(linhas);
      const valores = [
        String(realizados),
        String(previstos),
        String(aplicados),
        String(naoAplicados),
        resumo ? formatarDias(resumo.media) : "—",
        resumo ? formatarDias(resumo.maior) : "—",
      ];
      return `<tr><th scope="row">${escapar(nomeEmpresa)}</th>${valores.map((v) => `<td>${escapar(v)}</td>`).join("")}</tr>`;
    })
    .join("");
  return `<section class="cliente">
  <h2 class="cliente-nome">Resumo dos ${clientes.length} clientes</h2>
  <table class="resumo">
    <thead><tr><th>Cliente</th><th>Temas ensinados</th><th>Temas previstos</th><th>Aplicados</th><th>Não aplicados</th><th>Média até aplicar</th><th>Mais demorado</th></tr></thead>
    <tbody>${linhas}</tbody>
  </table>
  <p class="nota">Em seguida, cada cliente aparece em página própria, com a tabela D-N e o gráfico.</p>
</section>`;
}

/**
 * Documento HTML autônomo (tema claro, pronto para impressão) com, para cada cliente, o
 * resumo, a tabela D-N e o gráfico de barras. Com mais de um cliente, abre com um quadro
 * comparativo e cada cliente começa em página nova. Mesmas regras da tela.
 */
export function montarHtmlRelatorioAplicacaoTemas(params: {
  clientes: ClienteRelatorioAplicacao[];
  emitidoPor?: string;
  emitidoEm?: Date;
}): string {
  const { clientes, emitidoPor, emitidoEm = new Date() } = params;
  const varios = clientes.length > 1;
  const alvo = varios ? `${clientes.length} clientes` : (clientes[0]?.nomeEmpresa ?? "");
  const titulo = `Aplicação dos temas na base — ${alvo}`;
  const dataEmissao = emitidoEm.toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
  const secoes = [
    ...(varios ? [montarResumoClientes(clientes)] : []),
    ...clientes.map((c) => montarSecaoCliente(c, varios)),
  ].join("");

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>${escapar(titulo)}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: "Segoe UI", Roboto, Arial, sans-serif; color: #1e293b; margin: 0; font-size: 12px; }
  header { border-bottom: 2px solid #2563eb; padding-bottom: 8px; margin-bottom: 12px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2.cliente-nome { font-size: 17px; margin: 0 0 10px; color: #0f172a; }
  h3 { font-size: 14px; margin: 16px 0 6px; color: #0f172a; }
  .meta { color: #64748b; margin: 0; }
  .cliente + .cliente { break-before: page; page-break-before: always; }
  .cartoes { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; }
  .cartao { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; }
  .cartao span { display: block; color: #64748b; font-size: 11px; }
  .cartao strong { font-size: 16px; }
  table.resumo { width: 100%; border-collapse: collapse; }
  table.resumo th, table.resumo td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: right; }
  table.resumo thead th { background: #f1f5f9; color: #475569; font-size: 11px; }
  table.resumo th:first-child { text-align: left; }
  table.resumo tbody th { font-weight: 600; }
  table.resumo tr { page-break-inside: avoid; }
  table.grade { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10px; }
  table.grade thead { display: table-header-group; }
  table.grade th, table.grade td { border: 1px solid #cbd5e1; padding: 3px 2px; }
  table.grade thead th { background: #f1f5f9; color: #475569; font-size: 8.5px; font-weight: 600; text-align: center; }
  table.grade th.tema { width: 23%; text-align: left; padding: 4px 6px; font-weight: 600; color: #1e293b; background: #fff; }
  table.grade thead th.tema { background: #f1f5f9; color: #475569; }
  table.grade th.tema small { display: block; font-weight: 400; color: #64748b; font-size: 8.5px; margin-top: 2px; }
  table.grade th.tema em { font-weight: 400; color: #64748b; }
  table.grade td.dia { text-align: center; font-weight: 700; color: #1d4ed8; }
  table.grade td.marcado { background: #dbeafe; }
  table.grade td.futuro { background: #f8fafc; }
  table.grade tr { page-break-inside: avoid; }
  table.grade tr.nao-aplicado th.tema, table.grade tr.nao-aplicado td { background: #fef2f2; }
  table.grade tr.nao-aplicado th.tema, table.grade tr.nao-aplicado th.tema small { color: #b91c1c; }
  table.grade tr.previsto th.tema { color: #64748b; font-weight: 400; }
  .legenda { display: flex; flex-wrap: wrap; gap: 14px; margin: 6px 0 0; color: #64748b; font-size: 10px; }
  .legenda span::before { content: ""; display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; border: 1px solid #cbd5e1; }
  .legenda .l-marcado::before { background: #dbeafe; }
  .legenda .l-nao::before { background: #fef2f2; }
  .legenda .l-futuro::before { background: #f8fafc; }
  .barra-linha { display: grid; grid-template-columns: 34% 1fr 200px; gap: 10px; align-items: center; padding: 2px 0; page-break-inside: avoid; }
  .barra-tema small { color: #64748b; }
  .barra-trilha { background: #f1f5f9; border-radius: 4px; height: 12px; overflow: hidden; }
  .barra { display: block; height: 100%; background: #2563eb; border-radius: 4px; }
  .barra-linha.nao-aplicado .barra-tema, .barra-linha.nao-aplicado .barra-valor { color: #b91c1c; }
  .nota { color: #64748b; font-size: 11px; }
  footer { margin-top: 10px; color: #94a3b8; font-size: 10px; }
</style>
</head>
<body>
  <header>
    <h1>Aplicação dos temas na base</h1>
    <p class="meta"><strong>${escapar(alvo)}</strong> · emitido em ${escapar(dataEmissao)}${emitidoPor ? ` por ${escapar(emitidoPor)}` : ""}</p>
  </header>

  ${secoes}

  <footer>D-N: dias corridos entre o treinamento e a aplicação do tema na base (D-0 a D-${TOTAL_DIAS_APLICACAO}). Temas sem marcação depois do D-1 contam como não aplicados.</footer>
</body>
</html>`;
}

/**
 * Abre a caixa de impressão do navegador com o relatório, em um iframe oculto (sem
 * pop-up). O usuário escolhe "Salvar como PDF" como destino.
 */
export function imprimirRelatorioAplicacaoTemas(html: string, tituloArquivo: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    const tituloOriginal = document.title;
    let limpo = false;
    const limpar = () => {
      if (limpo) return;
      limpo = true;
      document.title = tituloOriginal;
      iframe.remove();
    };
    iframe.onload = () => {
      const janela = iframe.contentWindow;
      if (!janela) {
        limpar();
        reject(new Error("Não foi possível preparar o relatório."));
        return;
      }
      // Alguns navegadores usam o título da página principal como nome do arquivo.
      document.title = tituloArquivo;
      janela.addEventListener("afterprint", () => setTimeout(limpar, 0), { once: true });
      janela.focus();
      janela.print();
      // Fallback para navegadores que não disparam afterprint no iframe.
      setTimeout(limpar, 60_000);
      resolve();
    };
    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  });
}
