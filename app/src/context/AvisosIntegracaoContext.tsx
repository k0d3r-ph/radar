import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Plug, X } from "lucide-react";
import { useAuth } from "./AuthContext";
import {
  buscarAvisosIntegracao,
  buscarAvisosRecentesIntegracao,
  type AvisoIntegracao,
} from "../services/integracoes";
import {
  AvisosIntegracaoContext,
  type AvisosIntegracaoContextType,
  type EstadoListaAvisos,
} from "../hooks/useAvisosIntegracao";
import { previaAviso, tituloAviso } from "../utils/avisosIntegracao";
import "../components/AvisosIntegracao.css";

const INTERVALO_MS = 60_000;
const DURACAO_MS = 10_000;
const MAXIMO_INDIVIDUAIS = 3;
/** Mesmo limite do servidor para a lista do sino. */
const MAXIMO_RECENTES = 30;

/** Último aviso já mostrado em pop-up (quem acabou de entrar não recebe pop-ups antigos). */
const chaveVisto = (uid: string) => `radar:avisosIntegracao:${uid}`;
/** Último aviso já visto na lista do sino (os mais novos contam como "não lidos"). */
const chaveLido = (uid: string) => `radar:avisosIntegracaoLidos:${uid}`;
/** Avisos que a pessoa marcou como "Estou ciente" (ou abriu): saem da lista do sino. */
const chaveCientes = (uid: string) => `radar:avisosIntegracaoCientes:${uid}`;
/** Bem acima da lista do sino (30): sobra para os avisos que chegam entre uma limpeza e outra. */
const MAXIMO_CIENTES = 200;

function lerCientes(uid: string): number[] {
  try {
    const lista: unknown = JSON.parse(localStorage.getItem(chaveCientes(uid)) ?? "[]");
    return Array.isArray(lista) ? lista.filter((id): id is number => Number.isSafeInteger(id) && id > 0) : [];
  } catch { return []; }
}

function gravarCientes(uid: string, ids: number[]) {
  try { localStorage.setItem(chaveCientes(uid), JSON.stringify(ids.slice(-MAXIMO_CIENTES))); } catch { /* modo privado */ }
}

function lerMarca(chave: string): number | null {
  try {
    const bruto = localStorage.getItem(chave);
    const valor = Number(bruto);
    return bruto !== null && bruto !== "" && Number.isSafeInteger(valor) && valor >= 0 ? valor : null;
  } catch { return null; }
}

function gravarMarca(chave: string, id: number) {
  try { localStorage.setItem(chave, String(id)); } catch { /* modo privado: vale só nesta sessão */ }
}

/** Estado da lista, sempre amarrado ao usuário que o carregou (trocar de conta não mistura listas). */
interface DadosAvisos {
  uid: string;
  recentes: AvisoIntegracao[];
  lidoAte: number | null;
  cientes: number[];
  estado: EstadoListaAvisos;
}

/**
 * Atualizações que sistemas integrados (ex.: o sistema do CS) registram em ocorrências.
 * Uma única consulta por minuto (com a aba visível) alimenta o pop-up e a lista do sino.
 * O servidor faz o recorte: Master recebe todas; os demais perfis, só as das ocorrências
 * de que são responsáveis.
 */
