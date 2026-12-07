import { useId, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { criarTema } from "../../services/temasOcorrencia";

interface Props {
  categoria: "duvida" | "solicitacao";
  rotulo: string;
  obrigatorio?: boolean;
  opcoes: string[];
  selecionados: string[];
  onAlternar: (assunto: string, marcado: boolean) => void;
  busca: string;
  onBusca: (valor: string) => void;
  /** Só o Master cadastra assuntos (a API também só deixa ele gravar em temasOcorrencia). */
  podeCriar: boolean;
  /** Chamado com o nome do assunto recém-criado: recarregar as opções e já marcá-lo. */
  onCriado: (nome: string) => Promise<void> | void;
}

const normalizar = (texto: string) =>
  texto.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/**
 * Assunto de uma Dúvida ou Solicitação: busca na lista e, para o Master, atalho para
 * cadastrar um assunto novo sem sair do Histórico (o mesmo cadastro de /tipos-ocorrencia).
 */
export function AssuntoOcorrenciaCampo({
  categoria,
  rotulo,
  obrigatorio,
  opcoes,
  selecionados,
  onAlternar,
  busca,
  onBusca,
  podeCriar,
  onCriado,
}: Props) {
  const idBase = useId();
  const [criando, setCriando] = useState(false);
  const [novoNome, setNovoNome] = useState("");
  const [erroNovo, setErroNovo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const novoNomeRef = useRef<HTMLInputElement>(null);
  const botaoNovoRef = useRef<HTMLButtonElement>(null);

  const termo = normalizar(busca);
  const filtradas = termo
    ? opcoes.filter((opcao) => normalizar(opcao).includes(termo))
    : opcoes;
  // Assunto marcado que não está mais no cadastro (renomeado ou excluído) continua visível para poder desmarcar.
  const foraDoCadastro = selecionados.filter(
    (s) => !opcoes.includes(s) && (!termo || normalizar(s).includes(termo)),
  );
  const lista = [...foraDoCadastro, ...filtradas];
  const existeIgual =
    !!termo && opcoes.some((opcao) => normalizar(opcao) === termo);

  const abrirCriacao = () => {
    setNovoNome(busca.trim());
    setErroNovo("");
    setCriando(true);
    requestAnimationFrame(() => novoNomeRef.current?.focus());
  };

  const fecharCriacao = () => {
    setCriando(false);
    setErroNovo("");
    requestAnimationFrame(() => botaoNovoRef.current?.focus());
  };

  const salvar = async () => {
    if (salvando) return;
    const nome = novoNome.replace(/\s+/g, " ").trim();
    if (!nome) {
      setErroNovo("Informe o nome do assunto.");
      novoNomeRef.current?.focus();
      return;
    }
    if (nome.length > 80) {
      setErroNovo("Use até 80 caracteres no nome.");
      novoNomeRef.current?.focus();
      return;
    }
    setSalvando(true);
    setErroNovo("");
    try {
      await criarTema(nome, categoria);
      await onCriado(nome);
      onBusca("");
      toast.success(`Assunto "${nome}" criado e marcado nesta ocorrência.`);
      fecharCriacao();
    } catch (erro) {
      setErroNovo(
        erro instanceof Error && erro.message
          ? erro.message
          : "Não foi possível criar o assunto. Tente novamente.",
      );
      novoNomeRef.current?.focus();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div
      className="hist-campo assunto-campo"
      role="group"
      aria-labelledby={`${idBase}-rotulo`}
    >
      <label id={`${idBase}-rotulo`} htmlFor={`${idBase}-busca`}>
        {rotulo}
        {obrigatorio ? " *" : ""}
      </label>
      <div className="assunto-campo-barra">
        <input
          id={`${idBase}-busca`}
          type="search"
          className="temas-busca"
          placeholder="Buscar assunto..."
          value={busca}
          onChange={(e) => onBusca(e.target.value)}
        />
        {podeCriar && !criando && (
          <button
            type="button"
            ref={botaoNovoRef}
            className="assunto-campo-novo"
            onClick={abrirCriacao}
            title="Cadastrar um novo assunto (só Master)"
          >
            <Plus size={14} aria-hidden="true" />
          </button>
        )}
      </div>

      {criando && (
        <div
          className="assunto-campo-criacao"
          role="group"
          aria-label="Novo assunto"
        >
          <label htmlFor={`${idBase}-novo`}>Nome do novo assunto</label>
          <div className="assunto-campo-criacao-linha">
            <input
              id={`${idBase}-novo`}
              ref={novoNomeRef}
              type="text"
              maxLength={80}
              value={novoNome}
              disabled={salvando}
              aria-invalid={!!erroNovo}
              aria-describedby={erroNovo ? `${idBase}-erro` : undefined}
              onChange={(e) => setNovoNome(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void salvar();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  fecharCriacao();
                }
              }}
            />
            <button
              type="button"
              className="assunto-campo-salvar"
              onClick={() => void salvar()}
              disabled={salvando}
            >
              {salvando ? "Criando..." : "Criar"}
            </button>
            <button
              type="button"
              className="assunto-campo-cancelar"
              onClick={fecharCriacao}
              disabled={salvando}
            >
              Cancelar
            </button>
          </div>
          {erroNovo && (
            <small
              id={`${idBase}-erro`}
              className="assunto-campo-erro"
              role="alert"
            >
              {erroNovo}
            </small>
          )}
        </div>
      )}

      <div className="temas-lista">
        {lista.map((opcao) => (
          <label key={opcao} className="tema-opcao">
            <input
              type="checkbox"
              checked={selecionados.includes(opcao)}
              onChange={(e) => onAlternar(opcao, e.target.checked)}
            />
            {opcao}
          </label>
        ))}
        {lista.length === 0 && (
          <p className="assunto-campo-vazio" role="status">
            {termo
              ? `Nenhum assunto encontrado para "${busca.trim()}".`
              : "Nenhum assunto cadastrado."}
            {podeCriar && !criando && !existeIgual && (
              <>
                {" "}
                <button
                  type="button"
                  className="assunto-campo-link"
                  onClick={abrirCriacao}
                >
                  {termo ? `Criar "${busca.trim()}"` : "Criar assunto"}
                </button>
              </>
            )}
          </p>
        )}
      </div>
      {selecionados.length > 0 && (
        <small className="assunto-campo-contagem">
          {selecionados.length === 1
            ? "1 assunto marcado"
            : `${selecionados.length} assuntos marcados`}
        </small>
      )}
    </div>
  );
}
