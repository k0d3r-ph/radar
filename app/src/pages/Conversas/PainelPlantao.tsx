import { Bell, BellOff, Volume2, X } from "lucide-react";
import type { PermissaoNotificacao, PessoaPlantao } from "./usePlantao";

interface Props {
  id: string;
  uid: string | null;
  plantonistas: string[] | null;
  pessoas: PessoaPlantao[];
  erro: string | null;
  salvando: ReadonlySet<string>;
  permissao: PermissaoNotificacao;
  som: boolean;
  onAlternarSom: (ativado: boolean) => void;
  onTestarSom: () => void;
  onAlternar: (uid: string, ativo: boolean) => void;
  onPedirPermissao: () => void;
  onRecarregar: () => void;
  onFechar: () => void;
}

/**
 * Quem recebe o pop-up de mensagem nova do WhatsApp. Cada caixa grava na hora; dá para
 * marcar várias pessoas (ou todas) nos dias em que a equipe inteira atende.
 */
export function PainelPlantao({
  id, uid, plantonistas, pessoas, erro, salvando, permissao, som, onAlternarSom, onTestarSom,
  onAlternar, onPedirPermissao, onRecarregar, onFechar,
}: Props) {
  const ativos = new Set(plantonistas ?? []);
  const euDePlantao = !!uid && ativos.has(uid);

  return (
    <section id={id} className="conversas-plantao" aria-labelledby={`${id}-titulo`}>
      <div className="conversas-plantao-cabecalho">
        <h2 id={`${id}-titulo`}>Plantão do WhatsApp</h2>
        <button type="button" className="conversas-botao-icone" onClick={onFechar} aria-label="Fechar plantão" title="Fechar">
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      <p className="conversas-plantao-ajuda">
        Quem estiver marcado recebe um aviso a cada mensagem nova de contato, em qualquer tela do Radar.
      </p>

      {erro && plantonistas === null ? (
        <div className="conversas-plantao-erro" role="alert">
          <span>{erro}</span>
          <button type="button" className="conversas-botao-secundario" onClick={onRecarregar}>Tentar de novo</button>
        </div>
      ) : plantonistas === null ? (
        <p className="conversas-plantao-ajuda" role="status">Carregando plantão…</p>
      ) : pessoas.length === 0 ? (
        <p className="conversas-plantao-ajuda">Nenhum master ou treinador cadastrado.</p>
      ) : (
        <fieldset className="conversas-plantao-lista">
          <legend className="sr-only">Pessoas de plantão</legend>
          {pessoas.map((pessoa) => {
            const marcado = ativos.has(pessoa.uid);
            const gravando = salvando.has(pessoa.uid);
            return (
              <label key={pessoa.uid} className={`conversas-plantao-pessoa${marcado ? " ativa" : ""}`}>
                <input
                  type="checkbox"
                  checked={marcado}
                  disabled={gravando}
                  onChange={(e) => onAlternar(pessoa.uid, e.target.checked)}
                />
                <span>{pessoa.nome}{pessoa.uid === uid ? " (você)" : ""}</span>
                {gravando && <span className="conversas-plantao-salvando">Salvando…</span>}
              </label>
            );
          })}
        </fieldset>
      )}

      {euDePlantao && (
        <div className="conversas-plantao-navegador">
          <div className="conversas-plantao-som">
            <label className="conversas-plantao-pessoa">
              <input type="checkbox" checked={som} onChange={(e) => onAlternarSom(e.target.checked)} />
              <span><Volume2 size={14} aria-hidden="true" /> Tocar som no aviso (neste navegador)</span>
            </label>
            <button type="button" className="conversas-botao-secundario" onClick={onTestarSom}>Testar som</button>
          </div>
          {permissao === "granted" ? (
            <span><Bell size={14} aria-hidden="true" /> Você está de plantão. Com o Radar em outra aba, o aviso aparece também no sistema.</span>
          ) : permissao === "denied" ? (
            <span><BellOff size={14} aria-hidden="true" /> Você está de plantão. As notificações do navegador estão bloqueadas: libere no cadeado da barra de endereço para ser avisado com o Radar em segundo plano.</span>
          ) : permissao === "default" ? (
            <>
              <span>Você está de plantão. Ative as notificações para ser avisado também com o Radar em outra aba.</span>
              <button type="button" className="conversas-botao-secundario" onClick={onPedirPermissao}>
                <Bell size={14} aria-hidden="true" /> Ativar notificações
              </button>
            </>
          ) : (
            <span>Você está de plantão. Este navegador não tem notificações do sistema; o aviso aparece dentro do Radar.</span>
          )}
        </div>
      )}
    </section>
  );
}
