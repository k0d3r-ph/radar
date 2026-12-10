import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellOff, CheckCircle2, Download, Send, Share, Smartphone, X } from "lucide-react";
import { toast } from "sonner";
import { instalarApp, useInstalacaoApp } from "../services/instalacaoApp";
import {
  ativarPush,
  desativarPush,
  ehIOS,
  enviarPushTeste,
  situacaoPush,
  type SituacaoPush,
} from "../services/push";
import "./AppCelularModal.css";

interface Props {
  role: string | null;
  onFechar: () => void;
}

const ROTULO_SITUACAO: Record<SituacaoPush, string> = {
  ativado: "Ativadas neste aparelho",
  desativado: "Desativadas neste aparelho",
  bloqueado: "Bloqueadas no navegador",
  "requer-instalacao": "Instale o app para ativar",
  indisponivel: "Indisponíveis neste navegador",
};

const AJUDA_SITUACAO: Partial<Record<SituacaoPush, string>> = {
  bloqueado:
    "O navegador está bloqueando os avisos do Radar. Toque no cadeado ao lado do endereço (ou em Configurações do site), libere as notificações e volte aqui.",
  "requer-instalacao":
    "No iPhone e no iPad, os avisos só chegam com o Radar instalado na tela de início. Siga os passos acima e abra o Radar pelo ícone novo.",
  indisponivel:
    "Este navegador não recebe notificações. Use o Chrome, o Edge, o Firefox ou o Safari atualizado.",
};

