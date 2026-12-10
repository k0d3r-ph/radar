import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UserRoundCog } from "lucide-react";
import { SelectCustomizado } from "../../components/SelectCustomizado";
import type { UsuarioDocument } from "../../services/auth";
import { formatarNome } from "../../utils/formatarNome";
import "../../components/ConfirmacaoModal.css";

/** Perfis aceitos pela API como responsável; quem tem pontos só vai para Treinador ou Master. */
const PERFIS_RESPONSAVEL = ["master", "treinador", "cs", "suporte"];
const PERFIS_GAMIFICACAO = ["master", "treinador"];
const ROTULO_PERFIL: Record<string, string> = { master: "Master", treinador: "Treinador", cs: "CS", suporte: "Suporte" };

interface Props {
  responsavelAtual: string;
  /** A ocorrência tem lançamento de pontos vinculado (ex.: Treinamento realizado). */
  temPontos: boolean;
  usuarios: UsuarioDocument[];
  salvando: boolean;
  onConfirmar: (destinoUid: string) => void;
  onCancelar: () => void;
}

export function TransferirOcorrenciaModal({ responsavelAtual, temPontos, usuarios, salvando, onConfirmar, onCancelar }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelarRef = useRef<HTMLButtonElement>(null);
  const [destino, setDestino] = useState("");
  const tituloId = useId(), descricaoId = useId(), campoId = useId();

  const opcoes = useMemo(() => {
    const atual = formatarNome(responsavelAtual).toLowerCase();
    const perfis = temPontos ? PERFIS_GAMIFICACAO : PERFIS_RESPONSAVEL;
    return usuarios
      .filter((u) => !u.inativo && perfis.includes(u.role) && formatarNome(u.nome || u.email).toLowerCase() !== atual)
      .map((u) => ({ value: u.uid, label: `${formatarNome(u.nome || u.email)} (${ROTULO_PERFIL[u.role] ?? u.role})` }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [usuarios, responsavelAtual, temPontos]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focoAnterior = document.activeElement;
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    cancelarRef.current?.focus();
    return () => {
      dialog.close();
      document.body.style.overflow = overflowAnterior;
      if (focoAnterior instanceof HTMLElement && focoAnterior.isConnected) focoAnterior.focus({ preventScroll: true });
    };
  }, []);

  const nomeDestino = opcoes.find((o) => o.value === destino)?.label.replace(/ \([^)]*\)$/, "");

  return createPortal(
    <dialog ref={dialogRef} className="confirmacao-modal transferir-ocorrencia-modal" aria-labelledby={tituloId} aria-describedby={descricaoId}
      onCancel={(event) => { event.preventDefault(); if (!salvando) onCancelar(); }}>
      <div className="confirmacao-modal-icone" aria-hidden="true"><UserRoundCog size={24} /></div>
      <h2 id={tituloId}>Transferir ocorrência</h2>
      <p id={descricaoId}>
        Hoje o responsável é <strong>{formatarNome(responsavelAtual) || "não informado"}</strong>.{" "}
        {temPontos
          ? "Os pontos de gamificação desta ocorrência saem dele e passam para o novo responsável, com o mesmo valor."
          : "Esta ocorrência não tem pontos de gamificação; só o responsável muda."}{" "}
        A troca fica registrada nas atualizações da ocorrência.
      </p>
      <div className="transferir-ocorrencia-campo">
        <label htmlFor={campoId}>Novo responsável</label>
        <SelectCustomizado id={campoId} value={destino} onChange={setDestino} opcoes={opcoes} disabled={salvando}
          ariaLabel="Novo responsável" placeholder={opcoes.length ? "Selecione um usuário" : "Nenhum usuário disponível"} />
        {temPontos && <small>Só Treinadores e Masters aparecem, porque recebem pontos.</small>}
      </div>
      <div className="confirmacao-modal-acoes">
        <button ref={cancelarRef} type="button" className="confirmacao-modal-voltar" onClick={onCancelar} disabled={salvando}>Cancelar</button>
        <button type="button" className="confirmacao-modal-confirmar" disabled={!destino || salvando} onClick={() => onConfirmar(destino)}>
          {salvando ? "Transferindo..." : nomeDestino ? `Transferir para ${nomeDestino}` : "Transferir ocorrência"}
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
