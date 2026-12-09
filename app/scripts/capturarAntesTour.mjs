/**
 * Captura "como era antes" para o tour das novidades (campo `imagemAntes` do catálogo).
 *
 * Abre uma versão antiga do app (commit `--ref`) numa pasta temporária, entra no ambiente LOCAL
 * (Auth Emulator + API local já rodando, ver server/EMULADOR.md), abre a `--rota` e fotografa o
 * elemento `--seletor` nos temas escuro e claro. Grava em public/novidades/<nome>-antes(-claro).png.
 *
 *   npm run tour:captura -- --ref 38c2950 --rota /conversas --seletor ".conversas-cabecalho" --nome 2026-12-07-05
 *
 * Use como --ref o commit anterior à mudança (ex.: `git log -S "classe-nova"` e acrescente ^).
 * O seletor precisa existir na versão antiga; escolha a mesma área que o `alvoAntes` marca hoje.
 * Usa o Edge ou o Chrome instalados (playwright-core não baixa navegador).
 * Login: RADAR_CAPTURA_EMAIL / RADAR_CAPTURA_SENHA (padrão: master@local.test / senha123, do seed local).
 */
import { spawn, execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const APP = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RAIZ = resolve(APP, "..");
const PORTA = 5180;
const VIEWPORT = { width: 1440, height: 900 };

function argumentos() {
  const lista = process.argv.slice(2);
  const valor = (nome) => {
    const i = lista.indexOf(`--${nome}`);
    return i >= 0 ? lista[i + 1] : undefined;
  };
  const args = { ref: valor("ref"), rota: valor("rota"), seletor: valor("seletor"), nome: valor("nome") };
  const faltando = Object.entries(args).filter(([, v]) => !v).map(([k]) => `--${k}`);
  if (faltando.length) {
    console.error(`Faltou ${faltando.join(", ")}. Exemplo no cabeçalho de scripts/capturarAntesTour.mjs.`);
    process.exit(1);
  }
  if (!args.rota.startsWith("/")) {
    // O Git Bash troca "/conversas" por um caminho do Windows; no PowerShell isso não acontece.
    console.error(`--rota deve começar com "/" (recebido: ${args.rota}). No Git Bash, rode com MSYS_NO_PATHCONV=1.`);
    process.exit(1);
  }
  if (!/^[\w.-]+$/.test(args.nome)) {
    console.error("--nome só com letras, números, ponto e hífen (ex.: 2026-12-07-05).");
    process.exit(1);
  }
  return args;
}

/** Só roda contra o ambiente local: o app precisa estar configurado para o Auth Emulator. */
function exigirAmbienteLocal() {
  const env = join(APP, ".env.local");
  const local = existsSync(env) && /^VITE_USE_FIREBASE_EMULATOR=true\s*$/m.test(readFileSync(env, "utf8"));
  if (!local) {
    console.error("app/.env.local precisa de VITE_USE_FIREBASE_EMULATOR=true. A captura não entra em produção.");
    process.exit(1);
  }
  return env;
}

async function esperarServidor(url, limiteMs = 60000) {
  const inicio = Date.now();
  while (Date.now() - inicio < limiteMs) {
    try {
      const resposta = await fetch(url);
      if (resposta.ok) return;
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`A versão antiga não respondeu em ${url}.`);
}

async function abrirNavegador() {
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ channel });
    } catch {
      /* tenta o próximo */
    }
  }
  throw new Error("Nenhum navegador encontrado (Edge ou Chrome).");
}

async function capturar(navegador, base, { rota, seletor }, tema, arquivo) {
  const contexto = await navegador.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2 });
  await contexto.addInitScript((t) => window.localStorage.setItem("theme", t), tema);
  const pagina = await contexto.newPage();
  try {
    await pagina.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
    await pagina.fill("#email", process.env.RADAR_CAPTURA_EMAIL || "master@local.test");
    await pagina.fill("#password", process.env.RADAR_CAPTURA_SENHA || "senha123");
    await pagina.click('button[type="submit"]');
    await pagina.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 });

    await pagina.goto(`${base}${rota}`, { waitUntil: "domcontentloaded" });
    const alvo = pagina.locator(seletor).first();
    await alvo.waitFor({ state: "visible", timeout: 30000 });
    // Deixa a tela assentar e tira o que não é da tela: avisos, pop-ups e o botão de tarefas.
    await pagina.waitForTimeout(2500);
    await pagina.addStyleTag({ content: "[data-sonner-toaster], .checklist-flutuante-botao { display: none !important; }" });
    await pagina.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
    await pagina.waitForTimeout(300);
    await alvo.screenshot({ path: arquivo, animations: "disabled" });
    console.log(`Gravado: ${arquivo}`);
  } finally {
    await contexto.close();
  }
}

async function main() {
  const args = argumentos();
  const env = exigirAmbienteLocal();
  const sha = execFileSync("git", ["rev-parse", "--short", `${args.ref}^{commit}`], { cwd: RAIZ, encoding: "utf8" }).trim();
  const pasta = join(tmpdir(), `radar-tour-${sha}-${Date.now()}`);
  const saida = join(APP, "public", "novidades");
  mkdirSync(saida, { recursive: true });

  console.log(`Abrindo a versão ${sha} em ${pasta}…`);
  execFileSync("git", ["worktree", "add", "--detach", pasta, sha], { cwd: RAIZ, stdio: "ignore" });
  const modulos = join(pasta, "app", "node_modules");
  let vite;
  let navegador;
  try {
    symlinkSync(join(APP, "node_modules"), modulos, "junction");
    copyFileSync(env, join(pasta, "app", ".env.local"));
    vite = spawn(process.execPath, [join(APP, "node_modules", "vite", "bin", "vite.js"), "--port", String(PORTA), "--strictPort"], {
      cwd: join(pasta, "app"),
      stdio: "ignore",
    });
    const base = `http://localhost:${PORTA}`;
    await esperarServidor(base);
    navegador = await abrirNavegador();
    await capturar(navegador, base, args, "dark", join(saida, `${args.nome}-antes.png`));
    await capturar(navegador, base, args, "light", join(saida, `${args.nome}-antes-claro.png`));
  } finally {
    await navegador?.close();
    vite?.kill();
    // Remove o atalho antes da pasta, para nunca apagar o node_modules de verdade.
    if (existsSync(modulos)) unlinkSync(modulos);
    execFileSync("git", ["worktree", "remove", "--force", pasta], { cwd: RAIZ, stdio: "ignore" });
  }
}

main().catch((erro) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
