/**
 * Mensagens automáticas do chat do WhatsApp (ver server/WHATSAPP_CHAT.md): respostas que o
 * Radar envia sozinho quando um contato escreve em determinados momentos (fora do expediente,
 * feriados, fins de semana...). Regras puras, sem infraestrutura: também usadas pela tela.
 * Todos os horários são de Brasília (America/Sao_Paulo).
 */

/** 0 = domingo ... 6 = sábado (mesma convenção de `Date.getDay`). */
export type DiaSemana = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const NOMES_DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] as const;
export const SIGLAS_DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

/** Intervalo dentro de um dia, `HH:MM` (início incluído, fim excluído). */
export interface JanelaHorario {
  inicio: string;
  fim: string;
}

/** Período de datas `AAAA-MM-DD` (as duas incluídas). Um dia só tem início igual ao fim. */
export interface PeriodoDatas {
  inicio: string;
  fim: string;
}

export type QuandoEnviar =
  /**
   * Fora do horário de atendimento. `expediente[dia]` nulo: sem expediente (o dia todo conta
   * como fora). Com `feriadosSemAtendimento`, os feriados do calendário (domain/feriados.ts)
   * também contam o dia todo. Ausente em regras antigas: feriado segue o expediente do dia.
   */
  | { tipo: 'fora_expediente'; expediente: (JanelaHorario | null)[]; feriadosSemAtendimento?: boolean }
  /** Nos dias marcados; `horario` nulo vale o dia todo. */
  | { tipo: 'dias_semana'; dias: DiaSemana[]; horario: JanelaHorario | null }
  /** Feriados e datas avulsas. Com `repetirTodoAno`, vale o mesmo dia e mês em qualquer ano. */
  | { tipo: 'datas'; periodos: PeriodoDatas[]; repetirTodoAno: boolean; horario: JanelaHorario | null };

export type TipoQuandoEnviar = QuandoEnviar['tipo'];

export interface DadosMensagemAutomatica {
  nome: string;
  texto: string;
  ativa: boolean;
  /** O mesmo contato recebe esta mensagem no máximo uma vez a cada tantas horas. */
  intervaloHoras: number;
  quando: QuandoEnviar;
}

export interface MensagemAutomatica extends DadosMensagemAutomatica {
  id: string;
  criadaEm: number;
  atualizadaEm: number;
  atualizadaPorNome: string | null;
}

export const TAMANHO_MAXIMO_NOME_MENSAGEM_AUTOMATICA = 80;
export const TAMANHO_MAXIMO_TEXTO_MENSAGEM_AUTOMATICA = 1000;
export const INTERVALO_MINIMO_HORAS = 1;
export const INTERVALO_MAXIMO_HORAS = 168;
export const INTERVALO_PADRAO_HORAS = 12;
export const MAXIMO_PERIODOS_DATAS = 60;
/** Se alguém da equipe respondeu a conversa há menos que isso, a automática não sai. */
export const JANELA_RESPOSTA_EQUIPE_MS = 30 * 60 * 1000;

/** Com mais de uma valendo no momento, sai a de maior prioridade (a mais específica). */
export const PRIORIDADE_TIPO: Record<TipoQuandoEnviar, number> = { datas: 3, dias_semana: 2, fora_expediente: 1 };

export const ROTULOS_TIPO: Record<TipoQuandoEnviar, string> = {
  fora_expediente: 'Fora do expediente',
  dias_semana: 'Dias da semana',
  datas: 'Datas específicas (feriados)',
};

const EXPRESSAO_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const EXPRESSAO_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

