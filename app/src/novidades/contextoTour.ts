import { createContext, useContext } from "react";
import type { Novidade } from "./catalogo";

export interface ContextoTour {
  iniciar: (novidade: Novidade) => void;
  ativo: boolean;
}

export const TourContext = createContext<ContextoTour | null>(null);

/** Inicia o tour guiado de uma novidade e informa se há um em andamento. */
export function useTourNovidades(): ContextoTour {
  const contexto = useContext(TourContext);
  if (!contexto) throw new Error("useTourNovidades precisa estar dentro de TourNovidadesProvider.");
  return contexto;
}
