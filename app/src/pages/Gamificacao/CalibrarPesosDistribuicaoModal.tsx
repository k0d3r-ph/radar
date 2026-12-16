import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Plus, Scale, Trash2 } from "lucide-react";
import {
  LIMITE_FAIXAS,
  PESOS_DISTRIBUICAO_PADRAO,
  problemaFaixasProgresso,
  problemaFaixasTreinamento,
  type PesosDistribuicao,
} from "../../utils/pesosDistribuicao";
import "../RelatorioIndicadoresTreinamento/EditarMetasPainelModal.css";
import "./ConfigurarPontuacoesModal.css";
import "./CalibrarPesosDistribuicaoModal.css";

interface Props {
  pesos: PesosDistribuicao;
  onSalvar: (pesos: PesosDistribuicao) => Promise<void>;
  onCancelar: () => void;
}

/** Faixa em edição: os campos guardam o texto digitado (aceita vírgula). */
interface LinhaFaixa {
  chave: number;
  limite: string;
  peso: string;
}

type Grupo = "treinamentos" | "progresso";

const formatar = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function interpretar(texto: string): number {
  const limpo = texto.trim().replace(/\s/g, "").replace(",", ".");
  if (!limpo || !/^\d+(\.\d+)?$/.test(limpo)) return Number.NaN;
  return Number(limpo);
}

let proximaChave = 1;
const novaChave = () => proximaChave++;

const linhasTreinamento = (pesos: PesosDistribuicao): LinhaFaixa[] =>
  pesos.treinamentos.map((f) => ({ chave: novaChave(), limite: String(f.ateDias), peso: formatar(f.peso) }));
const linhasProgresso = (pesos: PesosDistribuicao): LinhaFaixa[] =>
  pesos.progresso.map((f) => ({ chave: novaChave(), limite: String(f.ateProgresso), peso: formatar(f.peso) }));

