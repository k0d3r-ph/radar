import type { Empresa } from "../types";
import { obterTipoEfetivo } from "./score.ts";

/**
 * Campos do cadastro do cliente que, vazios, deixam o cadastro incompleto (ícone "!" ao lado
 * do nome nas listas da Home, exceto Ongoing). A ordem é a da lista mostrada ao usuário.
 *
 * Não confundir com a pendência do farol (`Empresa.pendencia`, ver utils/pendencias.ts): esta
 * aqui só aponta dados que faltam no cadastro.
 */
export type CampoCadastro =
  | "responsavel"
  | "csResponsavel"
  | "comercialResponsavel"
  | "idCentral"
  | "produto"
  | "tipo"
  | "valorContrato"
  | "contato"
  | "persona"
  | "dataEntrada";

export const ROTULO_CAMPO_CADASTRO: Record<CampoCadastro, string> = {
  responsavel: "Treinador responsável",
  csResponsavel: "CS responsável",
  comercialResponsavel: "Comercial responsável",
  idCentral: "ID Central (SSX)",
  produto: "Produto",
  tipo: "Tipo (Fast ou Safety)",
  valorContrato: "Valor do contrato",
  contato: "Contato com nome e telefone",
  persona: "Persona",
  dataEntrada: "Data de entrada",
};

/** Campos na ordem da lista (para o filtro da Home). */
export const CAMPOS_CADASTRO = Object.keys(ROTULO_CAMPO_CADASTRO) as CampoCadastro[];

/** Filtro "Cadastro" da Home: vazio (todos), qualquer informação faltando ou um campo específico. */
export type FiltroCadastro = "" | "incompleto" | CampoCadastro;

/** Lê o filtro salvo na sessão; valor desconhecido (ex.: campo removido) vira "todos". */
export function lerFiltroCadastro(valor: string | null): FiltroCadastro {
  if (valor === "incompleto") return valor;
  return CAMPOS_CADASTRO.includes(valor as CampoCadastro) ? (valor as CampoCadastro) : "";
}

type EmpresaCadastro = Pick<
  Empresa,
  | "responsavel" | "csResponsavel" | "comercialResponsavel" | "idCentral" | "produto" | "tipo"
  | "score" | "scoreAjustesTemporarios" | "valorContrato" | "contatos" | "contato" | "telefone"
  | "persona" | "dataEntrada"
>;

const vazio = (valor: unknown) => typeof valor !== "string" || !valor.trim();

/** Algum contato com nome e pelo menos um telefone (inclui o formato antigo `contato`/`telefone`). */
function temContatoCompleto(empresa: EmpresaCadastro): boolean {
  const contatos = empresa.contatos?.length
    ? empresa.contatos
    : empresa.contato
      ? [{ nome: empresa.contato, telefone: empresa.telefone || "", telefones: undefined }]
      : [];
  return contatos.some(
    (c) => !vazio(c?.nome) && [c?.telefone, ...(c?.telefones ?? [])].some((t) => !vazio(t)),
  );
}

/** Campos que faltam no cadastro, na ordem de {@link ROTULO_CAMPO_CADASTRO}. Vazio = cadastro completo. */
export function pendenciasCadastro(empresa: EmpresaCadastro, agora = Date.now()): CampoCadastro[] {
  const faltando: CampoCadastro[] = [];
  if (vazio(empresa.responsavel)) faltando.push("responsavel");
  if (vazio(empresa.csResponsavel)) faltando.push("csResponsavel");
  if (vazio(empresa.comercialResponsavel)) faltando.push("comercialResponsavel");
  if (vazio(empresa.idCentral)) faltando.push("idCentral");
  if (vazio(empresa.produto)) faltando.push("produto");
  // O tipo vem do score quando há um; sem score, vale o informado no cadastro.
  if (!obterTipoEfetivo(empresa, agora)) faltando.push("tipo");
  if (typeof empresa.valorContrato !== "number" || !Number.isFinite(empresa.valorContrato)) faltando.push("valorContrato");
  if (!temContatoCompleto(empresa)) faltando.push("contato");
  if (vazio(empresa.persona)) faltando.push("persona");
  if (vazio(empresa.dataEntrada)) faltando.push("dataEntrada");
  return faltando;
}
