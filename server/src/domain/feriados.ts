/**
 * Feriados: os nacionais são calculados pelo próprio Radar (fixos e móveis, pela data da
 * Páscoa), sem consultar serviço externo. Usados pelo planejamento da Esteira
 * (app/src/utils/feriados.ts) e pelo calendário das mensagens automáticas do chat, onde a
 * equipe ainda ajusta os nacionais e inclui os próprios (ver server/WHATSAPP_CHAT.md).
 * Datas no formato `AAAA-MM-DD`, sem horário (dia de Brasília).
 */

export interface FeriadoNacional {
  /** Identifica o feriado em qualquer ano (ex.: `natal`, `carnaval-terca`). */
  codigo: string;
  nome: string;
  data: string;
}

const iso = (ano: number, mes: number, dia: number) =>
  new Date(Date.UTC(ano, mes - 1, dia)).toISOString().slice(0, 10);

/** Domingo de Páscoa do ano (algoritmo de Gauss/Meeus): `[mês, dia]`. */
function pascoa(ano: number): [number, number] {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return [Math.floor((h + l - 7 * m + 114) / 31), ((h + l - 7 * m + 114) % 31) + 1];
}

const cacheNacionais = new Map<number, FeriadoNacional[]>();

/** Feriados nacionais do ano, em ordem de data. Carnaval entra (é ponto facultativo, mas não há expediente). */
export function feriadosNacionais(ano: number): FeriadoNacional[] {
  const guardado = cacheNacionais.get(ano);
  if (guardado) return guardado;
  const [mesPascoa, diaPascoa] = pascoa(ano);
  const movel = (dias: number) => iso(ano, mesPascoa, diaPascoa + dias);
  const lista: FeriadoNacional[] = [
    { codigo: 'confraternizacao', nome: 'Confraternização Universal', data: iso(ano, 1, 1) },
    { codigo: 'carnaval-segunda', nome: 'Carnaval (segunda)', data: movel(-48) },
    { codigo: 'carnaval-terca', nome: 'Carnaval (terça)', data: movel(-47) },
    { codigo: 'sexta-santa', nome: 'Sexta-feira Santa', data: movel(-2) },
    { codigo: 'tiradentes', nome: 'Tiradentes', data: iso(ano, 4, 21) },
    { codigo: 'trabalho', nome: 'Dia do Trabalho', data: iso(ano, 5, 1) },
    { codigo: 'corpus-christi', nome: 'Corpus Christi', data: movel(60) },
    { codigo: 'independencia', nome: 'Independência do Brasil', data: iso(ano, 9, 7) },
    { codigo: 'aparecida', nome: 'Nossa Senhora Aparecida', data: iso(ano, 10, 12) },
    { codigo: 'finados', nome: 'Finados', data: iso(ano, 11, 2) },
    { codigo: 'republica', nome: 'Proclamação da República', data: iso(ano, 11, 15) },
    // Feriado nacional desde 2024 (Lei 14.759/2023).
    ...(ano >= 2024 ? [{ codigo: 'consciencia-negra', nome: 'Dia da Consciência Negra', data: iso(ano, 11, 20) }] : []),
    { codigo: 'natal', nome: 'Natal', data: iso(ano, 12, 25) },
  ].sort((x, y) => x.data.localeCompare(y.data));
  cacheNacionais.set(ano, lista);
  return lista;
}

// ---------------------------------------------------------------- calendário da equipe

/** Feriado incluído pela equipe (estadual, municipal, ponto facultativo, recesso...). */
export interface FeriadoProprio {
  id: string;
  nome: string;
  data: string;
  /** Repete o mesmo dia e mês em todos os anos (o ano de `data` só marca o primeiro). */
  todoAno: boolean;
}

/**
 * Mudança num feriado nacional. `ano` nulo vale para todos os anos (só para ocultar: as datas
 * móveis mudam de ano para ano). Sem `oculto`, troca nome e/ou data naquele ano.
 */
export interface AjusteFeriadoNacional {
  codigo: string;
  ano: number | null;
  oculto: boolean;
  nome?: string;
  data?: string;
}

export interface CalendarioFeriados {
  proprios: FeriadoProprio[];
  ajustes: AjusteFeriadoNacional[];
}

export interface FeriadoDoAno {
  /** `nacional:<codigo>` ou o id do feriado próprio. */
  id: string;
  origem: 'nacional' | 'proprio';
  codigo?: string;
  nome: string;
  data: string;
  todoAno: boolean;
  /** Nacional com nome ou data trocados neste ano. */
  alterado: boolean;
}

/** Nacional excluído do calendário, para poder restaurar. */
export interface FeriadoOculto {
  codigo: string;
  nome: string;
  data: string;
  todosAnos: boolean;
}

export const ANO_MINIMO_FERIADOS = 2000;
export const ANO_MAXIMO_FERIADOS = 2100;
export const TAMANHO_MAXIMO_NOME_FERIADO = 60;
export const MAXIMO_FERIADOS_PROPRIOS = 300;

