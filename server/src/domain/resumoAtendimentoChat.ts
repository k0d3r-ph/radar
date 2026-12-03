import type { MensagemChatRegistro } from './interfaces/RepositorioChatWhatsApp.js';
import { ErroChatWhatsApp } from './whatsappChat.js';

/** Mensagens que podem ir para um resumo (o WhatsApp encaminha até isso de uma vez também). */
export const MAXIMO_MENSAGENS_RESUMO = 300;
/** Áudios transcritos na hora de um mesmo resumo (os demais entram como "áudio sem transcrição"). */
export const MAXIMO_AUDIOS_TRANSCRITOS_RESUMO = 15;
/** Corte do texto da conversa enviado à IA, para respostas rápidas e custo previsível. */
const TAMANHO_MAXIMO_CONVERSA = 60_000;
const MAXIMO_TIPOS = 60;
const MAXIMO_ASSUNTOS_POR_TIPO = 300;
const TAMANHO_MAXIMO_OPCAO = 120;
/** Assuntos sugeridos para um mesmo atendimento. */
const MAXIMO_ASSUNTOS_SUGERIDOS = 5;

/** Tipos de ocorrência e, para os que têm lista (Dúvida, Solicitação...), os assuntos. */
export interface OpcoesTabulacao {
  tipos: string[];
  assuntos: Record<string, string[]>;
}

export interface ResultadoResumoAtendimento {
  resumo: string;
  /** Tipo sugerido, exatamente como está na lista; `null` se a IA não escolheu um válido. */
  tipo: string | null;
  /** Assuntos sugeridos da lista do tipo, exatamente como estão nela. */
  assuntos: string[];
}

export function validarIdsResumo(valor: unknown): string[] {
  if (!Array.isArray(valor) || valor.length === 0) {
    throw new ErroChatWhatsApp(400, 'Selecione ao menos uma mensagem para resumir.');
  }
  const ids = Array.from(new Set(valor.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 200)));
  if (ids.length === 0) throw new ErroChatWhatsApp(400, 'Selecione ao menos uma mensagem para resumir.');
  if (ids.length > MAXIMO_MENSAGENS_RESUMO) {
    throw new ErroChatWhatsApp(400, `Selecione até ${MAXIMO_MENSAGENS_RESUMO} mensagens para resumir.`);
  }
  return ids;
}

function textoOpcao(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const limpo = valor.replace(/\s+/g, ' ').trim();
  return limpo && limpo.length <= TAMANHO_MAXIMO_OPCAO ? limpo : null;
}

/** Listas que a tela manda (as mesmas do cadastro de tipos); o que não for texto curto é ignorado. */
export function validarOpcoesTabulacao(valor: unknown): OpcoesTabulacao {
  const dados = (valor && typeof valor === 'object' ? valor : {}) as { tipos?: unknown; assuntos?: unknown };
  const tipos = Array.isArray(dados.tipos)
    ? Array.from(new Set(dados.tipos.map(textoOpcao).filter((t): t is string => !!t))).slice(0, MAXIMO_TIPOS)
    : [];
  const assuntos: Record<string, string[]> = {};
  if (dados.assuntos && typeof dados.assuntos === 'object') {
    for (const [tipo, lista] of Object.entries(dados.assuntos as Record<string, unknown>)) {
      if (!tipos.includes(tipo) || !Array.isArray(lista)) continue;
      const itens = Array.from(new Set(lista.map(textoOpcao).filter((t): t is string => !!t))).slice(0, MAXIMO_ASSUNTOS_POR_TIPO);
      if (itens.length > 0) assuntos[tipo] = itens;
    }
  }
  return { tipos, assuntos };
}

const ASSINATURA_NO_INICIO = /^\*([^*\n]{1,80}):\*\s*/;
const formatoData = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});

/** "[02/12 14:05]" no horário de Brasília. */
function carimbo(ms: number): string {
  const partes = Object.fromEntries(formatoData.formatToParts(ms).map((p) => [p.type, p.value]));
  return `[${partes.day}/${partes.month} ${partes.hour}:${partes.minute}]`;
}

const ROTULOS_MIDIA: Record<string, string> = {
  imagem: 'imagem', video: 'vídeo', figurinha: 'figurinha', localizacao: 'localização',
  contato: 'contato compartilhado', outro: 'mensagem não suportada',
};

/**
 * Uma linha da conversa no formato do resumo do SSX Desk:
 * `[DD/MM HH:mm] Nome: texto`, `[áudio] transcrição` ou `[anexo: arquivo.pdf]`.
 */
