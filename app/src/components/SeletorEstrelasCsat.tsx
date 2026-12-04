import { useId } from "react";
import { Star } from "lucide-react";
import "./SeletorEstrelasCsat.css";

interface Props {
  /** Nota atual (1 a 5) ou null quando ainda não escolhida. */
  nota: number | null;
  onChange: (nota: number) => void;
  /** Nome acessível do grupo, ex.: "Nota CSAT do participante 1". */
  rotulo: string;
  disabled?: boolean;
}

/** Escolha de 1 a 5 estrelas como grupo de rádio: navegável por setas e com foco visível. */
export function SeletorEstrelasCsat({ nota, onChange, rotulo, disabled }: Props) {
  const nome = useId();
  return (
    <fieldset className="seletor-estrelas-csat" disabled={disabled}>
      <legend className="seletor-estrelas-csat-legenda">{rotulo}</legend>
      {[1, 2, 3, 4, 5].map((valor) => (
        <label key={valor} className="seletor-estrelas-csat-opcao" title={`${valor} de 5`}>
          <input
            type="radio"
            name={nome}
            value={valor}
            checked={nota === valor}
            onChange={() => onChange(valor)}
            aria-label={`${valor} ${valor === 1 ? "estrela" : "estrelas"}`}
          />
          <Star
            size={20}
            aria-hidden="true"
            className={nota !== null && nota >= valor ? "preenchida" : undefined}
          />
        </label>
      ))}
      <span className="seletor-estrelas-csat-valor" aria-hidden="true">
        {nota ? `${nota}/5` : "—"}
      </span>
    </fieldset>
  );
}
