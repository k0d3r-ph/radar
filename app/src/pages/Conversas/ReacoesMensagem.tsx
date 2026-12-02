import type { ReacaoMensagemChat } from "../../services/conversasWhatsApp";

interface Props {
  reacoes: ReacaoMensagemChat[];
  /** Nome do contato da conversa, para a reação dele. */
  nomeContato: string;
  /** Tirar a reação do número precisa do WhatsApp conectado. */
  conectado: boolean;
  onTirar: () => void;
}

/**
 * Reações abaixo da bolha, sempre com quem reagiu escrito ao lado do emoji. A do número é
 * um botão: qualquer pessoa da equipe pode tirá-la (ou trocar pelo menu da mensagem).
 */
export function ReacoesMensagem({ reacoes, nomeContato, conectado, onTirar }: Props) {
  return (
    <ul className="conversas-reacoes" aria-label="Reações">
      {reacoes.map((reacao) => {
        if (!reacao.deMim) {
          return (
            <li key="contato" className="conversas-reacao" title={`${nomeContato} reagiu com ${reacao.emoji}`}>
              <span aria-hidden="true">{reacao.emoji}</span> {nomeContato}
              <span className="sr-only"> reagiu com {reacao.emoji}</span>
            </li>
          );
        }
        const quem = reacao.porNome ?? "Equipe";
        const descricao = reacao.porNome ? `${reacao.porNome} reagiu pelo Radar` : "Reação feita pelo celular do número";
        return (
          <li key="numero">
            <button
              type="button"
              className="conversas-reacao conversas-reacao-numero"
              onClick={onTirar}
              disabled={!conectado}
              title={conectado ? `${descricao}. Clique para tirar a reação.` : descricao}
              aria-label={`Reação ${reacao.emoji} do número (${quem}). ${conectado ? "Tirar a reação" : "Reconecte o WhatsApp para tirar"}`}
            >
              <span aria-hidden="true">{reacao.emoji}</span> {quem}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