export function linhaParaResumo(mensagem: MensagemChatRegistro, nomeContato: string): string {
  let texto = mensagem.texto.replace(/\r/g, '');
  let autor = nomeContato;
  if (mensagem.deMim) {
    const assinatura = ASSINATURA_NO_INICIO.exec(texto);
    if (assinatura) texto = texto.slice(assinatura[0].length);
    const nome = (mensagem.enviadoPorNome || assinatura?.[1] || '').trim();
    autor = nome ? `Atendente ${nome}` : 'Atendente';
  }
  texto = texto.replace(/\s+/g, ' ').trim();
  let conteudo: string;
  if (mensagem.tipo === 'audio') {
    conteudo = mensagem.transcricao ? `[áudio] ${mensagem.transcricao.replace(/\s+/g, ' ').trim()}` : '[áudio sem transcrição]';
  } else if (mensagem.tipo === 'documento') {
    conteudo = `[anexo: ${mensagem.midia?.nome || 'documento'}]${texto ? ` ${texto}` : ''}`;
  } else if (mensagem.tipo !== 'texto') {
    conteudo = `[${ROTULOS_MIDIA[mensagem.tipo] ?? mensagem.tipo}]${texto ? ` ${texto}` : ''}`;
  } else {
    conteudo = texto;
  }
  if (mensagem.apagadaEm) conteudo = `${conteudo} (apagada depois)`;
  return `${carimbo(mensagem.enviadaEm)} ${autor}: ${conteudo}`;
}

export function montarPromptResumo(dados: {
  empresa: string | null;
  nomeContato: string;
  linhas: string[];
  opcoes: OpcoesTabulacao;
}): string {
  let conversa = dados.linhas.join('\n');
  if (conversa.length > TAMANHO_MAXIMO_CONVERSA) {
    // Mantém o fim (como terminou) e avisa do corte.
    conversa = `(início da conversa cortado por tamanho)\n${conversa.slice(-TAMANHO_MAXIMO_CONVERSA)}`;
  }
  const listaTipos = dados.opcoes.tipos.length ? dados.opcoes.tipos.join('; ') : '(nenhum informado)';
  const listasAssuntos = Object.entries(dados.opcoes.assuntos)
    .map(([tipo, itens]) => `- ${tipo}: ${itens.join('; ')}`)
    .join('\n');

  return `Você resume conversas de atendimento ao cliente feitas pelo WhatsApp do Treinamento da Systemsat, para um analista interno reler rapidamente depois. Escreva o resumo SEMPRE em português do Brasil, em texto corrido (não use lista/tópicos), entre 3 e 6 frases cobrindo: (1) motivo do contato, (2) o que foi feito/informado durante o atendimento, (3) como terminou (resolvido, pendente, escalado para outro time, etc). Baseie-se só no que está na conversa — nunca invente número de chamado, nome ou fato que não apareça no texto. Não escreva saudação, introdução ("aqui está o resumo") nem comentário fora do resumo em si.

Além do resumo, classifique o atendimento usando SOMENTE as opções abaixo, copiadas exatamente como estão escritas.
Tipos de ocorrência: ${listaTipos}
${listasAssuntos ? `Assuntos por tipo (só para os tipos que têm lista):\n${listasAssuntos}\n` : ''}Escolha o tipo que melhor descreve o atendimento. Se o tipo escolhido tiver lista de assuntos, escolha de 1 a ${MAXIMO_ASSUNTOS_SUGERIDOS} assuntos dessa lista que correspondam ao que o cliente perguntou ou pediu; senão, deixe a lista vazia. Se nenhum tipo servir, use "".

Responda SOMENTE com um JSON válido, sem texto antes ou depois e sem bloco de código, neste formato:
{"resumo": "texto corrido do resumo", "tipo": "um dos tipos ou vazio", "assuntos": ["assuntos da lista do tipo"]}

${dados.empresa ? `Empresa do chamado: ${dados.empresa}\n\n` : ''}Conversa com ${dados.nomeContato}:

${conversa}`;
}

const normalizar = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

function acharNaLista(valor: unknown, lista: string[]): string | null {
  if (typeof valor !== 'string' || !valor.trim()) return null;
  const alvo = normalizar(valor);
  return lista.find((item) => normalizar(item) === alvo) ?? null;
}

/**
 * Lê a resposta da IA. Tipo e assuntos só valem se estiverem nas listas (comparados sem
 * acento e caixa, devolvidos como estão na lista). Se a IA não devolver JSON, o texto todo
 * vira o resumo, sem sugestão de tabulação.
 */
export function interpretarRespostaResumo(texto: string, opcoes: OpcoesTabulacao): ResultadoResumoAtendimento {
  const semBloco = texto.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  const inicio = semBloco.indexOf('{');
  const fim = semBloco.lastIndexOf('}');
  if (inicio !== -1 && fim > inicio) {
    try {
      const dados = JSON.parse(semBloco.slice(inicio, fim + 1)) as { resumo?: unknown; tipo?: unknown; assuntos?: unknown };
      const resumo = typeof dados.resumo === 'string' ? dados.resumo.trim() : '';
      if (resumo) {
        const tipo = acharNaLista(dados.tipo, opcoes.tipos);
        const listaDoTipo = tipo ? opcoes.assuntos[tipo] ?? [] : [];
        const assuntos = Array.isArray(dados.assuntos)
          ? Array.from(new Set(dados.assuntos.map((a) => acharNaLista(a, listaDoTipo)).filter((a): a is string => !!a)))
            .slice(0, MAXIMO_ASSUNTOS_SUGERIDOS)
          : [];
        return { resumo, tipo, assuntos };
      }
    } catch {
      // Segue para o texto puro.
    }
  }
  if (!semBloco) throw new ErroChatWhatsApp(503, 'A IA não devolveu o resumo. Tente de novo.');
  return { resumo: semBloco, tipo: null, assuntos: [] };
}
