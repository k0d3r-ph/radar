import { useCallback, useEffect, useRef, useState } from "react";

/** Gravações longas viram arquivos grandes e ninguém escuta: para sozinha nesse limite. */
export const DURACAO_MAXIMA_GRAVACAO_S = 15 * 60;

/** Formatos na ordem de preferência; o servidor converte qualquer um para mensagem de voz (OGG/Opus). */
const FORMATOS = [
  { mime: "audio/ogg;codecs=opus", extensao: "ogg" },
  { mime: "audio/webm;codecs=opus", extensao: "webm" },
  { mime: "audio/webm", extensao: "webm" },
  { mime: "audio/mp4", extensao: "m4a" },
];

export type EstadoGravador = "parado" | "pedindo" | "gravando";

function mensagemErroMicrofone(erro: unknown): string {
  const nome = erro instanceof DOMException ? erro.name : "";
  if (nome === "NotAllowedError" || nome === "SecurityError") {
    return "O navegador bloqueou o microfone. Libere o acesso no ícone de cadeado da barra de endereço e tente de novo.";
  }
  if (nome === "NotFoundError" || nome === "OverconstrainedError") return "Nenhum microfone encontrado neste computador.";
  if (nome === "NotReadableError") return "O microfone está em uso por outro programa. Feche-o e tente de novo.";
  return "Não foi possível usar o microfone. Tente de novo.";
}

/**
 * Grava áudio do microfone. `parar` entrega o arquivo em `aoConcluir`; `cancelar` descarta.
 * O microfone é liberado ao terminar, ao cancelar e ao desmontar a tela.
 */
export function useGravadorAudio(aoConcluir: (arquivo: File) => void, aoErro: (mensagem: string) => void) {
  const [estado, setEstado] = useState<EstadoGravador>("parado");
  const [segundos, setSegundos] = useState(0);
  const gravadorRef = useRef<MediaRecorder | null>(null);
  const fluxoRef = useRef<MediaStream | null>(null);
  const partesRef = useRef<Blob[]>([]);
  const descartarRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const aoConcluirRef = useRef(aoConcluir);
  const aoErroRef = useRef(aoErro);
  useEffect(() => {
    aoConcluirRef.current = aoConcluir;
    aoErroRef.current = aoErro;
  });

  const liberar = useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    fluxoRef.current?.getTracks().forEach((faixa) => faixa.stop());
    fluxoRef.current = null;
    gravadorRef.current = null;
    setEstado("parado");
    setSegundos(0);
  }, []);

  const parar = useCallback(() => {
    const gravador = gravadorRef.current;
    if (gravador && gravador.state !== "inactive") gravador.stop();
  }, []);

  const cancelar = useCallback(() => {
    descartarRef.current = true;
    const gravador = gravadorRef.current;
    if (gravador && gravador.state !== "inactive") gravador.stop();
    else liberar();
  }, [liberar]);

  const iniciar = useCallback(async () => {
    if (gravadorRef.current || fluxoRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      aoErroRef.current("Este navegador não grava áudio. Use o Chrome, o Edge ou o Firefox atualizados.");
      return;
    }
    setEstado("pedindo");
    let fluxo: MediaStream;
    try {
      fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (erro) {
      setEstado("parado");
      aoErroRef.current(mensagemErroMicrofone(erro));
      return;
    }
    const formato = FORMATOS.find((f) => MediaRecorder.isTypeSupported(f.mime));
    let gravador: MediaRecorder;
    try {
      gravador = new MediaRecorder(fluxo, formato ? { mimeType: formato.mime, audioBitsPerSecond: 32_000 } : undefined);
    } catch {
      fluxo.getTracks().forEach((faixa) => faixa.stop());
      setEstado("parado");
      aoErroRef.current("Não foi possível iniciar a gravação neste navegador.");
      return;
    }
    fluxoRef.current = fluxo;
    gravadorRef.current = gravador;
    partesRef.current = [];
    descartarRef.current = false;
    gravador.ondataavailable = (e) => {
      if (e.data.size > 0) partesRef.current.push(e.data);
    };
    gravador.onstop = () => {
      const partes = partesRef.current;
      partesRef.current = [];
      const descartar = descartarRef.current;
      liberar();
      if (descartar || partes.length === 0) return;
      const mime = (gravador.mimeType || formato?.mime || "audio/webm").split(";")[0];
      const extensao = FORMATOS.find((f) => f.mime.startsWith(mime))?.extensao ?? "webm";
      const blob = new Blob(partes, { type: mime });
      if (blob.size === 0) {
        aoErroRef.current("A gravação ficou vazia. Confira o microfone e grave de novo.");
        return;
      }
      aoConcluirRef.current(new File([blob], `gravacao.${extensao}`, { type: mime }));
    };
    gravador.start(1000);
    setEstado("gravando");
    setSegundos(0);
    const inicio = Date.now();
    timerRef.current = window.setInterval(() => {
      const decorridos = Math.floor((Date.now() - inicio) / 1000);
      setSegundos(decorridos);
      if (decorridos >= DURACAO_MAXIMA_GRAVACAO_S && gravador.state !== "inactive") gravador.stop();
    }, 250);
  }, [liberar]);

  // Saiu da tela no meio da gravação: descarta e solta o microfone.
  useEffect(() => () => {
    descartarRef.current = true;
    const gravador = gravadorRef.current;
    if (gravador && gravador.state !== "inactive") gravador.stop();
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    fluxoRef.current?.getTracks().forEach((faixa) => faixa.stop());
  }, []);

  return { estado, segundos, iniciar, parar, cancelar };
}

export function formatarDuracaoGravacao(segundos: number): string {
  const m = Math.floor(segundos / 60);
  const s = segundos % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
