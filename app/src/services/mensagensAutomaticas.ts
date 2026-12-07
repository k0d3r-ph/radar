import { requisitar } from "./conversasWhatsApp.ts";
import type { DadosMensagemAutomatica, MensagemAutomatica } from "../../../server/src/domain/mensagensAutomaticas.ts";
import type { FeriadoDoAno, FeriadoOculto } from "../../../server/src/domain/feriados.ts";

/**
 * Mensagens automáticas do chat (fora do expediente, feriados...): rotas do processo do bot,
 * para master e treinador (ver server/WHATSAPP_CHAT.md). Regras e validação compartilhadas em
 * server/src/domain/mensagensAutomaticas.ts.
 */

export interface ListaMensagensAutomaticas {
  mensagens: MensagemAutomatica[];
  /** O servidor está com os envios automáticos bloqueados: salva, mas não envia. */
  envioBloqueado: boolean;
  /** Hoje é feriado no calendário (só calculado se alguma mensagem ativa usa os feriados). */
  hojeFeriado: boolean;
}

const BASE = "/api/whatsapp/mensagens-automaticas";
const json = (metodo: string, corpo: unknown): RequestInit => ({ method: metodo, body: JSON.stringify(corpo) });

export async function listarMensagensAutomaticas(): Promise<ListaMensagensAutomaticas> {
  const { mensagens, envioBloqueado, hojeFeriado } = await requisitar<ListaMensagensAutomaticas>(
    BASE, {}, "Não foi possível carregar as mensagens automáticas.",
  );
  return { mensagens, envioBloqueado, hojeFeriado: hojeFeriado === true };
}

export async function criarMensagemAutomatica(dados: DadosMensagemAutomatica): Promise<MensagemAutomatica> {
  return (await requisitar<{ mensagem: MensagemAutomatica }>(
    BASE, json("POST", dados), "Não foi possível salvar a mensagem automática.",
  )).mensagem;
}

export async function atualizarMensagemAutomatica(id: string, dados: DadosMensagemAutomatica): Promise<MensagemAutomatica> {
  return (await requisitar<{ mensagem: MensagemAutomatica }>(
    `${BASE}/${encodeURIComponent(id)}`, json("PUT", dados), "Não foi possível salvar a mensagem automática.",
  )).mensagem;
}

export async function excluirMensagemAutomatica(id: string): Promise<void> {
  await requisitar(`${BASE}/${encodeURIComponent(id)}`, { method: "DELETE" }, "Não foi possível excluir a mensagem automática.");
}

// ---------------------------------------------------------------- calendário de feriados

export interface FeriadosDoAno {
  ano: number;
  feriados: FeriadoDoAno[];
  ocultos: FeriadoOculto[];
}

export interface DadosFeriadoProprio {
  nome: string;
  data: string;
  todoAno: boolean;
}

const FERIADOS = "/api/whatsapp/feriados";
const anoDe = ({ ano, feriados, ocultos }: FeriadosDoAno): FeriadosDoAno => ({ ano, feriados, ocultos });
const nacional = (codigo: string, ano: number) => `${FERIADOS}/nacionais/${encodeURIComponent(codigo)}/${ano}`;

export async function listarFeriados(ano: number): Promise<FeriadosDoAno> {
  return anoDe(await requisitar<FeriadosDoAno>(`${FERIADOS}?ano=${ano}`, {}, "Não foi possível carregar os feriados."));
}

export async function criarFeriado(dados: DadosFeriadoProprio): Promise<FeriadosDoAno> {
  return anoDe(await requisitar<FeriadosDoAno>(FERIADOS, json("POST", dados), "Não foi possível salvar o feriado."));
}

export async function atualizarFeriado(id: string, dados: DadosFeriadoProprio): Promise<FeriadosDoAno> {
  return anoDe(await requisitar<FeriadosDoAno>(
    `${FERIADOS}/${encodeURIComponent(id)}`, json("PUT", dados), "Não foi possível salvar o feriado.",
  ));
}

export async function excluirFeriado(id: string, ano: number): Promise<FeriadosDoAno> {
  return anoDe(await requisitar<FeriadosDoAno>(
    `${FERIADOS}/${encodeURIComponent(id)}?ano=${ano}`, { method: "DELETE" }, "Não foi possível excluir o feriado.",
  ));
}

export async function editarFeriadoNacional(codigo: string, ano: number, dados: { nome: string; data: string }): Promise<FeriadosDoAno> {
  return anoDe(await requisitar<FeriadosDoAno>(nacional(codigo, ano), json("PUT", dados), "Não foi possível salvar o feriado."));
}

export async function excluirFeriadoNacional(codigo: string, ano: number, todosAnos: boolean): Promise<FeriadosDoAno> {
  return anoDe(await requisitar<FeriadosDoAno>(
    `${nacional(codigo, ano)}${todosAnos ? "?todosAnos=1" : ""}`, { method: "DELETE" }, "Não foi possível excluir o feriado.",
  ));
}

export async function restaurarFeriadoNacional(codigo: string, ano: number): Promise<FeriadosDoAno> {
  return anoDe(await requisitar<FeriadosDoAno>(`${nacional(codigo, ano)}/restaurar`, { method: "POST" }, "Não foi possível restaurar o feriado."));
}
