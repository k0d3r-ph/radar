import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import type { Empresa, Ocorrencia } from "../../types";
import { listarEmpresas, isEmpresaInterna } from "../../services/empresas";
import { listarOcorrencias } from "../../services/ocorrencias";
import { listarUsuarios } from "../../services/auth";
import { marcarAvisoSuporteContatado, marcarAvisoSuporteContatoRealizado } from "../../services/avisosSuporte";
import { filtrarAvisosSuporte, type AvisoSuporte } from "../../utils/avisosSuporte";
import { formatarNome } from "../../utils/formatarNome";

/** Mesmo intervalo da Home: a sincronização é incremental, então repetir é barato. */
const INTERVALO_ATUALIZACAO_MS = 60_000;

/**
 * Avisos "cliente em treinamento contatou o Suporte" na tela Conversas, com a mesma regra
 * e as mesmas ações da Home. Os dados vêm das listas sincronizadas (empresas e ocorrências).
 */
export function useAvisosSuporte(uid: string | null) {
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [historico, setHistorico] = useState<Ocorrencia[]>([]);
  const [nomesUsuarios, setNomesUsuarios] = useState<Map<string, string>>(() => new Map());
  const [agora, setAgora] = useState(() => Date.now());
  const [salvandoId, setSalvandoId] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    Promise.all([listarEmpresas(), listarOcorrencias()])
      .then(([listaEmpresas, ocorrencias]) => {
        if (!ativo) return;
        setEmpresas(listaEmpresas.filter((e) => !isEmpresaInterna(e)));
        setHistorico(ocorrencias);
        setAgora(Date.now());
      })
      .catch((erro) => console.error("Erro ao carregar os avisos de Suporte:", erro));
    listarUsuarios()
      .then((usuarios) => {
        if (ativo) setNomesUsuarios(new Map(usuarios.map((u) => [u.uid, formatarNome(u.nome)])));
      })
      .catch(() => undefined);
    const intervalo = setInterval(() => {
      listarOcorrencias(true)
        .then((ocorrencias) => {
          if (!ativo) return;
          setHistorico(ocorrencias);
          setAgora(Date.now());
        })
        .catch((erro) => console.error("Erro ao atualizar os avisos de Suporte:", erro));
    }, INTERVALO_ATUALIZACAO_MS);
    return () => {
      ativo = false;
      clearInterval(intervalo);
    };
  }, []);

  const avisos = useMemo<AvisoSuporte<Empresa>[]>(
    () => filtrarAvisosSuporte(historico, empresas, agora),
    [historico, empresas, agora],
  );

  const aplicar = useCallback(
    async (ocorrenciaId: string, acao: () => Promise<Partial<Ocorrencia>>, mensagemErro: string) => {
      setSalvandoId(ocorrenciaId);
      try {
        const alteracao = await acao();
        setHistorico((atual) => atual.map((o) => (o.id === ocorrenciaId ? { ...o, ...alteracao } : o)));
        return true;
      } catch (erro) {
        console.error(mensagemErro, erro);
        toast.error(`${mensagemErro} Tente de novo.`);
        return false;
      } finally {
        setSalvandoId(null);
      }
    },
    [],
  );

  const marcarContatado = useCallback(
    (ocorrenciaId: string) =>
      aplicar(ocorrenciaId, () => marcarAvisoSuporteContatado(ocorrenciaId, uid ?? ""), "Não foi possível marcar o aviso como contatado."),
    [aplicar, uid],
  );

  const alternarContatoRealizado = useCallback(
    (ocorrenciaId: string, realizado: boolean) =>
      aplicar(
        ocorrenciaId,
        () => marcarAvisoSuporteContatoRealizado(ocorrenciaId, uid ?? "", realizado),
        "Não foi possível atualizar o status de contato.",
      ),
    [aplicar, uid],
  );

  return { avisos, nomesUsuarios, salvandoId, marcarContatado, alternarContatoRealizado };
}
