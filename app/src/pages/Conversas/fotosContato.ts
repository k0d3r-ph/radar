import { baixarFotoContatoChat } from "../../services/conversasWhatsApp";

/**
 * Fotos de perfil já carregadas nesta aba (endereço `blob:` ou `null` = sem foto). Cada
 * conversa é buscada uma vez por abertura da página; o navegador ainda guarda a resposta por 6 h.
 */
const fotos = new Map<string, Promise<string | null>>();

/**
 * No máximo 2 downloads de foto ao mesmo tempo: o navegador abre poucas conexões por servidor,
 * e as fotos não podem atrasar o envio de mensagens nem o histórico.
 */
const MAXIMO_SIMULTANEOS = 2;
let emAndamento = 0;
const aguardando: (() => void)[] = [];

async function comVaga<T>(tarefa: () => Promise<T>): Promise<T> {
  if (emAndamento >= MAXIMO_SIMULTANEOS) await new Promise<void>((resolve) => aguardando.push(resolve));
  emAndamento += 1;
  try {
    return await tarefa();
  } finally {
    emAndamento -= 1;
    aguardando.shift()?.();
  }
}

export function urlFotoContato(conversaId: string): Promise<string | null> {
  const existente = fotos.get(conversaId);
  if (existente) return existente;
  const busca = comVaga(() => baixarFotoContatoChat(conversaId))
    .then((blob) => (blob ? URL.createObjectURL(blob) : null))
    .catch(() => {
      // Falha passageira (rede, bot reiniciando): tenta de novo na próxima vez que aparecer.
      fotos.delete(conversaId);
      return null;
    });
  fotos.set(conversaId, busca);
  return busca;
}

/** Iniciais para quando não há foto ("Maria Souza" → "MS"); `null` se o título não tiver letras. */
export function iniciaisContato(titulo: string): string | null {
  const palavras = titulo.match(/\p{L}[\p{L}'’-]*/gu) ?? [];
  const primeira = palavras[0]?.[0];
  if (!primeira) return null;
  const ultima = palavras.length > 1 ? palavras[palavras.length - 1]?.[0] ?? "" : "";
  return (primeira + ultima).toLocaleUpperCase("pt-BR");
}

/** Cor fixa por conversa, para o mesmo contato ter sempre a mesma cor. */
export function matizContato(conversaId: string): number {
  let hash = 0;
  for (const caractere of conversaId) hash = (hash * 31 + caractere.charCodeAt(0)) >>> 0;
  return hash % 360;
}
