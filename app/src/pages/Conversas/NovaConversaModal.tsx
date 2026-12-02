import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Empresa } from "../../types";
import { iniciarConversaChat, type ConversaChat } from "../../services/conversasWhatsApp";
import { listarEmpresas } from "../../services/empresas";
import { formatarTelefoneExibicao, obterDestinatariosCliente } from "../../utils/telefone";
import { normalizarBusca } from "./formatacaoChat";

interface Props {
  /** Sem o WhatsApp conectado não dá para conferir o número nem enviar. */
  conectado: boolean;
  onFechar: () => void;
  onCriada: (conversa: ConversaChat) => void;
}

interface ContatoCadastrado {
  chave: string;
  nome: string;
  nomeEmpresa: string;
  /** Dígitos com DDI, como o WhatsApp usa. */
  telefone: string;
}

const LIMITE_RESULTADOS = 30;

/**
 * Abre uma conversa com um número que ainda não falou com o Radar: digitado ou escolhido
 * entre os contatos dos clientes. O servidor confere se o número tem WhatsApp; se a conversa
 * já existe, ela é aberta.
 */
export function NovaConversaModal({ conectado, onFechar, onCriada }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const telefoneRef = useRef<HTMLInputElement>(null);
  const tituloId = useId();
  const telefoneId = useId();
  const nomeId = useId();
  const buscaId = useId();
  const erroTelefoneId = useId();
  const erroId = useId();

  const [telefone, setTelefone] = useState("");
  const [nome, setNome] = useState("");
  const [busca, setBusca] = useState("");
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [erroCarregar, setErroCarregar] = useState("");
  const [erroTelefone, setErroTelefone] = useState("");
  const [erro, setErro] = useState("");
  const [abrindo, setAbrindo] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focoAnterior = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    telefoneRef.current?.focus();
    return () => {
      focoAnterior?.focus?.();
    };
  }, []);

  useEffect(() => {
    let ativo = true;
    listarEmpresas()
      .then((lista) => {
        if (ativo) setEmpresas(lista);
      })
      .catch(() => {
        if (ativo) setErroCarregar("Não foi possível carregar os contatos dos clientes. Digite o número acima.");
      });
    return () => {
      ativo = false;
    };
  }, []);

  const contatos = useMemo<ContatoCadastrado[]>(() => {
    if (!empresas) return [];
    return empresas
      .flatMap((empresa) => obterDestinatariosCliente(empresa).map((d) => ({
        chave: `${empresa.id}-${d.telefone}`,
        nome: d.nome,
        nomeEmpresa: empresa.nomeEmpresa,
        telefone: d.telefone,
      })))
      .sort((a, b) => a.nomeEmpresa.localeCompare(b.nomeEmpresa, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [empresas]);

  const resultados = useMemo(() => {
    const termo = normalizarBusca(busca);
    if (!termo) return [];
    const digitos = busca.replace(/\D/g, "");
    return contatos
      .filter((c) =>
        normalizarBusca(`${c.nome} ${c.nomeEmpresa}`).includes(termo) || (digitos.length >= 3 && c.telefone.includes(digitos)),
      )
      .slice(0, LIMITE_RESULTADOS);
  }, [contatos, busca]);

  function escolherContato(contato: ContatoCadastrado) {
    setTelefone(formatarTelefoneExibicao(contato.telefone) || `+${contato.telefone}`);
    setNome(contato.nome === "Cliente" ? "" : contato.nome);
    setErroTelefone("");
    setErro("");
    telefoneRef.current?.focus();
  }

  async function abrir() {
    if (abrindo) return;
    const digitos = telefone.replace(/\D/g, "");
    if (digitos.length < 10) {
      setErroTelefone("Informe o número com DDD, por exemplo (86) 98102-0204. Para fora do Brasil, comece com + e o código do país.");
      telefoneRef.current?.focus();
      return;
    }
    setAbrindo(true);
    setErro("");
    try {
      onCriada(await iniciarConversaChat(telefone, nome.trim() || null));
    } catch (e) {
      // Os dados ficam no formulário para corrigir e tentar de novo.
      setErro(e instanceof Error ? e.message : "Não foi possível iniciar a conversa. Tente de novo.");
      setAbrindo(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="conversas-modal"
      aria-labelledby={tituloId}
      onCancel={(e) => {
        e.preventDefault();
        if (!abrindo) onFechar();
      }}
    >
      <form
        className="conversas-modal-conteudo"
        onSubmit={(e) => {
          e.preventDefault();
          abrir();
        }}
      >
        <h2 id={tituloId} className="conversas-modal-titulo">Nova conversa</h2>
        <p className="conversas-modal-descricao">
          Digite o número ou escolha um contato de cliente. O Radar confere se o número tem WhatsApp
          e abre a conversa (se ela já existir, abre a mesma).
        </p>

        {!conectado && (
          <p className="conversas-modal-erro" role="alert">
            O WhatsApp está desconectado. Reconecte na tela WhatsApp para iniciar conversas.
          </p>
        )}

        <label htmlFor={telefoneId} className="conversas-modal-label">Telefone (com DDD)</label>
        <input
          ref={telefoneRef}
          id={telefoneId}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          className="conversas-modal-input"
          placeholder="(86) 98102-0204"
          value={telefone}
          maxLength={25}
          onChange={(e) => {
            setTelefone(e.target.value);
            setErroTelefone("");
            setErro("");
          }}
          aria-invalid={!!erroTelefone}
          aria-describedby={erroTelefone ? erroTelefoneId : undefined}
        />
        {erroTelefone && <p id={erroTelefoneId} className="conversas-modal-erro">{erroTelefone}</p>}

        <label htmlFor={nomeId} className="conversas-modal-label">Nome do contato (opcional)</label>
        <input
          id={nomeId}
          className="conversas-modal-input"
          placeholder="Como aparece na lista de conversas"
          value={nome}
          maxLength={120}
          autoComplete="off"
          onChange={(e) => setNome(e.target.value)}
        />

        <label htmlFor={buscaId} className="conversas-modal-label">Ou busque um contato de cliente</label>
        <input
          id={buscaId}
          type="search"
          className="conversas-modal-input"
          placeholder="Nome do cliente, do contato ou parte do telefone"
          value={busca}
          autoComplete="off"
          onChange={(e) => setBusca(e.target.value)}
        />
        {busca.trim() && (
          <div className="conversas-modal-lista conversas-nova-lista" role="group" aria-label="Contatos encontrados">
            {erroCarregar ? (
              <p className="conversas-modal-erro" role="alert">{erroCarregar}</p>
            ) : !empresas ? (
              <p className="conversas-modal-vazio">Carregando contatos…</p>
            ) : resultados.length === 0 ? (
              <p className="conversas-modal-vazio">Nenhum contato encontrado para "{busca}".</p>
            ) : (
              resultados.map((contato) => (
                <button
                  key={contato.chave}
                  type="button"
                  className="conversas-modal-opcao conversas-encaminhar-opcao"
                  onClick={() => escolherContato(contato)}
                  disabled={abrindo}
                >
                  <span className="conversas-encaminhar-nome">
                    <span>{contato.nome} · {contato.nomeEmpresa}</span>
                    <span className="conversas-encaminhar-sub">
                      {formatarTelefoneExibicao(contato.telefone) || `+${contato.telefone}`}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {erro && <p id={erroId} className="conversas-modal-erro" role="alert">{erro}</p>}

        <div className="conversas-modal-acoes">
          <button type="button" className="conversas-botao-secundario" onClick={onFechar} disabled={abrindo}>
            Cancelar
          </button>
          <button type="submit" className="conversas-botao-primario" disabled={!conectado || !telefone.trim() || abrindo}>
            {abrindo ? "Conferindo número…" : "Abrir conversa"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
