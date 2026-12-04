import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Headset, MessageCircle } from "lucide-react";
import type { Empresa } from "../../types";
import { contatoDoAvisoSuporte, type AvisoSuporte } from "../../utils/avisosSuporte";
import { formatarTelefoneExibicao } from "../../utils/telefone";
import { diaBrasilia, horaBrasilia } from "./formatacaoChat";

export interface AcoesAvisoSuporte {
  nomesUsuarios: Map<string, string>;
  /** Ocorrência com gravação em andamento (desabilita os botões dela). */
  salvandoId: string | null;
  onContatado: (ocorrenciaId: string) => void;
  onContatoRealizado: (ocorrenciaId: string, realizado: boolean) => void;
}

interface ItemProps extends AcoesAvisoSuporte {
  aviso: AvisoSuporte<Empresa>;
  /** Abre a conversa do cliente; ausente no cabeçalho, onde ela já está aberta. */
  onAbrirConversa?: () => void;
  /** Explica por que não dá para abrir (sem telefone, WhatsApp desconectado). */
  motivoSemConversa?: string | null;
  abrindo?: boolean;
  compacto?: boolean;
}

function finalizacaoChat(finishedAt: string | undefined): string {
  const data = finishedAt ? new Date(finishedAt).getTime() : NaN;
  if (!Number.isFinite(data)) return "Data e hora de finalização do chat não informadas.";
  return `Chat do Suporte finalizado em ${diaBrasilia(data)} às ${horaBrasilia(data)}.`;
}

/** Um aviso, com as mesmas ações da Home. */
export function AvisoSuporteItem({
  aviso, nomesUsuarios, salvandoId, onContatado, onContatoRealizado, onAbrirConversa, motivoSemConversa, abrindo, compacto,
}: ItemProps) {
  const { ocorrencia, empresa } = aviso;
  const id = ocorrencia.id ?? "";
  const contato = contatoDoAvisoSuporte(ocorrencia, empresa);
  const contatoPor = ocorrencia.avisoTreinamentoContatoRealizadoPorId;
  const salvando = salvandoId === id;
  return (
    <div className={`conversas-aviso-suporte${compacto ? " compacto" : ""}`}>
      <div className="conversas-aviso-suporte-info">
        <p className="conversas-aviso-suporte-cliente">
          <strong>{empresa.nomeEmpresa}</strong>
          {contato && !compacto && (
            <span title={contato.origem === "desk" ? "Quem falou com o Suporte, segundo o SSX Desk" : "Contato do cadastro do cliente"}>
              {" · "}
              {contato.origem === "desk" ? "Falou com o Suporte: " : ""}
              {contato.nome}
              {contato.telefone && ` (${formatarTelefoneExibicao(contato.telefone) || contato.telefone})`}
            </span>
          )}
        </p>
        {contatoPor && (
          <p className="conversas-aviso-suporte-status">
            Contato realizado{nomesUsuarios.get(contatoPor) ? ` por ${nomesUsuarios.get(contatoPor)}` : ""}, aguardando retorno do cliente
          </p>
        )}
        <p className="conversas-aviso-suporte-descricao" title={ocorrencia.descricao}>{ocorrencia.descricao}</p>
        <p className="conversas-aviso-suporte-data">{finalizacaoChat(ocorrencia.ssxDesk?.finishedAt)}</p>
      </div>
      <div className="conversas-aviso-suporte-acoes">
        {onAbrirConversa && (
          <button
            type="button"
            className="conversas-botao-primario"
            onClick={onAbrirConversa}
            disabled={!!motivoSemConversa || abrindo}
            title={motivoSemConversa ?? "Abrir a conversa do WhatsApp com o cliente"}
          >
            <MessageCircle size={14} aria-hidden="true" /> {abrindo ? "Abrindo…" : "Abrir conversa"}
          </button>
        )}
        <button
          type="button"
          className={`conversas-botao-secundario${contatoPor ? " ativo" : ""}`}
          onClick={() => onContatoRealizado(id, !contatoPor)}
          disabled={!id || salvando}
          aria-pressed={!!contatoPor}
          title="Já falou com o cliente e aguarda a resposta dele (o aviso continua)"
        >
          {contatoPor ? "Desmarcar contato realizado" : "Contato realizado"}
        </button>
        <button
          type="button"
          className="conversas-botao-secundario"
          onClick={() => onContatado(id)}
          disabled={!id || salvando}
          title="O Treinamento já acompanhou o cliente: tira o aviso da lista"
        >
          Marcar como contatado
        </button>
        <Link
          className="conversas-aviso-suporte-link"
          to={`/historico?empresa=${encodeURIComponent(empresa.nomeEmpresa)}&ocorrencia=${encodeURIComponent(id)}`}
        >
          Ver ocorrência
        </Link>
      </div>
      {motivoSemConversa && onAbrirConversa && <p className="conversas-aviso-suporte-motivo">{motivoSemConversa}</p>}
    </div>
  );
}

interface PainelProps extends AcoesAvisoSuporte {
  avisos: AvisoSuporte<Empresa>[];
  /** Situação da conversa de cada aviso: o que fazer ao clicar em "Abrir conversa". */
  conversaDoAviso: (aviso: AvisoSuporte<Empresa>) => { abrir: () => void; motivo: string | null };
  abrindoId: string | null;
}

/**
 * Painel no topo da lista: clientes em treinamento que contataram o Suporte nas últimas
 * 24 h, para o treinador chamar pelo WhatsApp sem sair da tela.
 */
export function PainelAvisosSuporte({ avisos, conversaDoAviso, abrindoId, ...acoes }: PainelProps) {
  const [aberto, setAberto] = useState(true);
  if (avisos.length === 0) return null;
  return (
    <section className="conversas-avisos-suporte" aria-label="Clientes em treinamento que contataram o Suporte">
      <button
        type="button"
        className="conversas-avisos-suporte-titulo"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        <ChevronRight size={15} aria-hidden="true" className={aberto ? "aberta" : undefined} />
        <Headset size={15} aria-hidden="true" />
        Contataram o Suporte ({avisos.length})
      </button>
      {aberto && (
        <ul className="conversas-avisos-suporte-lista">
          {avisos.map((aviso) => {
            const { abrir, motivo } = conversaDoAviso(aviso);
            return (
              <li key={aviso.ocorrencia.id}>
                <AvisoSuporteItem
                  aviso={aviso}
                  {...acoes}
                  onAbrirConversa={abrir}
                  motivoSemConversa={motivo}
                  abrindo={abrindoId === aviso.ocorrencia.id}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