export const AvisosIntegracaoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, role, needsPasswordChange } = useAuth();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => { navigateRef.current = navigate; }, [navigate]);

  const uid = user?.uid ?? null;
  const ativo = !!uid && !!role && role !== "painel" && !needsPasswordChange;
  const podeAbrir = role !== "painel";

  const [dados, setDados] = useState<DadosAvisos | null>(null);
  const [tentativa, setTentativa] = useState(0);
  /** Maior id conhecido (cursor das consultas incrementais) e de quem é. */
  const cursorRef = useRef<{ uid: string; id: number } | null>(null);

  /** Tira os avisos da lista do sino (e do contador) e fecha os pop-ups deles. */
  const marcarCiente = useCallback((ids: number[]) => {
    if (!uid || !ids.length) return;
    ids.forEach((id) => toast.dismiss(`integracao-${id}`));
    const cientes = [...new Set([...lerCientes(uid), ...ids])].sort((a, b) => a - b);
    gravarCientes(uid, cientes);
    setDados((d) => (d && d.uid === uid ? { ...d, cientes } : d));
  }, [uid]);

  const abrirOcorrencia = useCallback((aviso: AvisoIntegracao) => {
    marcarCiente([aviso.id]);
    navigateRef.current(`/historico?ocorrencia=${encodeURIComponent(aviso.ocorrenciaId)}`);
  }, [marcarCiente]);

  useEffect(() => {
    if (!ativo || !uid) return;
    const dono = uid;
    let vivo = true;
    let consultando = false;
    if (cursorRef.current?.uid !== dono) cursorRef.current = null;

    const atualizar = (f: (atual: DadosAvisos) => DadosAvisos) =>
      setDados((d) => f(d && d.uid === dono ? d : { uid: dono, recentes: [], lidoAte: null, cientes: [], estado: "carregando" }));

    function mostrar(aviso: AvisoIntegracao) {
      const idToast = `integracao-${aviso.id}`;
      toast.custom(() => (
        <div className="aviso-integracao" role="status" aria-live="polite">
          <div className="aviso-integracao-topo">
            <span className="aviso-integracao-origem"><Plug size={13} aria-hidden="true" /> Integração</span>
            <button type="button" className="aviso-integracao-fechar" aria-label="Fechar aviso" onClick={() => toast.dismiss(idToast)}>
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <p className="aviso-integracao-titulo">{tituloAviso(aviso)}</p>
          {aviso.empresa && <p className="aviso-integracao-empresa">{aviso.empresa}{aviso.idCentral ? ` · IdCentral ${aviso.idCentral}` : ""}</p>}
          <p className="aviso-integracao-texto">{previaAviso(aviso.descricao)}</p>
          <div className="aviso-integracao-rodape">
            <span>{aviso.autor ? `Por ${aviso.autor} · ` : ""}{new Date(aviso.recebidaEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
            <span className="aviso-integracao-acoes">
              <button type="button" className="aviso-integracao-ciente" onClick={() => marcarCiente([aviso.id])}>Estou ciente</button>
              {podeAbrir && <button type="button" className="aviso-integracao-abrir" onClick={() => abrirOcorrencia(aviso)}>Abrir ocorrência</button>}
            </span>
          </div>
        </div>
      ), { id: idToast, duration: DURACAO_MS });
    }

    /** Pop-ups só do que ainda não apareceu nesta conta (`novos` em ordem crescente de id). */
    function avisarNovos(novos: AvisoIntegracao[], ate: number) {
      const visto = lerMarca(chaveVisto(dono));
      gravarMarca(chaveVisto(dono), ate);
      if (visto === null) return; // primeiro acesso: nada de pop-ups antigos
      const pendentes = novos.filter((a) => a.id > visto);
      if (pendentes.length > MAXIMO_INDIVIDUAIS) {
        toast.info(`${pendentes.length} atualizações chegaram de sistemas integrados. Veja todas no sino de notificações.`, { duration: DURACAO_MS });
      }
      pendentes.slice(-MAXIMO_INDIVIDUAIS).forEach(mostrar);
    }

    async function carregarLista() {
      const r = await buscarAvisosRecentesIntegracao();
      if (!vivo) return;
      const cursor = Math.max(r.ultimoId, r.atualizacoes[0]?.id ?? 0);
      cursorRef.current = { uid: dono, id: cursor };
      let lido = lerMarca(chaveLido(dono));
      if (lido === null || lido > cursor) {
        // Primeiro acesso (ou avisos limpos no servidor): começa sem pendências.
        gravarMarca(chaveLido(dono), cursor);
        lido = cursor;
      }
      const lidoAte = lido;
      // Guarda só as marcas que ainda podem aparecer (as mais antigas já saíram da lista).
      const menorId = r.atualizacoes[r.atualizacoes.length - 1]?.id ?? cursor + 1;
      const cientes = lerCientes(dono).filter((id) => id >= menorId);
      gravarCientes(dono, cientes);
      atualizar(() => ({ uid: dono, recentes: r.atualizacoes, lidoAte, cientes, estado: "pronto" }));
      avisarNovos([...r.atualizacoes].reverse(), cursor);
    }

    async function buscarNovos(cursor: number) {
      const r = await buscarAvisosIntegracao(cursor);
      if (!vivo) return;
      if (!r.atualizacoes.length) {
        // Avisos limpos no servidor (retenção de 30 dias) ou banco recriado: recomeça do atual.
        if (r.ultimoId < cursor) { cursorRef.current = null; await carregarLista(); }
        else cursorRef.current = { uid: dono, id: Math.max(cursor, r.ultimoId) };
        return;
      }
      const novos = r.atualizacoes;
      const ultimo = novos[novos.length - 1].id;
      cursorRef.current = { uid: dono, id: Math.max(r.ultimoId, ultimo) };
      atualizar((d) => {
        const ids = new Set(d.recentes.map((a) => a.id));
        const recentes = [...[...novos].reverse().filter((a) => !ids.has(a.id)), ...d.recentes].slice(0, MAXIMO_RECENTES);
        return { ...d, recentes };
      });
      avisarNovos(novos, ultimo);
    }

    async function consultar() {
      if (consultando || document.visibilityState !== "visible") return;
      consultando = true;
      try {
        const cursor = cursorRef.current;
        if (cursor === null) await carregarLista();
        else await buscarNovos(cursor.id);
      } catch {
        // A próxima consulta tenta de novo; a lista só mostra erro se nunca carregou.
        if (vivo && cursorRef.current === null) atualizar((d) => ({ ...d, estado: "erro" }));
      } finally {
        consultando = false;
      }
    }

    const aoMudarVisibilidade = () => { if (document.visibilityState === "visible") void consultar(); };
    // Outra aba marcou como lidos: o contador acompanha.
    const aoMudarArmazenamento = (e: StorageEvent) => {
      if (e.key === chaveCientes(dono)) { const cientes = lerCientes(dono); atualizar((d) => ({ ...d, cientes })); return; }
      if (e.key !== chaveLido(dono)) return;
      const lido = lerMarca(chaveLido(dono));
      if (lido !== null) atualizar((d) => ({ ...d, lidoAte: lido }));
    };
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    window.addEventListener("storage", aoMudarArmazenamento);
    const timer = setInterval(() => void consultar(), INTERVALO_MS);
    void consultar();
    return () => {
      vivo = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
      window.removeEventListener("storage", aoMudarArmazenamento);
    };
  }, [ativo, uid, podeAbrir, abrirOcorrencia, marcarCiente, tentativa]);

  const meus = ativo && dados !== null && dados.uid === uid ? dados : null;
  // A lista do sino mostra só o que ainda não foi marcado como ciente nem aberto.
  const recentes = useMemo(() => {
    const cientes = new Set(meus?.cientes ?? []);
    return (meus?.recentes ?? []).filter((a) => !cientes.has(a.id));
  }, [meus]);
  const lidoAte = meus?.lidoAte ?? null;
  const estado: EstadoListaAvisos = meus?.estado ?? "carregando";

  const marcarComoLidos = useCallback(() => {
    if (!uid) return;
    const ate = Math.max(cursorRef.current?.uid === uid ? cursorRef.current.id : 0, recentes[0]?.id ?? 0);
    if (lidoAte !== null && ate <= lidoAte) return;
    gravarMarca(chaveLido(uid), ate);
    setDados((d) => (d && d.uid === uid ? { ...d, lidoAte: ate } : d));
  }, [uid, recentes, lidoAte]);

  const recarregar = useCallback(() => {
    cursorRef.current = null;
    setDados((d) => (d ? { ...d, estado: "carregando" } : d));
    setTentativa((t) => t + 1);
  }, []);

  const naoLidos = lidoAte === null ? 0 : recentes.filter((a) => a.id > lidoAte).length;

  const valor = useMemo<AvisosIntegracaoContextType>(() => ({
    recentes, estado, naoLidos, lidoAte, todasAsOcorrencias: role === "master", podeAbrir, ativo,
    marcarComoLidos, marcarCiente, recarregar, abrirOcorrencia,
  }), [recentes, estado, naoLidos, lidoAte, role, podeAbrir, ativo, marcarComoLidos, marcarCiente, recarregar, abrirOcorrencia]);

  return <AvisosIntegracaoContext.Provider value={valor}>{children}</AvisosIntegracaoContext.Provider>;
};
