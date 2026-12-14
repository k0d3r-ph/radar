import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Plug, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { buscarAvisosIntegracao, type AvisoIntegracao } from "../services/integracoes";
import "./AvisosIntegracao.css";

const INTERVALO_MS = 60_000;
const DURACAO_MS = 15_000;
const MAXIMO_INDIVIDUAIS = 3;
const TAMANHO_PREVIA = 220;

const chaveVisto = (uid: string) => `radar:avisosIntegracao:${uid}`;

function lerVisto(uid: string): number | null {
  try {
    const bruto = localStorage.getItem(chaveVisto(uid));
    const valor = Number(bruto);
    return bruto !== null && bruto !== "" && Number.isSafeInteger(valor) && valor >= 0 ? valor : null;
  } catch { return null; }
}

function gravarVisto(uid: string, id: number) {
  try { localStorage.setItem(chaveVisto(uid), String(id)); } catch { /* modo privado: avisa de novo na próxima sessão */ }
}

const previa = (texto: string) => {
  const limpo = texto.replace(/\s+/g, " ").trim();
  return limpo.length > TAMANHO_PREVIA ? `${limpo.slice(0, TAMANHO_PREVIA - 1)}…` : limpo;
};

/**
 * Pop-up quando um sistema integrado (ex.: o sistema do CS) registra uma atualização numa
 * ocorrência. Fica montado em todas as telas, para todos os perfis. Consulta o servidor a cada
 * minuto com a aba visível; quem acabou de entrar não recebe avisos antigos.
 */
export function AvisosIntegracao() {
  const { user, role } = useAuth();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => { navigateRef.current = navigate; }, [navigate]);
  const podeAbrir = role !== "painel";

  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return;
    let ativo = true;
    let consultando = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    function mostrar(aviso: AvisoIntegracao) {
      const idToast = `integracao-${aviso.id}`;
      const titulo = `${aviso.sistema ?? "Sistema integrado"} atualizou ${aviso.numero ? `a ocorrência ${aviso.numero}` : "uma ocorrência"}`;
      const abrir = () => {
        toast.dismiss(idToast);
        navigateRef.current(`/historico?ocorrencia=${encodeURIComponent(aviso.ocorrenciaId)}`);
      };
      toast.custom(() => (
        <div className="aviso-integracao" role="status" aria-live="polite">
          <div className="aviso-integracao-topo">
            <span className="aviso-integracao-origem"><Plug size={13} aria-hidden="true" /> Integração</span>
            <button type="button" className="aviso-integracao-fechar" aria-label="Fechar aviso" onClick={() => toast.dismiss(idToast)}>
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <p className="aviso-integracao-titulo">{titulo}</p>
          {aviso.empresa && <p className="aviso-integracao-empresa">{aviso.empresa}{aviso.idCentral ? ` · IdCentral ${aviso.idCentral}` : ""}</p>}
          <p className="aviso-integracao-texto">{previa(aviso.descricao)}</p>
          <div className="aviso-integracao-rodape">
            <span>{aviso.autor ? `Por ${aviso.autor} · ` : ""}{new Date(aviso.recebidaEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
            {podeAbrir && <button type="button" className="aviso-integracao-abrir" onClick={abrir}>Abrir ocorrência</button>}
          </div>
        </div>
      ), { id: idToast, duration: DURACAO_MS });
    }

    async function consultar() {
      if (consultando || document.visibilityState !== "visible") return;
      consultando = true;
      try {
        const visto = lerVisto(uid!);
        const r = await buscarAvisosIntegracao(visto);
        if (!ativo) return;
        if (visto === null) { gravarVisto(uid!, r.ultimoId); return; }
        if (!r.atualizacoes.length) {
          // Avisos limpos no servidor (retenção de 30 dias) ou banco recriado: recomeça do atual.
          if (r.ultimoId < visto) gravarVisto(uid!, r.ultimoId);
          return;
        }
        const novos = r.atualizacoes;
        gravarVisto(uid!, novos[novos.length - 1].id);
        if (novos.length > MAXIMO_INDIVIDUAIS) {
          toast.info(`${novos.length} atualizações chegaram de sistemas integrados. Veja as mais recentes abaixo.`, { duration: DURACAO_MS });
        }
        novos.slice(-MAXIMO_INDIVIDUAIS).forEach(mostrar);
      } catch {
        // Silencioso: o aviso é complementar e a próxima consulta tenta de novo.
      } finally {
        consultando = false;
      }
    }

    const aoMudarVisibilidade = () => { if (document.visibilityState === "visible") void consultar(); };
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    timer = setInterval(() => void consultar(), INTERVALO_MS);
    void consultar();
    return () => {
      ativo = false;
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
    };
  }, [user?.uid, podeAbrir]);

  return null;
}