export function minutosDoDia(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

export function dataValida(data: string): boolean {
  const partes = EXPRESSAO_DATA.exec(data);
  if (!partes) return false;
  const [ano, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** Momento em Brasília, nos termos usados pelas regras. */
export interface MomentoBrasilia {
  /** `AAAA-MM-DD` */
  data: string;
  diaSemana: DiaSemana;
  /** Minutos desde 00:00. */
  minutos: number;
}

const FORMATO_BRASILIA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
});
const DIAS_EN: Record<string, DiaSemana> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function momentoBrasilia(agora: number): MomentoBrasilia {
  const partes = Object.fromEntries(FORMATO_BRASILIA.formatToParts(agora).map((p) => [p.type, p.value]));
  return {
    data: `${partes.year}-${partes.month}-${partes.day}`,
    diaSemana: DIAS_EN[partes.weekday] ?? 0,
    minutos: Number(partes.hour) * 60 + Number(partes.minute),
  };
}

const dentro = (janela: JanelaHorario, minutos: number) =>
  minutos >= minutosDoDia(janela.inicio) && minutos < minutosDoDia(janela.fim);

function dataNoPeriodo(periodo: PeriodoDatas, data: string, repetirTodoAno: boolean): boolean {
  if (!repetirTodoAno) return data >= periodo.inicio && data <= periodo.fim;
  const [ini, fim, dia] = [periodo.inicio.slice(5), periodo.fim.slice(5), data.slice(5)];
  // Período que passa da virada do ano (ex.: 24/12 a 02/01).
  return ini <= fim ? dia >= ini && dia <= fim : dia >= ini || dia <= fim;
}

/** A regra vale neste momento? `feriado`: o dia de `momento` é feriado no calendário. */
export function valeNoMomento(quando: QuandoEnviar, momento: MomentoBrasilia, feriado = false): boolean {
  switch (quando.tipo) {
    case 'fora_expediente': {
      if (feriado && quando.feriadosSemAtendimento) return true;
      const janela = quando.expediente[momento.diaSemana] ?? null;
      return !janela || !dentro(janela, momento.minutos);
    }
    case 'dias_semana':
      return quando.dias.includes(momento.diaSemana) && (!quando.horario || dentro(quando.horario, momento.minutos));
    case 'datas':
      return quando.periodos.some((p) => dataNoPeriodo(p, momento.data, quando.repetirTodoAno))
        && (!quando.horario || dentro(quando.horario, momento.minutos));
  }
}

/**
 * Mensagem a enviar agora, entre as ativas: a de maior prioridade (datas, depois dias da
 * semana, depois fora do expediente); empate fica com a criada primeiro. `feriado`: o dia de
 * `agora` (em Brasília) é feriado no calendário.
 */
export function escolherMensagemAutomatica<T extends Pick<MensagemAutomatica, 'ativa' | 'quando' | 'criadaEm'>>(
  mensagens: T[],
  agora: number,
  feriado = false,
): T | null {
  const momento = momentoBrasilia(agora);
  const candidatas = mensagens
    .filter((m) => m.ativa && valeNoMomento(m.quando, momento, feriado))
    .sort((a, b) => PRIORIDADE_TIPO[b.quando.tipo] - PRIORIDADE_TIPO[a.quando.tipo] || a.criadaEm - b.criadaEm);
  return candidatas[0] ?? null;
}

// ---------------------------------------------------------------- validação

/** Erros por campo, em português, para mostrar perto do campo na tela. Vazio quando está tudo certo. */
export type ErrosMensagemAutomatica = Partial<Record<'nome' | 'texto' | 'intervaloHoras' | 'quando', string>>;

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function lerJanela(valor: unknown, rotulo: string): { janela: JanelaHorario | null; erro?: string } {
  if (valor === null || valor === undefined) return { janela: null };
  if (!ehObjeto(valor) || typeof valor.inicio !== 'string' || typeof valor.fim !== 'string'
    || !EXPRESSAO_HORA.test(valor.inicio) || !EXPRESSAO_HORA.test(valor.fim)) {
    return { janela: null, erro: `${rotulo}: informe início e fim no formato HH:MM.` };
  }
  if (minutosDoDia(valor.inicio) >= minutosDoDia(valor.fim)) {
    return { janela: null, erro: `${rotulo}: o início precisa ser antes do fim.` };
  }
  return { janela: { inicio: valor.inicio, fim: valor.fim } };
}

function lerQuando(valor: unknown): { quando: QuandoEnviar | null; erro?: string } {
  if (!ehObjeto(valor)) return { quando: null, erro: 'Escolha quando a mensagem deve ser enviada.' };
  if (valor.tipo === 'fora_expediente') {
    if (!Array.isArray(valor.expediente) || valor.expediente.length !== 7) {
      return { quando: null, erro: 'Informe o expediente dos sete dias da semana.' };
    }
    const expediente: (JanelaHorario | null)[] = [];
    for (let dia = 0; dia < 7; dia++) {
      const { janela, erro } = lerJanela(valor.expediente[dia], NOMES_DIAS_SEMANA[dia]);
      if (erro) return { quando: null, erro };
      expediente.push(janela);
    }
    if (expediente.every((j) => !j)) {
      return { quando: null, erro: 'Marque o expediente de pelo menos um dia; sem nenhum, a mensagem sairia a qualquer hora.' };
    }
    return { quando: { tipo: 'fora_expediente', expediente, feriadosSemAtendimento: valor.feriadosSemAtendimento === true } };
  }
  if (valor.tipo === 'dias_semana') {
    const dias = Array.isArray(valor.dias) ? valor.dias : [];
    if (!dias.length || dias.some((d) => !Number.isInteger(d) || (d as number) < 0 || (d as number) > 6)) {
      return { quando: null, erro: 'Marque pelo menos um dia da semana.' };
    }
    const { janela, erro } = lerJanela(valor.horario, 'Horário');
    if (erro) return { quando: null, erro };
    const unicos = [...new Set(dias as DiaSemana[])].sort((a, b) => a - b);
    return { quando: { tipo: 'dias_semana', dias: unicos, horario: janela } };
  }
  if (valor.tipo === 'datas') {
    const periodos = Array.isArray(valor.periodos) ? valor.periodos : [];
    if (!periodos.length) return { quando: null, erro: 'Inclua pelo menos uma data.' };
    if (periodos.length > MAXIMO_PERIODOS_DATAS) {
      return { quando: null, erro: `Use no máximo ${MAXIMO_PERIODOS_DATAS} datas por mensagem.` };
    }
    const repetirTodoAno = valor.repetirTodoAno === true;
    const lidos: PeriodoDatas[] = [];
    for (const [i, p] of periodos.entries()) {
      const inicio = ehObjeto(p) && typeof p.inicio === 'string' ? p.inicio : '';
      const fim = ehObjeto(p) && typeof p.fim === 'string' && p.fim ? p.fim : inicio;
      if (!dataValida(inicio) || !dataValida(fim)) return { quando: null, erro: `Data ${i + 1}: informe uma data válida.` };
      // Repetindo todo ano, 24/12 a 02/01 é permitido (passa da virada); sem repetir, o fim vem depois.
      if (!repetirTodoAno && fim < inicio) return { quando: null, erro: `Data ${i + 1}: o fim precisa ser igual ou depois do início.` };
      lidos.push({ inicio, fim });
    }
    const { janela, erro } = lerJanela(valor.horario, 'Horário');
    if (erro) return { quando: null, erro };
    return { quando: { tipo: 'datas', periodos: lidos, repetirTodoAno, horario: janela } };
  }
  return { quando: null, erro: 'Escolha quando a mensagem deve ser enviada.' };
}

/** Confere e normaliza o que a tela enviou. */
export function lerMensagemAutomatica(entrada: unknown): { dados: DadosMensagemAutomatica | null; erros: ErrosMensagemAutomatica } {
  const v = ehObjeto(entrada) ? entrada : {};
  const erros: ErrosMensagemAutomatica = {};
  const nome = typeof v.nome === 'string' ? v.nome.replace(/\s+/g, ' ').trim() : '';
  if (!nome) erros.nome = 'Dê um nome para identificar a mensagem.';
  else if (nome.length > TAMANHO_MAXIMO_NOME_MENSAGEM_AUTOMATICA) erros.nome = `Use até ${TAMANHO_MAXIMO_NOME_MENSAGEM_AUTOMATICA} caracteres no nome.`;
  const texto = typeof v.texto === 'string' ? v.texto.replace(/\s+$/, '').replace(/^\s*\n/, '') : '';
  if (!texto.trim()) erros.texto = 'Escreva a mensagem que o cliente vai receber.';
  else if (texto.length > TAMANHO_MAXIMO_TEXTO_MENSAGEM_AUTOMATICA) erros.texto = `Use até ${TAMANHO_MAXIMO_TEXTO_MENSAGEM_AUTOMATICA} caracteres na mensagem.`;
  const intervaloHoras = typeof v.intervaloHoras === 'number' ? v.intervaloHoras : Number(v.intervaloHoras);
  if (!Number.isInteger(intervaloHoras) || intervaloHoras < INTERVALO_MINIMO_HORAS || intervaloHoras > INTERVALO_MAXIMO_HORAS) {
    erros.intervaloHoras = `Informe um número inteiro de horas entre ${INTERVALO_MINIMO_HORAS} e ${INTERVALO_MAXIMO_HORAS}.`;
  }
  const { quando, erro } = lerQuando(v.quando);
  if (erro) erros.quando = erro;
  if (Object.keys(erros).length || !quando) return { dados: null, erros };
  return { dados: { nome, texto, ativa: v.ativa !== false, intervaloHoras, quando }, erros };
}

// ---------------------------------------------------------------- resumo para a tela

const formatarData = (data: string, comAno: boolean) => {
  const [ano, mes, dia] = data.split('-');
  return comAno ? `${dia}/${mes}/${ano}` : `${dia}/${mes}`;
};
const textoJanela = (j: JanelaHorario) => `${j.inicio} às ${j.fim}`;

/** Frase curta do "quando", para a lista (ex.: "atendimento Seg a Sex 08:00 às 18:00; Dom e Sáb sem atendimento"). */
export function descreverQuando(quando: QuandoEnviar): string {
  if (quando.tipo === 'fora_expediente') {
    const grupos: { dias: number[]; janela: JanelaHorario | null }[] = [];
    quando.expediente.forEach((janela, dia) => {
      const ultimo = grupos[grupos.length - 1];
      const mesma = ultimo && (ultimo.janela?.inicio ?? '') === (janela?.inicio ?? '') && (ultimo.janela?.fim ?? '') === (janela?.fim ?? '')
        && ultimo.dias[ultimo.dias.length - 1] === dia - 1;
      if (mesma) ultimo.dias.push(dia);
      else grupos.push({ dias: [dia], janela });
    });
    const nomeDias = (dias: number[]) => dias.length === 1
      ? SIGLAS_DIAS_SEMANA[dias[0]]
      : `${SIGLAS_DIAS_SEMANA[dias[0]]} a ${SIGLAS_DIAS_SEMANA[dias[dias.length - 1]]}`;
    const comExpediente = grupos.filter((g) => g.janela).map((g) => `${nomeDias(g.dias)} ${textoJanela(g.janela!)}`);
    const semExpediente = grupos.filter((g) => !g.janela).map((g) => nomeDias(g.dias));
    const juntar = (itens: string[]) => (itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}` : itens[0]);
    const semAtendimento = [...semExpediente, ...(quando.feriadosSemAtendimento ? ['feriados'] : [])];
    return `atendimento ${comExpediente.join('; ')}${semAtendimento.length ? `; ${juntar(semAtendimento)} sem atendimento` : ''}`;
  }
  const horario = quando.horario ? `, ${textoJanela(quando.horario)}` : ', o dia todo';
  if (quando.tipo === 'dias_semana') {
    return `${quando.dias.map((d) => SIGLAS_DIAS_SEMANA[d]).join(', ')}${horario}`;
  }
  const datas = quando.periodos
    .map((p) => (p.inicio === p.fim
      ? formatarData(p.inicio, !quando.repetirTodoAno)
      : `${formatarData(p.inicio, !quando.repetirTodoAno)} a ${formatarData(p.fim, !quando.repetirTodoAno)}`))
    .join(', ');
  return `${datas}${quando.repetirTodoAno ? ' (todo ano)' : ''}${horario}`;
}
