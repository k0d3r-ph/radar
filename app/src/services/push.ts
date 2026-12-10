import { RADAR_API_URL } from "./apiConfig";
import { auth } from "./firebase";

/**
 * Notificações push neste aparelho (celular ou computador) e registro do service worker.
 * O servidor guarda a inscrição por usuário; ver server/NOTIFICACOES_PUSH.md.
 */

const CHAVE_ATIVO = "radar:push:ativo";
const TEMPO_LIMITE_MS = 20_000;

export type SituacaoPush =
  /** Navegador sem suporte a push (ex.: Safari do iPhone fora do app instalado). */
  | "indisponivel"
  /** iPhone/iPad no navegador: só recebe depois de instalar na tela de início. */
  | "requer-instalacao"
  /** A pessoa bloqueou as notificações do Radar nas configurações do navegador. */
  | "bloqueado"
  | "desativado"
  | "ativado";

export function ehIOS(): boolean {
  const ua = navigator.userAgent;
  // iPadOS se apresenta como Mac; o toque denuncia.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** O Radar está aberto como app instalado (tela cheia, sem a barra do navegador). */
export function appInstalado(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function suportaPush(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** Sinal síncrono para evitar aviso duplicado (notificação da página + push) neste aparelho. */
export function pushAtivoNesteAparelho(): boolean {
  try {
    const uid = auth.currentUser?.uid;
    return !!uid && localStorage.getItem(CHAVE_ATIVO) === uid;
  } catch {
    return false;
  }
}

function marcarAtivo(uid: string | null) {
  try {
    if (uid) localStorage.setItem(CHAVE_ATIVO, uid);
    else localStorage.removeItem(CHAVE_ATIVO);
  } catch {
    // Navegação privada sem localStorage: só perde a proteção contra aviso duplicado.
  }
}

let registro: Promise<ServiceWorkerRegistration | null> | null = null;

/** Registra o service worker (uma vez por carregamento). Sem suporte, devolve null. */
export function registrarServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return Promise.resolve(null);
  if (!registro) {
    registro = navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .catch((erro) => {
        console.warn("[Push] Não foi possível registrar o service worker:", erro);
        registro = null;
        return null;
      });
  }
  return registro;
}

async function requisitar<T>(caminho: string, corpo?: unknown): Promise<T> {
  const usuario = auth.currentUser;
  if (!usuario) throw new Error("Entre novamente no Radar.");
  let resposta: Response;
  try {
    resposta = await fetch(`${RADAR_API_URL}/api/push/${caminho}`, {
      method: corpo === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${await usuario.getIdToken()}`,
        ...(corpo === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
  } catch {
    throw new Error("Sem conexão com o servidor do Radar. Verifique a internet e tente novamente.");
  }
  const dados = (await resposta.json().catch(() => ({}))) as T & { error?: string };
  if (!resposta.ok) {
    throw new Error(
      dados.error ||
        (resposta.status === 404
          ? "O servidor do Radar ainda não tem as notificações no celular. Atualize o backend."
          : "Não foi possível atualizar as notificações. Tente novamente."),
    );
  }
  return dados;
}

function chaveParaBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const binario = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binario.length));
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

function mesmaChave(inscricao: PushSubscription, chavePublica: string): boolean {
  const atual = inscricao.options?.applicationServerKey;
  if (!atual) return true; // Navegadores que não expõem a chave: confia na inscrição.
  const a = new Uint8Array(atual);
  const b = chaveParaBytes(chavePublica);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function inscricaoAtual(): Promise<PushSubscription | null> {
  if (!suportaPush()) return null;
  const reg = await registrarServiceWorker();
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function situacaoPush(): Promise<SituacaoPush> {
  if (!suportaPush()) return ehIOS() && !appInstalado() ? "requer-instalacao" : "indisponivel";
  if (Notification.permission === "denied") return "bloqueado";
  if (Notification.permission !== "granted") return "desativado";
  const inscricao = await inscricaoAtual();
  return inscricao && pushAtivoNesteAparelho() ? "ativado" : "desativado";
}

/** Pede permissão, inscreve o aparelho e registra no servidor para o usuário atual. */
export async function ativarPush(): Promise<void> {
  if (!suportaPush()) {
    throw new Error(
      ehIOS() && !appInstalado()
        ? "No iPhone, instale o Radar na tela de início e abra por lá para ativar as notificações."
        : "Este navegador não recebe notificações. Use o Chrome, o Edge, o Firefox ou o Safari atualizado.",
    );
  }
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") {
    throw new Error(
      permissao === "denied"
        ? "As notificações do Radar estão bloqueadas. Libere nas configurações do navegador (ícone do cadeado, ao lado do endereço) e tente de novo."
        : "Para receber os avisos, permita as notificações quando o navegador perguntar.",
    );
  }
  const reg = await registrarServiceWorker();
  if (!reg) throw new Error("Não foi possível preparar as notificações neste navegador. Recarregue a página e tente de novo.");

  const { chavePublica } = await requisitar<{ chavePublica: string }>("configuracao");
  let inscricao = await reg.pushManager.getSubscription();
  if (inscricao && !mesmaChave(inscricao, chavePublica)) {
    await inscricao.unsubscribe().catch(() => undefined);
    inscricao = null;
  }
  if (!inscricao) {
    inscricao = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chavePublica) });
  }
  await requisitar("inscricoes", { inscricao: inscricao.toJSON() });
  marcarAtivo(auth.currentUser?.uid ?? null);
}

/** Para de receber neste aparelho (os outros aparelhos da pessoa continuam recebendo). */
export async function desativarPush(): Promise<void> {
  const inscricao = await inscricaoAtual();
  marcarAtivo(null);
  if (!inscricao) return;
  const { endpoint } = inscricao;
  await inscricao.unsubscribe().catch(() => undefined);
  await requisitar("inscricoes/remover", { endpoint });
}

export async function enviarPushTeste(): Promise<number> {
  const { aparelhos } = await requisitar<{ aparelhos: number }>("teste", {});
  return aparelhos;
}

/**
 * Ao entrar: se este aparelho já recebe notificações, confirma a inscrição no servidor
 * para o usuário atual (outra pessoa pode ter usado o aparelho) e renova a chave se mudou.
 */
export async function sincronizarPush(): Promise<void> {
  if (!suportaPush() || Notification.permission !== "granted") return;
  const inscricao = await inscricaoAtual();
  if (!inscricao || !auth.currentUser) return;
  const { chavePublica } = await requisitar<{ chavePublica: string }>("configuracao");
  if (!mesmaChave(inscricao, chavePublica)) {
    await ativarPush();
    return;
  }
  await requisitar("inscricoes", { inscricao: inscricao.toJSON() });
  marcarAtivo(auth.currentUser.uid);
}

/** Ao sair: o aparelho deixa de receber os avisos de quem saiu (computador compartilhado). */
export async function encerrarPushAoSair(): Promise<void> {
  try {
    await desativarPush();
  } catch {
    // Sem rede ao sair: a inscrição volta a ser da próxima pessoa que ativar neste aparelho.
  }
}
