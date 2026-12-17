import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { ContadorPerdasScore, Empresa, Ocorrencia } from "../types";
import {
  CRITERIOS_APRENDIZADO,
  MAX_NOTA_APRENDIZADO,
  PERGUNTAS_QUESTIONARIO_SCORE,
  PESO_APRENDIZADO_NO_SCORE,
  calcularPontuacaoScore,
  descreverMotivosReducaoAtiva,
  formatarPontos,
  obterTipoEfetivo,
  perguntasScoreSemResposta,
  resumirAprendizado,
  type CriterioAprendizado,
  type NotaAprendizado,
  type ScoreFormAnswers,
} from "../utils/score";
import "./CalculoScoreModal.css";

type AjusteTemporario = NonNullable<Empresa["scoreAjustesTemporarios"]>[number];

interface Props {
  nomeCliente?: string;
  respostasIniciais: ScoreFormAnswers;
  contadores?: ContadorPerdasScore;
  /** Reduções temporárias ativas do cliente, com a ocorrência que originou cada uma. */
  reducoes: { ajuste: AjusteTemporario; ocorrencia?: Ocorrencia }[];
  salvando?: boolean;
  onAbrirOcorrencia: (ocorrencia: Ocorrencia) => void;
  /** Omitido quando o perfil não pode remover reduções. */
  onRemoverReducao?: (ajuste: AjusteTemporario) => void;
  onNeutro: () => void;
  onConfirmar: (respostas: ScoreFormAnswers) => void;
  onFechar: () => void;
}

const NOTAS: readonly NotaAprendizado[] = [0, 1, 2];
const FOCAVEIS =
  'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])';

function leituraDoAprendizado(nota: number): { titulo: string; texto: string } {
  if (nota === 0) {
    return {
      titulo: "Sem Evidências Registradas",
      texto: "Nenhum critério pontuou. Marque o que foi observado durante o treinamento.",
    };
  }
  if (nota <= 3) {
    return {
      titulo: "Aproveitamento Inicial",
      texto:
        "Há poucas evidências de aprendizado. Vale reforçar os temas e acompanhar o cliente de perto.",
    };
  }
  if (nota <= 7) {
    return {
      titulo: "Aproveitamento Consistente em Desenvolvimento",
      texto:
        "Há evidências favoráveis nos critérios avaliados, indicando bom acompanhamento e oportunidades pontuais de consolidação prática ou observação.",
    };
  }
  return {
    titulo: "Aproveitamento Consolidado",
    texto:
      "As evidências são consistentes na maior parte dos critérios, indicando autonomia e domínio dos temas.",
  };
}

/**
 * Cálculo de score em duas etapas, usado em Home e Histórico: percepção do aprendizado
 * (opcional, 0 a 10) e as perguntas de Sim/Não (obrigatórias). As respostas ficam só
 * neste componente até a confirmação.
 */
