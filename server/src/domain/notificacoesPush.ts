/**
 * Notificações push (celular e navegador): formato do aviso, validação da inscrição enviada
 * pelo navegador e quais eventos geram aviso. Ver server/NOTIFICACOES_PUSH.md.
 */

/** Conteúdo entregue ao service worker do app (`app/public/sw.js`). */
export interface NotificacaoPush {
  titulo: string;
  corpo: string;
  /** Caminho do Radar aberto ao tocar na notificação (sempre relativo, começando com `/`). */
  url: string;
  /** Avisos com a mesma etiqueta se substituem no aparelho em vez de empilhar. */
  tag: string;
  /**
   * Não mostra a notificação quando o Radar está aberto e visível no aparelho: a própria
   * tela já avisa (ex.: pop-up do plantão do WhatsApp).
   */
  pularSeVisivel?: boolean;
}

/** Inscrição de um aparelho, como o navegador a entrega (`PushSubscription.toJSON()`). */
export interface InscricaoPush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export class InscricaoPushInvalida extends Error {}

const TAMANHO_MAXIMO_ENDPOINT = 2048;
const TAMANHO_MAXIMO_CHAVE = 256;
const BASE64_URL = /^[A-Za-z0-9_-]+=*$/;

/**
 * Valida a inscrição recebida do navegador. Só aceita endpoint HTTPS (todos os serviços de
 * push usam), para que o servidor não seja usado para chamar endereços internos.
 */
export function validarInscricaoPush(valor: unknown): InscricaoPush {
  const entrada = valor as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const endpoint = entrada?.endpoint;
  const p256dh = entrada?.keys?.p256dh;
  const auth = entrada?.keys?.auth;
  if (typeof endpoint !== 'string' || endpoint.length > TAMANHO_MAXIMO_ENDPOINT) {
    throw new InscricaoPushInvalida('Inscrição de notificação inválida.');
  }
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new InscricaoPushInvalida('Inscrição de notificação inválida.'); }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
    throw new InscricaoPushInvalida('Inscrição de notificação inválida.');
  }
  for (const chave of [p256dh, auth]) {
    if (typeof chave !== 'string' || !chave || chave.length > TAMANHO_MAXIMO_CHAVE || !BASE64_URL.test(chave)) {
      throw new InscricaoPushInvalida('Inscrição de notificação inválida.');
    }
  }
  return { endpoint, p256dh: p256dh as string, auth: auth as string };
}

/** Descrição curta do aparelho (ex.: "Chrome no Android"), para a pessoa reconhecer a inscrição. */
export function descreverAparelho(userAgent: string | undefined): string | null {
  if (!userAgent) return null;
  const ua = userAgent;
  const sistema = /iPhone|iPad|iPod/.test(ua) ? 'iPhone/iPad'
    : /Android/.test(ua) ? 'Android'
      : /Windows/.test(ua) ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua) ? 'Mac'
          : /Linux/.test(ua) ? 'Linux' : null;
  const navegador = /Edg\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
      : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
        : /Firefox\//.test(ua) ? 'Firefox'
          : /Chrome\//.test(ua) ? 'Chrome'
            : /Safari\//.test(ua) ? 'Safari' : null;
  if (!sistema && !navegador) return null;
  if (!sistema) return navegador;
  if (!navegador) return sistema;
  return `${navegador} no ${sistema}`;
}

function encurtar(texto: string, limite: number): string {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  return limpo.length > limite ? `${limpo.slice(0, limite - 1)}…` : limpo;
}

// ---------------------------------------------------------------------------
// Tarefas (checklist)
// ---------------------------------------------------------------------------

type DadosTarefa = Record<string, unknown> | undefined;

export interface AlteracaoDocumento {
  colecao: string;
  id: string;
  antes: Record<string, unknown> | undefined;
  depois: Record<string, unknown> | undefined;
}

export interface AvisoPush {
  uids: string[];
  notificacao: NotificacaoPush;
}

const texto = (valor: unknown): string => (typeof valor === 'string' ? valor.trim() : '');