/** Calibração dos pesos do "Próximo cliente" (somente Master). */
export function CalibrarPesosDistribuicaoModal({ pesos, onSalvar, onCancelar }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const descricaoId = useId();
  const prefixo = useId();
  const [treinos, setTreinos] = useState<LinhaFaixa[]>(() => linhasTreinamento(pesos));
  const [progresso, setProgresso] = useState<LinhaFaixa[]>(() => linhasProgresso(pesos));
  const [tentouSalvar, setTentouSalvar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroGeral, setErroGeral] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focoAnterior = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>("input")?.focus();
    return () => {
      dialog.close();
      if (focoAnterior instanceof HTMLElement && focoAnterior.isConnected) focoAnterior.focus({ preventScroll: true });
    };
  }, []);

  const montar = (): PesosDistribuicao => ({
    treinamentos: treinos.map((l) => ({ ateDias: interpretar(l.limite), peso: interpretar(l.peso) })),
    progresso: progresso.map((l) => ({ ateProgresso: interpretar(l.limite), peso: interpretar(l.peso) })),
  });
  const rascunho = montar();
  const erroTreinos = problemaFaixasTreinamento(rascunho.treinamentos);
  const erroProgresso = problemaFaixasProgresso(rascunho.progresso);
  const temErro = !!erroTreinos || !!erroProgresso;

  const setGrupo = (grupo: Grupo) => (grupo === "treinamentos" ? setTreinos : setProgresso);

  const atualizar = (grupo: Grupo, chave: number, alteracao: Partial<LinhaFaixa>) =>
    setGrupo(grupo)((atual) => atual.map((l) => (l.chave === chave ? { ...l, ...alteracao } : l)));

  const remover = (grupo: Grupo, chave: number) =>
    setGrupo(grupo)((atual) => atual.filter((l) => l.chave !== chave));

  const incluir = (grupo: Grupo) =>
    setGrupo(grupo)((atual) => {
      const ultimo = interpretar(atual[atual.length - 1]?.limite ?? "0");
      const passo = grupo === "treinamentos" ? 15 : 10;
      const maximo = grupo === "treinamentos" ? 365 : 99;
      const limite = Number.isFinite(ultimo) ? Math.min(ultimo + passo, maximo) : "";
      return [...atual, { chave: novaChave(), limite: String(limite), peso: "0" }];
    });

  function restaurarPadrao() {
    setTreinos(linhasTreinamento(PESOS_DISTRIBUICAO_PADRAO));
    setProgresso(linhasProgresso(PESOS_DISTRIBUICAO_PADRAO));
    setTentouSalvar(false);
  }

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setTentouSalvar(true);
    setErroGeral("");
    if (temErro || salvando) return;
    setSalvando(true);
    try {
      await onSalvar(rascunho);
    } catch (error) {
      console.error("Erro ao salvar os pesos do Próximo cliente:", error);
      setErroGeral("Não foi possível salvar os pesos. Verifique sua conexão e tente novamente.");
      setSalvando(false);
    }
  }

  /** Início da faixa, a partir do limite da anterior (ou 1 dia / 0%). */
  const inicioFaixa = (linhas: LinhaFaixa[], indice: number, grupo: Grupo) => {
    if (indice === 0) return grupo === "treinamentos" ? "1" : "0";
    const anterior = interpretar(linhas[indice - 1].limite);
    return Number.isFinite(anterior) ? String(anterior + 1) : "…";
  };

  const renderGrupo = (grupo: Grupo, linhas: LinhaFaixa[], erro: string | null) => {
    const ehTreino = grupo === "treinamentos";
    const unidade = ehTreino ? "dias" : "%";
    const erroId = `${prefixo}-${grupo}-erro`;
    return (
      <>
        <div className="pesos-faixas" role="list">
          {linhas.map((linha, indice) => {
            const campo = `${prefixo}-${grupo}-${linha.chave}`;
            const inicio = inicioFaixa(linhas, indice, grupo);
            return (
              <div className="pesos-faixa" role="listitem" key={linha.chave}>
                <span className="pesos-faixa-intervalo">
                  {ehTreino ? `De ${inicio} até` : `De ${inicio}% até`}
                </span>
                <div className="metas-painel-entrada">
                  <label htmlFor={`${campo}-limite`} className="pontuacao-sr">
                    Faixa {indice + 1}: limite em {ehTreino ? "dias" : "percentual de progresso"}
                  </label>
                  <input id={`${campo}-limite`} type="text" inputMode="numeric" autoComplete="off"
                    value={linha.limite} disabled={salvando}
                    aria-invalid={tentouSalvar && !!erro} aria-describedby={tentouSalvar && erro ? erroId : undefined}
                    onChange={(e) => atualizar(grupo, linha.chave, { limite: e.target.value })} />
                  <span className="metas-painel-unidade">{unidade}</span>
                </div>
                <div className="metas-painel-entrada">
                  <label htmlFor={`${campo}-peso`} className="pesos-faixa-rotulo-peso">Peso</label>
                  <input id={`${campo}-peso`} type="text" inputMode="decimal" autoComplete="off"
                    value={linha.peso} disabled={salvando}
                    aria-invalid={tentouSalvar && !!erro} aria-describedby={tentouSalvar && erro ? erroId : undefined}
                    onChange={(e) => atualizar(grupo, linha.chave, { peso: e.target.value })} />
                </div>
                <button type="button" className="pesos-faixa-remover"
                  disabled={salvando || linhas.length <= 1}
                  aria-label={`Remover faixa ${indice + 1}`} title="Remover faixa"
                  onClick={() => remover(grupo, linha.chave)}>
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
        {tentouSalvar && erro && <small id={erroId} className="metas-painel-erro" role="alert">{erro}</small>}
        <button type="button" className="pontuacao-incluir pesos-incluir"
          disabled={salvando || linhas.length >= LIMITE_FAIXAS} onClick={() => incluir(grupo)}>
          <Plus size={14} aria-hidden="true" /> Adicionar faixa
        </button>
      </>
    );
  };

  return createPortal(
    <dialog ref={dialogRef} className="metas-painel-dialog pontuacao-dialog pesos-dialog" aria-labelledby={tituloId} aria-describedby={descricaoId}
      onCancel={(event) => { event.preventDefault(); if (!salvando) onCancelar(); }}>
      <form className="metas-painel-conteudo" onSubmit={salvar} noValidate>
        <Scale size={26} aria-hidden="true" />
        <h2 id={tituloId}>Pesos do Próximo cliente</h2>
        <p id={descricaoId}>
          Vence quem tiver a menor carga. Ajuste quanto cada treinamento recente e cada cliente
          na esteira pesam na carga do treinador. A fila muda assim que você salva; para o restante
          da equipe, em até 5 minutos ao abrir a Gamificação.
        </p>

        <h3 className="pontuacao-secao">Treinamentos realizados</h3>
        <p className="pontuacao-ajuda">
          Cada treinamento vale o peso da faixa de idade em que está. Depois da última faixa, ele
          deixa de contar. Cancelados e ausentes não entram.
        </p>
        {renderGrupo("treinamentos", treinos, erroTreinos)}

        <h3 className="pontuacao-secao">Clientes na esteira, por progresso</h3>
        <p className="pontuacao-ajuda">
          Cada cliente ativo vale o peso da faixa de progresso em que está; acima da última faixa,
          vale 0. O total é multiplicado pelo fator de capacidade do treinador, ajustado no
          cadastro de cada um em Usuários.
        </p>
        {renderGrupo("progresso", progresso, erroProgresso)}

        {tentouSalvar && temErro && <p className="metas-painel-erro" role="alert">Corrija as faixas destacadas antes de salvar.</p>}
        {erroGeral && <p className="metas-painel-erro" role="alert">{erroGeral}</p>}

        <div className="metas-painel-acoes pesos-acoes">
          <button type="button" className="pesos-restaurar" onClick={restaurarPadrao} disabled={salvando}>
            Restaurar padrão
          </button>
          <button type="button" onClick={onCancelar} disabled={salvando}>Cancelar</button>
          <button type="submit" disabled={salvando}>{salvando ? "Salvando..." : "Salvar pesos"}</button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