/** Instalar o Radar como app e ligar as notificações push neste aparelho. */
export function AppCelularModal({ role, onFechar }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { instalado, podeInstalar } = useInstalacaoApp();
  const [situacao, setSituacao] = useState<SituacaoPush | null>(null);
  const [ocupado, setOcupado] = useState<"ativar" | "desativar" | "teste" | "instalar" | null>(null);
  const [erro, setErro] = useState("");
  const ios = ehIOS();
  const recebeChat = role === "master" || role === "treinador";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  const atualizarSituacao = useCallback(async () => {
    try {
      setSituacao(await situacaoPush());
    } catch {
      setSituacao("indisponivel");
    }
  }, []);

  useEffect(() => {
    let ativo = true;
    situacaoPush().then(
      (atual) => { if (ativo) setSituacao(atual); },
      () => { if (ativo) setSituacao("indisponivel"); },
    );
    return () => { ativo = false; };
  }, [instalado]);

  async function executar(acao: NonNullable<typeof ocupado>, tarefa: () => Promise<void>) {
    setOcupado(acao);
    setErro("");
    try {
      await tarefa();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível concluir. Tente novamente.");
    } finally {
      setOcupado(null);
      void atualizarSituacao();
    }
  }

  const ativar = () =>
    executar("ativar", async () => {
      await ativarPush();
      toast.success("Notificações ativadas neste aparelho.");
      // Confirma na hora que o caminho todo funciona (servidor → serviço de push → aparelho).
      await enviarPushTeste().catch(() => undefined);
    });

  const desativar = () =>
    executar("desativar", async () => {
      await desativarPush();
      toast.success("Este aparelho não vai mais receber os avisos do Radar.");
    });

  const testar = () =>
    executar("teste", async () => {
      const aparelhos = await enviarPushTeste();
      if (aparelhos === 0) {
        throw new Error("Nenhum aparelho seu está inscrito no servidor. Desative e ative de novo as notificações.");
      }
      toast.success(
        aparelhos === 1
          ? "Notificação de teste enviada. Ela deve aparecer em alguns segundos."
          : `Notificação de teste enviada para ${aparelhos} aparelhos seus.`,
      );
    });

  const instalar = () =>
    executar("instalar", async () => {
      if (await instalarApp()) toast.success("Radar instalado! Abra pelo ícone na tela inicial.");
    });

  return (
    <dialog
      ref={dialogRef}
      className="app-celular-dialog"
      aria-labelledby="app-celular-titulo"
      aria-describedby="app-celular-descricao"
      onCancel={(event) => {
        event.preventDefault();
        if (!ocupado) onFechar();
      }}
    >
      <header className="app-celular-header">
        <div>
          <h2 id="app-celular-titulo">Radar no celular</h2>
          <p id="app-celular-descricao">
            Instale o Radar como aplicativo e receba os avisos mesmo com ele fechado.
          </p>
        </div>
        <button type="button" className="app-celular-fechar" aria-label="Fechar" disabled={!!ocupado} onClick={onFechar}>
          <X size={20} />
        </button>
      </header>

      <section className="app-celular-secao" aria-labelledby="app-celular-instalar">
        <h3 id="app-celular-instalar">
          <Smartphone size={17} aria-hidden="true" /> Aplicativo
        </h3>
        {instalado ? (
          <p className="app-celular-ok">
            <CheckCircle2 size={16} aria-hidden="true" /> O Radar está instalado e aberto como app.
          </p>
        ) : podeInstalar ? (
          <>
            <p>Fica com ícone próprio na tela inicial e abre em tela cheia, sem a barra do navegador.</p>
            <div className="app-celular-acoes">
              <button type="button" className="app-celular-primario" disabled={!!ocupado} onClick={() => void instalar()}>
                <Download size={16} aria-hidden="true" /> {ocupado === "instalar" ? "Instalando…" : "Instalar o Radar"}
              </button>
            </div>
          </>
        ) : ios ? (
          <ol className="app-celular-passos">
            <li>Abra o Radar no <strong>Safari</strong>.</li>
            <li>
              Toque em <strong>Compartilhar</strong> <Share size={14} aria-label="(ícone de quadrado com seta para cima)" /> na barra
              do Safari.
            </li>
            <li>Escolha <strong>Adicionar à Tela de Início</strong> e toque em <strong>Adicionar</strong>.</li>
            <li>Abra o Radar pelo ícone novo e volte aqui para ativar as notificações.</li>
          </ol>
        ) : (
          <ol className="app-celular-passos">
            <li>Abra o Radar no <strong>Chrome</strong> ou no <strong>Edge</strong> do celular.</li>
            <li>
              Toque no menu <strong>⋮</strong> e escolha <strong>Instalar app</strong> ou{" "}
              <strong>Adicionar à tela inicial</strong>.
            </li>
            <li>No computador, use o ícone de instalar que aparece no fim da barra de endereço.</li>
          </ol>
        )}
      </section>

      <section className="app-celular-secao" aria-labelledby="app-celular-notificacoes">
        <h3 id="app-celular-notificacoes">
          <Bell size={17} aria-hidden="true" /> Notificações
        </h3>
        <p className="app-celular-situacao" role="status">
          <span className={`app-celular-indicador app-celular-indicador--${situacao ?? "carregando"}`} aria-hidden="true" />
          {situacao ? ROTULO_SITUACAO[situacao] : "Verificando…"}
        </p>
        {situacao && AJUDA_SITUACAO[situacao] && <p className="app-celular-ajuda">{AJUDA_SITUACAO[situacao]}</p>}

        <p className="app-celular-lista-titulo">O que chega neste aparelho:</p>
        <ul className="app-celular-lista">
          <li>Tarefas criadas ou repassadas para você por outra pessoa.</li>
          {recebeChat && (
            <li>
              Mensagens novas do WhatsApp enquanto você estiver de <strong>plantão</strong> (tela Conversas → Plantão).
            </li>
          )}
        </ul>

        {erro && (
          <p className="app-celular-erro" role="alert">
            {erro}
          </p>
        )}

        <div className="app-celular-acoes">
          {(situacao === "desativado" || situacao === "bloqueado") && (
            <button type="button" className="app-celular-primario" disabled={!!ocupado} onClick={() => void ativar()}>
              <Bell size={16} aria-hidden="true" /> {ocupado === "ativar" ? "Ativando…" : "Ativar notificações"}
            </button>
          )}
          {situacao === "ativado" && (
            <>
              <button type="button" className="app-celular-primario" disabled={!!ocupado} onClick={() => void testar()}>
                <Send size={16} aria-hidden="true" /> {ocupado === "teste" ? "Enviando…" : "Enviar notificação de teste"}
              </button>
              <button type="button" className="app-celular-secundario" disabled={!!ocupado} onClick={() => void desativar()}>
                <BellOff size={16} aria-hidden="true" /> {ocupado === "desativar" ? "Desativando…" : "Desativar neste aparelho"}
              </button>
            </>
          )}
        </div>
      </section>
    </dialog>
  );
}