export default function CalculoScoreModal({
  nomeCliente,
  respostasIniciais,
  contadores,
  reducoes,
  salvando = false,
  onAbrirOcorrencia,
  onRemoverReducao,
  onNeutro,
  onConfirmar,
  onFechar,
}: Props) {
  const [etapa, setEtapa] = useState<1 | 2>(1);
  const [respostas, setRespostas] = useState(respostasIniciais);
  const [mostrarErros, setMostrarErros] = useState(false);
  const cartaoRef = useRef<HTMLDivElement>(null);
  const corpoRef = useRef<HTMLDivElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const idBase = useId();

  useEffect(() => {
    const focoAnterior = document.activeElement;
    return () => {
      if (focoAnterior instanceof HTMLElement && focoAnterior.isConnected) {
        focoAnterior.focus({ preventScroll: true });
      }
    };
  }, []);

  // Ao abrir e ao trocar de etapa, o leitor de tela anuncia o título e a rolagem recomeça.
  useEffect(() => {
    tituloRef.current?.focus();
    corpoRef.current?.scrollTo({ top: 0 });
  }, [etapa]);

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    e.stopPropagation();
    if (e.key === "Escape") {
      if (!salvando) onFechar();
      return;
    }
    if (e.key !== "Tab" || !cartaoRef.current) return;
    const focaveis = Array.from(cartaoRef.current.querySelectorAll<HTMLElement>(FOCAVEIS));
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    const ativo = document.activeElement;
    if (
      e.shiftKey &&
      (ativo === primeiro || ativo === tituloRef.current || ativo === cartaoRef.current)
    ) {
      e.preventDefault();
      ultimo?.focus();
    } else if (!e.shiftKey && ativo === ultimo) {
      e.preventDefault();
      primeiro?.focus();
    }
  }

  /** Clicar de novo na nota marcada volta o critério para "não avaliado". */
  function marcarNota(chave: CriterioAprendizado, nota: NotaAprendizado) {
    setRespostas((prev) => {
      const aprendizado = { ...prev.aprendizado };
      if (aprendizado[chave] === nota) delete aprendizado[chave];
      else aprendizado[chave] = nota;
      return { ...prev, aprendizado };
    });
  }

  const semResposta = perguntasScoreSemResposta(respostas);

  function confirmar() {
    if (semResposta.length > 0) {
      setMostrarErros(true);
      cartaoRef.current
        ?.querySelector<HTMLElement>(`input[name="${idBase}-${semResposta[0]}"]`)
        ?.focus();
      return;
    }
    onConfirmar(respostas);
  }

  const aprendizado = resumirAprendizado(respostas.aprendizado);
  const percentual = Math.round((aprendizado.nota / MAX_NOTA_APRENDIZADO) * 100);
  const leitura = leituraDoAprendizado(aprendizado.nota);

  const resultado = calcularPontuacaoScore(respostas, contadores);
  const ajustes = reducoes.map((r) => r.ajuste);
  const reducaoAtiva = ajustes.reduce((soma, a) => soma + a.valor, 0);
  const total = resultado.score - reducaoAtiva;
  const tipoTotal = obterTipoEfetivo({
    score: resultado.score,
    tipo: resultado.tipo,
    scoreAjustesTemporarios: ajustes,
  });

  return createPortal(
    <div className="calculo-score-overlay" onKeyDown={aoTeclar}>
      <div
        ref={cartaoRef}
        className={`calculo-score-cartao calculo-score-cartao--etapa-${etapa}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${idBase}-titulo`}
        tabIndex={-1}
      >
        <header className="calculo-score-cabecalho">
          <div>
            <span className="calculo-score-etapa">Etapa {etapa} de 2</span>
            <h2 id={`${idBase}-titulo`} ref={tituloRef} tabIndex={-1}>
              {etapa === 1 ? "Percepção do Aprendizado" : "Calcular Score do Cliente"}
            </h2>
            {nomeCliente && <p className="calculo-score-cliente">{nomeCliente}</p>}
          </div>
          <button
            type="button"
            className="calculo-score-fechar"
            onClick={onFechar}
            disabled={salvando}
            aria-label="Fechar cálculo de score"
          >
            <X size={18} />
          </button>
        </header>

        <div className="calculo-score-corpo" ref={corpoRef}>
          {etapa === 1 ? (
            <>
              <div className="calculo-score-intro">
                <p>
                  Selecione de 0 a 2 pontos em cada critério, conforme as evidências observadas no
                  treinamento. O preenchimento é opcional: critério em branco conta como 0.
                </p>
                <button
                  type="button"
                  className="calculo-score-botao"
                  onClick={() => setRespostas((prev) => ({ ...prev, aprendizado: {} }))}
                  disabled={aprendizado.semAvaliacao === CRITERIOS_APRENDIZADO.length}
                >
                  Zerar / Reiniciar
                </button>
              </div>

              <div className="calculo-score-colunas">
                <div className="calculo-score-criterios">
                  {CRITERIOS_APRENDIZADO.map((criterio) => {
                    const nota = respostas.aprendizado[criterio.chave];
                    return (
                      <div
                        key={criterio.chave}
                        className="calculo-score-criterio"
                        role="group"
                        aria-labelledby={`${idBase}-${criterio.chave}`}
                        aria-describedby={`${idBase}-${criterio.chave}-texto`}
                      >
                        <div className="calculo-score-criterio-texto">
                          <div className="calculo-score-criterio-titulo">
                            <strong id={`${idBase}-${criterio.chave}`} title={criterio.definicao}>
                              {criterio.rotulo}
                            </strong>
                            <span className="calculo-score-criterio-pontos">
                              {nota === undefined
                                ? "Não avaliado"
                                : `${nota} ${nota === 2 ? "pts" : "pt"}`}
                            </span>
                          </div>
                          <p id={`${idBase}-${criterio.chave}-texto`} aria-live="polite">
                            {nota === undefined ? criterio.definicao : criterio.niveis[nota]}
                          </p>
                        </div>
                        <div className="calculo-score-notas">
                          {NOTAS.map((opcao) => (
                            <button
                              key={opcao}
                              type="button"
                              aria-pressed={nota === opcao}
                              aria-label={`${criterio.rotulo}: ${opcao} ${opcao === 2 ? "pontos" : "ponto"}`}
                              title={criterio.niveis[opcao]}
                              onClick={() => marcarNota(criterio.chave, opcao)}
                            >
                              {opcao}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <section
                  className="calculo-score-painel"
                  aria-label="Resultado da percepção do aprendizado"
                >
                  <div className="calculo-score-painel-topo">
                    <span>Pontuação total</span>
                    <span className="calculo-score-painel-percentual">{percentual}%</span>
                  </div>
                  <p className="calculo-score-painel-nota">
                    <strong>{aprendizado.nota}</strong> / {MAX_NOTA_APRENDIZADO} pontos
                  </p>
                  <div className="calculo-score-barra" aria-hidden="true">
                    <div style={{ width: `${percentual}%` }} />
                  </div>
                  <div className="calculo-score-leitura">
                    <strong>{leitura.titulo}</strong>
                    <p>{leitura.texto}</p>
                  </div>
                  <p className="calculo-score-equivalencia">
                    Vale <strong>{formatarPontos(aprendizado.pontosScore)}</strong> de{" "}
                    {PESO_APRENDIZADO_NO_SCORE} pontos no score do cliente.
                  </p>
                  <div className="calculo-score-detalhe">
                    <span>Detalhamento por critério</span>
                    <ul>
                      {CRITERIOS_APRENDIZADO.map(({ chave, rotulo }) => (
                        <li key={chave}>
                          {rotulo}: {respostas.aprendizado[chave] ?? "–"}/2
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              </div>

              <p className="calculo-score-legenda">
                <strong>0</strong> sem evidência / não observado · <strong>1</strong> evidência
                parcial · <strong>2</strong> evidência consistente
              </p>
            </>
          ) : (
            <>
              <div className="calculo-score-resumo-aprendizado">
                Percepção do aprendizado:{" "}
                <strong>
                  {aprendizado.nota}/{MAX_NOTA_APRENDIZADO}
                </strong>{" "}
                (+{formatarPontos(aprendizado.pontosScore)} no score)
              </div>

              {PERGUNTAS_QUESTIONARIO_SCORE.map((p) => {
                const perda =
                  p.chave === "entraComputador" || p.chave === "compartilhaTela"
                    ? contadores?.[p.chave]
                    : undefined;
                const comErro = mostrarErros && semResposta.includes(p.chave);
                const idErro = `${idBase}-${p.chave}-erro`;
                return (
                  <fieldset
                    key={p.chave}
                    className={`calculo-score-pergunta${comErro ? " calculo-score-pergunta--erro" : ""}`}
                    aria-describedby={comErro ? idErro : undefined}
                  >
                    <legend>
                      {p.pergunta} * <span>({p.regra})</span>
                    </legend>
                    {!!perda && (
                      <span className="calculo-score-perda">
                        Perda salva (em relação ao bônus do Sim): −{formatarPontos(perda)}
                      </span>
                    )}
                    <div className="calculo-score-opcoes">
                      {(["Sim", "Não"] as const).map((opcao) => (
                        <label key={opcao}>
                          <input
                            type="radio"
                            name={`${idBase}-${p.chave}`}
                            value={opcao}
                            checked={respostas[p.chave] === opcao}
                            onChange={() =>
                              setRespostas((prev) => ({ ...prev, [p.chave]: opcao }))
                            }
                          />
                          {opcao}
                        </label>
                      ))}
                    </div>
                    {comErro && (
                      <span id={idErro} className="calculo-score-erro" role="alert">
                        Responda Sim ou Não para confirmar o cálculo.
                      </span>
                    )}
                  </fieldset>
                );
              })}

              {reducoes.length > 0 && (
                <div className="calculo-score-reducoes">
                  <strong>Reduções ativas no score deste cliente:</strong>
                  <ul>
                    {reducoes.map(({ ajuste, ocorrencia }) => (
                      <li key={`${ajuste.criadoEm}-${ajuste.ocorrenciaId ?? ""}-${ajuste.motivo}`}>
                        −{formatarPontos(ajuste.valor)} ponto{ajuste.valor !== 1 ? "s" : ""}
                        {ocorrencia?.idSeqFormatted && (
                          <>
                            {" "}
                            (
                            <button
                              type="button"
                              className="calculo-score-link"
                              onClick={() => onAbrirOcorrencia(ocorrencia)}
                              title="Ver ocorrência"
                            >
                              {ocorrencia.idSeqFormatted}
                            </button>
                            )
                          </>
                        )}{" "}
                        — {ajuste.motivo}
                        {onRemoverReducao && (
                          <button
                            type="button"
                            className="calculo-score-remover"
                            onClick={() => onRemoverReducao(ajuste)}
                            title="Remover apenas esta redução (mantém a ocorrência)"
                            aria-label={`Remover redução: ${ajuste.motivo}`}
                          >
                            ×
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        <footer className="calculo-score-rodape">
          <div className="calculo-score-situacao" aria-live="polite">
            {etapa === 1 ? (
              aprendizado.semAvaliacao > 0 && (
                <span>
                  {aprendizado.semAvaliacao === 1
                    ? "1 critério sem avaliação conta como 0."
                    : `${aprendizado.semAvaliacao} critérios sem avaliação contam como 0.`}
                </span>
              )
            ) : (
              <span>
                Total Parcial: <strong>{formatarPontos(total)}</strong> ({tipoTotal})
                {reducaoAtiva > 0 && (
                  <em>
                    {" "}
                    ({formatarPontos(resultado.score)} − {formatarPontos(reducaoAtiva)} por{" "}
                    {descreverMotivosReducaoAtiva(ajustes)})
                  </em>
                )}
              </span>
            )}
          </div>
          <div className="calculo-score-acoes">
            <button
              type="button"
              className="calculo-score-botao"
              onClick={onNeutro}
              disabled={salvando}
              title="Deixar o cliente sem classificação de score"
            >
              Neutro
            </button>
            {etapa === 2 && (
              <button
                type="button"
                className="calculo-score-botao"
                onClick={() => setEtapa(1)}
                disabled={salvando}
              >
                Voltar
              </button>
            )}
            <button
              type="button"
              className="calculo-score-botao calculo-score-botao--principal"
              onClick={etapa === 1 ? () => setEtapa(2) : confirmar}
              disabled={salvando}
            >
              {salvando ? "Salvando..." : etapa === 1 ? "Continuar" : "Confirmar Cálculo"}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