function tarefaAberta(dados: DadosTarefa): dados is Record<string, unknown> {
  return !!dados && dados.concluida !== true && dados.excluida !== true;
}

/**
 * Avisa o responsável quando uma tarefa passa a ser dele: tarefa nova criada por outra
 * pessoa ou tarefa repassada para ele. Quem cria ou repassa para si mesmo não é avisado.
 * Tarefas automáticas são criadas pelo servidor, fora de /api/dados, e não passam por aqui.
 */
export function avisosDeTarefas(alteracoes: AlteracaoDocumento[], uidAutor: string, nomeAutor: string | null): AvisoPush[] {
  const avisos: AvisoPush[] = [];
  for (const { colecao, id, antes, depois } of alteracoes) {
    if (colecao !== 'checklist_tarefas' || !tarefaAberta(depois)) continue;
    const responsavel = texto(depois.treinadorId);
    if (!responsavel || responsavel === uidAutor) continue;
    const novaParaEle = !antes || texto(antes.treinadorId) !== responsavel;
    if (!novaParaEle) continue;

    const autor = texto(depois.criadoPorNome) && !antes ? texto(depois.criadoPorNome) : (nomeAutor || 'Alguém');
    const empresa = texto(depois.empresa);
    const descricao = encurtar(texto(depois.descricao) || 'Sem descrição', 140);
    avisos.push({
      uids: [responsavel],
      notificacao: {
        titulo: antes ? 'Tarefa repassada para você' : 'Nova tarefa para você',
        corpo: `${empresa ? `${empresa} · ` : ''}${descricao}\nPor ${autor}`,
        url: '/home?tarefas=abrir',
        tag: `tarefa-${id}`,
      },
    });
  }
  return avisos;
}

// ---------------------------------------------------------------------------
// WhatsApp (plantão)
// ---------------------------------------------------------------------------

export interface ConversaParaAviso {
  id: string;
  telefone: string | null;
  nomeContato: string | null;
  nomePersonalizado: string | null;
  ultimaMensagemPrevia: string | null;
  vinculos: { nomeEmpresa: string; contatoNome: string | null; ongoing?: boolean }[];
  usuarioRadar: { nome: string } | null;
}

const ROTULO_TIPO: Record<string, string> = {
  imagem: '📷 Imagem',
  video: '🎬 Vídeo',
  audio: '🎤 Áudio',
  documento: '📄 Documento',
  figurinha: '🏷️ Figurinha',
  localizacao: '📍 Localização',
  contato: '👤 Contato compartilhado',
};

/** Mesmo título da tela Conversas (`tituloConversa` em app/src/pages/Conversas/formatacaoChat.ts). */
function tituloConversa(conversa: ConversaParaAviso): string {
  return conversa.vinculos[0]?.contatoNome
    || conversa.nomePersonalizado
    || conversa.usuarioRadar?.nome
    || conversa.nomeContato
    || (conversa.telefone ? `+${conversa.telefone}` : '')
    || 'Contato sem telefone';
}

/** Mensagem nova de contato para quem está de plantão (o pop-up da tela continua igual). */
export function avisoMensagemChat(
  uids: string[],
  conversa: ConversaParaAviso,
  mensagem: { tipo: string; texto: string },
): AvisoPush {
  const empresas = [...new Set(conversa.vinculos.map(v => (v.ongoing ? `${v.nomeEmpresa} (Ongoing)` : v.nomeEmpresa)))];
  const empresa = empresas.length === 0 ? null : empresas.length === 1 ? empresas[0] : `${empresas[0]} +${empresas.length - 1}`;
  const previa = encurtar(
    texto(mensagem.texto) || conversa.ultimaMensagemPrevia || ROTULO_TIPO[mensagem.tipo] || 'Nova mensagem',
    160,
  );
  return {
    uids,
    notificacao: {
      titulo: `Nova mensagem de ${tituloConversa(conversa)}`,
      corpo: empresa ? `${empresa}\n${previa}` : previa,
      url: `/conversas?conversa=${encodeURIComponent(conversa.id)}`,
      tag: `whatsapp-${conversa.id}`,
      pularSeVisivel: true,
    },
  };
}