export const anoValido = (ano: number) => Number.isInteger(ano) && ano >= ANO_MINIMO_FERIADOS && ano <= ANO_MAXIMO_FERIADOS;

const EXPRESSAO_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

function dataValida(data: string): boolean {
  const partes = EXPRESSAO_DATA.exec(data);
  if (!partes) return false;
  const [ano, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  return iso(ano, mes, dia) === data && anoValido(ano);
}

/** Data do feriado próprio no ano pedido, ou `null` se não cai nele (29/02 em ano comum, ou outro ano). */
function dataDoProprioNoAno(feriado: FeriadoProprio, ano: number): string | null {
  if (!feriado.todoAno) return feriado.data.startsWith(`${ano}-`) ? feriado.data : null;
  if (Number(feriado.data.slice(0, 4)) > ano) return null;
  const data = `${ano}${feriado.data.slice(4)}`;
  return dataValida(data) ? data : null;
}

/** Feriados do ano (nacionais com os ajustes, mais os próprios) e os nacionais ocultos. */
export function calendarioDoAno(calendario: CalendarioFeriados, ano: number): { feriados: FeriadoDoAno[]; ocultos: FeriadoOculto[] } {
  const feriados: FeriadoDoAno[] = [];
  const ocultos: FeriadoOculto[] = [];
  for (const nacional of feriadosNacionais(ano)) {
    const doCodigo = calendario.ajustes.filter((a) => a.codigo === nacional.codigo);
    const todos = doCodigo.find((a) => a.ano === null && a.oculto);
    const doAno = doCodigo.find((a) => a.ano === ano);
    if (todos || doAno?.oculto) {
      ocultos.push({ codigo: nacional.codigo, nome: nacional.nome, data: nacional.data, todosAnos: !!todos });
      continue;
    }
    const nome = doAno?.nome || nacional.nome;
    const data = doAno?.data && doAno.data.startsWith(`${ano}-`) ? doAno.data : nacional.data;
    feriados.push({
      id: `nacional:${nacional.codigo}`, origem: 'nacional', codigo: nacional.codigo, nome, data, todoAno: false,
      alterado: nome !== nacional.nome || data !== nacional.data,
    });
  }
  for (const proprio of calendario.proprios) {
    const data = dataDoProprioNoAno(proprio, ano);
    if (data) feriados.push({ id: proprio.id, origem: 'proprio', nome: proprio.nome, data, todoAno: proprio.todoAno, alterado: false });
  }
  feriados.sort((a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, 'pt-BR'));
  return { feriados, ocultos };
}

/** A data (`AAAA-MM-DD`) é feriado no calendário da equipe? */
export function ehFeriado(calendario: CalendarioFeriados, data: string): boolean {
  if (!dataValida(data)) return false;
  return calendarioDoAno(calendario, Number(data.slice(0, 4))).feriados.some((f) => f.data === data);
}

// ---------------------------------------------------------------- validação

export type ErrosFeriado = Partial<Record<'nome' | 'data', string>>;

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function lerNome(valor: unknown, erros: ErrosFeriado): string {
  const nome = typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim() : '';
  if (!nome) erros.nome = 'Informe o nome do feriado.';
  else if (nome.length > TAMANHO_MAXIMO_NOME_FERIADO) erros.nome = `Use até ${TAMANHO_MAXIMO_NOME_FERIADO} caracteres no nome.`;
  return nome;
}

/** Feriado próprio que a tela enviou. */
export function lerFeriadoProprio(entrada: unknown): { dados: Omit<FeriadoProprio, 'id'> | null; erros: ErrosFeriado } {
  const v = ehObjeto(entrada) ? entrada : {};
  const erros: ErrosFeriado = {};
  const nome = lerNome(v.nome, erros);
  const data = typeof v.data === 'string' ? v.data : '';
  if (!dataValida(data)) erros.data = 'Informe uma data válida.';
  if (Object.keys(erros).length) return { dados: null, erros };
  return { dados: { nome, data, todoAno: v.todoAno === true }, erros };
}

/** Novo nome e data de um feriado nacional num ano: a data precisa ficar no mesmo ano. */
export function lerAjusteNacional(entrada: unknown, ano: number): { dados: { nome: string; data: string } | null; erros: ErrosFeriado } {
  const v = ehObjeto(entrada) ? entrada : {};
  const erros: ErrosFeriado = {};
  const nome = lerNome(v.nome, erros);
  const data = typeof v.data === 'string' ? v.data : '';
  if (!dataValida(data)) erros.data = 'Informe uma data válida.';
  else if (!data.startsWith(`${ano}-`)) erros.data = `A data precisa ser de ${ano}. Para outro ano, troque o ano do calendário.`;
  if (Object.keys(erros).length) return { dados: null, erros };
  return { dados: { nome, data }, erros };
}
