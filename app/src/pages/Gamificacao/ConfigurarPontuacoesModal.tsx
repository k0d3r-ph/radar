import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Plus, SlidersHorizontal } from "lucide-react";
import {
  gerarTipoPersonalizado,
  inicioDiaBrasilia,
  LIMITE_PONTOS_ACAO,
  montarAcoesPontuacao,
  TIPOS_ACAO_AUTOMATICA,
  type AcaoPontuacao,
  type ConfigPontuacaoGamificacao,
  type TipoAcaoAutomatica,
} from "../../../../server/src/domain/pontuacaoGamificacao";
import "../RelatorioIndicadoresTreinamento/EditarMetasPainelModal.css";
import "./ConfigurarPontuacoesModal.css";

interface Props {
  config: ConfigPontuacaoGamificacao;
  onSalvar: (config: ConfigPontuacaoGamificacao) => Promise<void>;
  onCancelar: () => void;
}

interface Linha {
  tipo: string;
  label: string;
  descricao: string;
  pontos: string;
  automatica: boolean;
  personalizada: boolean;
  ativa: boolean;
  /** YYYY-MM-DD, só nas automáticas. */
  vigencia: string;
}

const formatar = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

function interpretar(texto: string): number | null {
  const limpo = texto.trim().replace(/\s/g, "").replace(",", ".");
  if (!limpo || !/^[-+]?\d+(\.\d+)?$/.test(limpo)) return null;
  return Number(limpo);
}

function hojeISO(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

function paraISO(ms?: number): string {
  return ms ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(ms)) : "";
}

function validarPontos(linha: Linha): string | null {
  if (!linha.pontos.trim()) return linha.automatica ? null : "Informe os pontos.";
  const valor = interpretar(linha.pontos);
  if (valor === null) return "Informe um número (ex.: 2 ou -1).";
  if (Math.abs(valor) > LIMITE_PONTOS_ACAO) return `Use um valor entre -${LIMITE_PONTOS_ACAO} e ${LIMITE_PONTOS_ACAO}.`;
  if ((String(valor).split(".")[1] ?? "").length > 1) return "Use no máximo 1 casa decimal.";
  return null;
}

const paraLinha = (a: AcaoPontuacao): Linha => ({
  tipo: a.tipo,
  label: a.label,
  descricao: a.descricao,
  pontos: a.pontos === null ? "" : formatar(a.pontos),
  automatica: a.automatica,
  personalizada: a.personalizada,
  ativa: a.ativa,
  vigencia: paraISO(a.vigenteDesde),
});

