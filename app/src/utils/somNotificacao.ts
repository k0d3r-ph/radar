/**
 * Som curto do aviso de mensagem nova do WhatsApp, gerado pelo Web Audio (sem arquivo).
 * O navegador só libera áudio depois de um clique ou tecla na página: `prepararSomNotificacao`
 * cria o contexto nesse primeiro gesto. A preferência fica no navegador de cada pessoa.
 */

const CHAVE_PREFERENCIA = "radar:whatsapp:som-aviso";
/** Mensagens seguidas tocam uma vez só. */
const INTERVALO_MINIMO_MS = 1500;

let contexto: AudioContext | null = null;
let ultimoToque = 0;

function obterContexto(): AudioContext | null {
  if (contexto) return contexto;
  const Construtor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Construtor) return null;
  contexto = new Construtor();
  return contexto;
}

export function somNotificacaoAtivado(): boolean {
  try {
    return localStorage.getItem(CHAVE_PREFERENCIA) !== "desligado";
  } catch {
    return true;
  }
}

export function definirSomNotificacao(ativado: boolean): void {
  try {
    if (ativado) localStorage.removeItem(CHAVE_PREFERENCIA);
    else localStorage.setItem(CHAVE_PREFERENCIA, "desligado");
  } catch {
    // Sem armazenamento (modo privado restrito): vale só nesta sessão da página.
  }
}

/** Libera o áudio no primeiro clique ou tecla. Devolve a função que remove os ouvintes. */
export function prepararSomNotificacao(): () => void {
  const liberar = () => {
    const ctx = obterContexto();
    if (ctx?.state === "suspended") void ctx.resume().catch(() => undefined);
    remover();
  };
  function remover() {
    window.removeEventListener("pointerdown", liberar);
    window.removeEventListener("keydown", liberar);
  }
  window.addEventListener("pointerdown", liberar);
  window.addEventListener("keydown", liberar);
  return remover;
}

/** Duas notas curtas e suaves. `forcar` ignora a preferência e o intervalo (botão "Testar som"). */
export function tocarSomNotificacao(forcar = false): void {
  if (!forcar && !somNotificacaoAtivado()) return;
  const agora = Date.now();
  if (!forcar && agora - ultimoToque < INTERVALO_MINIMO_MS) return;
  ultimoToque = agora;

  const ctx = obterContexto();
  if (!ctx) return;
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);

  const inicio = ctx.currentTime + 0.01;
  const notas: [frequencia: number, atraso: number][] = [[880, 0], [1318.5, 0.13]];
  for (const [frequencia, atraso] of notas) {
    const oscilador = ctx.createOscillator();
    const volume = ctx.createGain();
    oscilador.type = "sine";
    oscilador.frequency.value = frequencia;
    const t = inicio + atraso;
    volume.gain.setValueAtTime(0.0001, t);
    volume.gain.exponentialRampToValueAtTime(0.18, t + 0.015);
    volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    oscilador.connect(volume).connect(ctx.destination);
    oscilador.start(t);
    oscilador.stop(t + 0.34);
  }
}
