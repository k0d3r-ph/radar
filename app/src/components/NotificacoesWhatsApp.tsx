import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { conectarSocketWhatsApp, type NotificacaoChat } from "../services/conversasWhatsApp";
import { subtituloConversa, tituloConversa } from "../pages/Conversas/formatacaoChat";
import { prepararSomNotificacao, tocarSomNotificacao } from "../utils/somNotificacao";
import { CartaoNotificacaoWhatsApp } from "./CartaoNotificacaoWhatsApp";
import { pushAtivoNesteAparelho } from "../services/push";

const TAMANHO_PREVIA = 160;
const DURACAO_MS = 12000;

function previa({ conversa, mensagem }: NotificacaoChat): string {
  const texto = (conversa.ultimaMensagemPrevia || mensagem.texto || "Nova mensagem").replace(/\s+/g, " ").trim();
  return texto.length > TAMANHO_PREVIA ? `${texto.slice(0, TAMANHO_PREVIA - 1)}…` : texto;
}

/**
 * Pop-up (com som) de mensagem nova do WhatsApp para quem está de plantão: o servidor só
 * manda o aviso para essas pessoas. Fica montado em todas as telas; não avisa da conversa
 * que já está aberta e visível. Com a aba em segundo plano, usa também a notificação do
 * sistema, se permitida.
 */
export function NotificacoesWhatsApp() {
  const navigate = useNavigate();
  const location = useLocation();
  const localRef = useRef({ pathname: location.pathname, search: location.search });
  const navigateRef = useRef(navigate);

  useEffect(() => {
    localRef.current = { pathname: location.pathname, search: location.search };
    navigateRef.current = navigate;
  }, [location.pathname, location.search, navigate]);

  useEffect(() => prepararSomNotificacao(), []);

  useEffect(() => {
    const socket = conectarSocketWhatsApp();
    /** Mensagens acumuladas no pop-up de cada conversa (zera quando ele fecha). */
    const acumuladas = new Map<string, number>();

    socket.on("whatsapp-notificacao", (notificacao: NotificacaoChat) => {
      const { conversa } = notificacao;
      const visivel = document.visibilityState === "visible";
      const { pathname, search } = localRef.current;
      const abertaAgora = pathname === "/conversas" && new URLSearchParams(search).get("conversa") === conversa.id;
      if (visivel && abertaAgora) return;

      tocarSomNotificacao();

      const nome = tituloConversa(conversa);
      const empresa = subtituloConversa(conversa);
      const texto = previa(notificacao);
      const idToast = `whatsapp-${conversa.id}`;
      const abrir = () => {
        toast.dismiss(idToast);
        navigateRef.current(`/conversas?conversa=${encodeURIComponent(conversa.id)}`);
      };

      // Com as notificações push ativas neste aparelho, o aviso do sistema já chega pelo push
      // (service worker); criar outro aqui duplicaria.
      if (!visivel && !pushAtivoNesteAparelho() && typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          const aviso = new Notification(`Nova mensagem de ${nome}`, {
            body: empresa ? `${empresa}\n${texto}` : texto,
            tag: idToast,
            silent: true,
          });
          aviso.onclick = () => {
            window.focus();
            abrir();
            aviso.close();
          };
        } catch {
          // Alguns navegadores (ex.: Android) só aceitam notificação por service worker: fica o pop-up.
        }
      }

      // Uma mensagem nova da mesma conversa substitui o pop-up anterior em vez de empilhar.
      const quantidade = (acumuladas.get(conversa.id) ?? 0) + 1;
      acumuladas.set(conversa.id, quantidade);
      const limpar = () => acumuladas.delete(conversa.id);
      toast.custom(
        () => (
          <CartaoNotificacaoWhatsApp
            conversaId={conversa.id}
            nome={nome}
            empresa={empresa}
            texto={texto}
            quantidade={quantidade}
            onAbrir={abrir}
            onFechar={() => toast.dismiss(idToast)}
          />
        ),
        {
          id: idToast,
          duration: DURACAO_MS,
          unstyled: true,
          // Sem o fundo, a borda e o espaçamento padrão do Toaster: o cartão tem o próprio visual.
          style: { padding: 0, minWidth: 0, background: "transparent", border: "none", boxShadow: "none" },
          onDismiss: limpar,
          onAutoClose: limpar,
        },
      );
    });

    return () => {
      socket.off("whatsapp-notificacao");
      socket.disconnect();
    };
  }, []);

  return null;
}