/** Configuração das pontuações da Gamificação (somente Master). */
export function ConfigurarPontuacoesModal({ config, onSalvar, onCancelar }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const descricaoId = useId();
  const prefixo = useId();
  const [linhas, setLinhas] = useState<Linha[]>(() => montarAcoesPontuacao(config).map(paraLinha));
  const [novaNome, setNovaNome] = useState("");
  const [novaDescricao, setNovaDescricao] = useState("");
  const [novaPontos, setNovaPontos] = useState("");
  const [erroNova, setErroNova] = useState("");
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

  const atualizar = (tipo: string, alteracao: Partial<Linha>) =>
    setLinhas((atual) => atual.map((l) => (l.tipo === tipo ? { ...l, ...alteracao } : l)));

  const erroNome = (linha: Linha) => {
    if (!linha.personalizada) return null;
    const nome = linha.label.trim().toLowerCase();
    if (!nome) return "Informe o nome da ação.";
    return linhas.some((l) => l.tipo !== linha.tipo && l.label.trim().toLowerCase() === nome) ? "Já existe uma ação com esse nome." : null;
  };
  const erros = Object.fromEntries(linhas.map((l) => [l.tipo, erroNome(l) ?? validarPontos(l)]));
  const temErro = Object.values(erros).some(Boolean);

  function incluirAcao() {
    const nome = novaNome.trim();
    const pontos = interpretar(novaPontos);
    if (!nome) return setErroNova("Informe o nome da ação.");
    if (linhas.some((l) => l.label.trim().toLowerCase() === nome.toLowerCase())) return setErroNova("Já existe uma ação com esse nome.");
    const erroPontos = validarPontos({ pontos: novaPontos, automatica: false } as Linha);
    if (erroPontos || pontos === null) return setErroNova(erroPontos ?? "Informe os pontos.");
    setLinhas((atual) => [
      ...atual,
      {
        tipo: gerarTipoPersonalizado(nome, atual.map((l) => l.tipo)),
        label: nome.slice(0, 120),
        descricao: novaDescricao.trim().slice(0, 300),
        pontos: formatar(pontos),
        automatica: false,
        personalizada: true,
        ativa: true,
        vigencia: "",
      },
    ]);
    setNovaNome("");
    setNovaDescricao("");
    setNovaPontos("");
    setErroNova("");
  }

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setTentouSalvar(true);
    setErroGeral("");
    if (temErro || salvando) return;
    const pontos: ConfigPontuacaoGamificacao["pontos"] = {};
    const vigenteDesde: ConfigPontuacaoGamificacao["vigenteDesde"] = {};
    linhas.filter((l) => !l.personalizada).forEach((l) => {
      pontos[l.tipo] = interpretar(l.pontos);
      if (l.automatica && pontos[l.tipo] !== null) {
        // Sem data informada, passa a valer a partir de hoje (não pontua o histórico).
        const inicio = inicioDiaBrasilia(l.vigencia || hojeISO());
        if (inicio) vigenteDesde[l.tipo as TipoAcaoAutomatica] = inicio;
      }
    });
    const personalizadas = linhas
      .filter((l) => l.personalizada)
      .map((l) => ({ tipo: l.tipo, label: l.label.trim(), descricao: l.descricao.trim(), pontos: interpretar(l.pontos)!, ativa: l.ativa }));
    setSalvando(true);
    try {
      await onSalvar({ pontos, vigenteDesde, personalizadas });
    } catch (error) {
      console.error("Erro ao salvar as pontuações da Gamificação:", error);
      setErroGeral("Não foi possível salvar as pontuações. Verifique sua conexão e tente novamente.");
      setSalvando(false);
    }
  }

  const renderLinha = (linha: Linha) => {
    const campo = `${prefixo}-${linha.tipo}`;
    const erro = tentouSalvar ? erros[linha.tipo] : null;
    return (
      <div className={`pontuacao-linha${linha.personalizada && !linha.ativa ? " pontuacao-linha--inativa" : ""}`} key={linha.tipo}>
        <div className="pontuacao-linha-nome">
          {linha.personalizada ? (
            <>
              <label htmlFor={`${campo}-nome`} className="pontuacao-sr">Nome da ação</label>
              <input id={`${campo}-nome`} type="text" maxLength={120} value={linha.label} disabled={salvando}
                onChange={(e) => atualizar(linha.tipo, { label: e.target.value })} />
            </>
          ) : (
            <label htmlFor={`${campo}-pontos`}>{linha.label}</label>
          )}
          {linha.descricao && <small>{linha.descricao}</small>}
        </div>
        <div className="pontuacao-linha-campos">
          <div className="metas-painel-entrada">
            {linha.personalizada && <label htmlFor={`${campo}-pontos`} className="pontuacao-sr">Pontos de {linha.label}</label>}
            <input id={`${campo}-pontos`} type="text" inputMode="decimal" autoComplete="off" value={linha.pontos}
              placeholder={linha.automatica ? "Sem valor" : undefined} disabled={salvando} aria-invalid={!!erro}
              aria-describedby={erro ? `${campo}-erro` : undefined}
              onChange={(e) => atualizar(linha.tipo, { pontos: e.target.value })} />
            <span className="metas-painel-unidade">pts</span>
          </div>
          {linha.automatica && (
            <label className="pontuacao-vigencia">
              Valer a partir de
              <input type="date" value={linha.vigencia} disabled={salvando || !linha.pontos.trim()}
                onChange={(e) => atualizar(linha.tipo, { vigencia: e.target.value })} />
            </label>
          )}
          {linha.personalizada && (
            <label className="pontuacao-ativa">
              <input type="checkbox" checked={linha.ativa} disabled={salvando}
                onChange={(e) => atualizar(linha.tipo, { ativa: e.target.checked })} />
              Disponível no lançamento
            </label>
          )}
        </div>
        {erro && <small id={`${campo}-erro`} className="metas-painel-erro">{erro}</small>}
      </div>
    );
  };

  const automaticas = linhas.filter((l) => l.automatica);
  const manuais = linhas.filter((l) => !l.automatica);

  return createPortal(
    <dialog ref={dialogRef} className="metas-painel-dialog pontuacao-dialog" aria-labelledby={tituloId} aria-describedby={descricaoId}
      onCancel={(event) => { event.preventDefault(); if (!salvando) onCancelar(); }}>
      <form className="metas-painel-conteudo" onSubmit={salvar} noValidate>
        <SlidersHorizontal size={26} aria-hidden="true" />
        <h2 id={tituloId}>Pontuações da Gamificação</h2>
        <p id={descricaoId}>
          Os valores valem para os próximos lançamentos; os pontos já registrados não mudam. Use
          números negativos para descontos.
        </p>

        <h3 className="pontuacao-secao">Lançamentos manuais</h3>
        <div className="metas-painel-campos">{manuais.map(renderLinha)}</div>

        <h3 className="pontuacao-secao">Automáticos</h3>
        <p className="pontuacao-ajuda">
          Lançados pelo Radar a cada poucos minutos, uma vez por cliente. Sem valor, a ação não
          pontua. Só eventos a partir da data informada (padrão: o dia em que o valor for salvo)
          geram pontos.
        </p>
        <div className="metas-painel-campos">
          {automaticas.filter((l) => (TIPOS_ACAO_AUTOMATICA as readonly string[]).includes(l.tipo)).map(renderLinha)}
        </div>

        <fieldset className="pontuacao-nova" disabled={salvando}>
          <legend>Nova ação manual</legend>
          <label>Nome<input type="text" maxLength={120} value={novaNome} onChange={(e) => { setNovaNome(e.target.value); setErroNova(""); }} /></label>
          <label>Descrição (opcional)<input type="text" maxLength={300} value={novaDescricao} onChange={(e) => setNovaDescricao(e.target.value)} /></label>
          <label>Pontos<input type="text" inputMode="decimal" value={novaPontos} placeholder="Ex.: 2" onChange={(e) => { setNovaPontos(e.target.value); setErroNova(""); }} /></label>
          {erroNova && <small className="metas-painel-erro" role="alert">{erroNova}</small>}
          <button type="button" className="pontuacao-incluir" onClick={incluirAcao}><Plus size={14} aria-hidden="true" /> Incluir ação</button>
        </fieldset>

        {tentouSalvar && temErro && <p className="metas-painel-erro" role="alert">Corrija os campos destacados antes de salvar.</p>}
        {erroGeral && <p className="metas-painel-erro" role="alert">{erroGeral}</p>}

        <div className="metas-painel-acoes">
          <button type="button" onClick={onCancelar} disabled={salvando}>Cancelar</button>
          <button type="submit" disabled={salvando}>{salvando ? "Salvando..." : "Salvar pontuações"}</button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
