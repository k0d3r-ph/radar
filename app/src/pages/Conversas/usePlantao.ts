import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { listarUsuarios } from "../../services/auth";
import { definirPlantaoChat, obterPlantaoChat } from "../../services/conversasWhatsApp";
import { formatarNome } from "../../utils/formatarNome";
import { definirSomNotificacao, somNotificacaoAtivado, tocarSomNotificacao } from "../../utils/somNotificacao";

/** Só quem acessa as conversas pode ficar de plantão (mesma regra do servidor). */
const PERFIS_PLANTAO = new Set(["master", "treinador"]);

export interface PessoaPlantao {
  uid: string;
  nome: string;
}

export type PermissaoNotificacao = NotificationPermission | "indisponivel";

function permissaoAtual(): PermissaoNotificacao {
  return typeof Notification === "undefined" ? "indisponivel" : Notification.permission;
}

interface CargaPlantao {
  plantonistas: string[];
  pessoas: PessoaPlantao[];
}

async function carregarPlantao(): Promise<CargaPlantao> {
  const [plantonistas, usuarios] = await Promise.all([obterPlantaoChat(), listarUsuarios()]);
  return {
    plantonistas,
    pessoas: usuarios
      .filter((u) => PERFIS_PLANTAO.has(u.role))
      .map((u) => ({ uid: u.uid, nome: formatarNome(u.nome) || u.email || "Usuário sem nome" }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
  };
}

/**
 * Quem está de plantão no WhatsApp (recebe o pop-up de mensagem nova). A lista muda na hora
 * para todas as telas pelo evento `plantao` do socket (`aplicarPlantao`).
 */
export function usePlantao() {
  const [plantonistas, setPlantonistas] = useState<string[] | null>(null);
  const [pessoas, setPessoas] = useState<PessoaPlantao[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<ReadonlySet<string>>(() => new Set());
  const [permissao, setPermissao] = useState<PermissaoNotificacao>(permissaoAtual);
  const [som, setSom] = useState(somNotificacaoAtivado);

  const alternarSom = useCallback((ativado: boolean) => {
    definirSomNotificacao(ativado);
    setSom(ativado);
    if (ativado) tocarSomNotificacao(true);
  }, []);

  const aplicarCarga = useCallback((carga: CargaPlantao) => {
    setPlantonistas(carga.plantonistas);
    setPessoas(carga.pessoas);
    setErro(null);
  }, []);
  const aplicarErro = useCallback((e: unknown) => {
    setErro(e instanceof Error ? e.message : "Não foi possível carregar o plantão.");
  }, []);

  useEffect(() => {
    let ativo = true;
    carregarPlantao().then(
      (carga) => { if (ativo) aplicarCarga(carga); },
      (e) => { if (ativo) aplicarErro(e); },
    );
    return () => {
      ativo = false;
    };
  }, [aplicarCarga, aplicarErro]);

  /** Recarrega (botão "Tentar de novo" e reconexão do socket). */
  const recarregar = useCallback(
    () => carregarPlantao().then(aplicarCarga, aplicarErro),
    [aplicarCarga, aplicarErro],
  );

  const alternar = useCallback(async (uid: string, ativo: boolean) => {
    setSalvando((atual) => new Set(atual).add(uid));
    try {
      setPlantonistas(await definirPlantaoChat(uid, ativo));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível atualizar o plantão.");
    } finally {
      setSalvando((atual) => {
        const resto = new Set(atual);
        resto.delete(uid);
        return resto;
      });
    }
  }, []);

  const pedirPermissao = useCallback(async () => {
    if (typeof Notification === "undefined") return;
    try {
      setPermissao(await Notification.requestPermission());
    } catch {
      setPermissao(permissaoAtual());
    }
  }, []);

  return {
    plantonistas,
    pessoas,
    erro,
    salvando,
    permissao,
    som,
    alternarSom,
    testarSom: () => tocarSomNotificacao(true),
    alternar,
    pedirPermissao,
    recarregar,
    aplicarPlantao: setPlantonistas,
  };
}
