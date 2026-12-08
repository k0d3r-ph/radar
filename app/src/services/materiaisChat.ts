import { WHATSAPP_API_URL } from "./apiConfig.ts";
import { requisitar, type MensagemChat } from "./conversasWhatsApp.ts";
import { cabecalhosAutenticados } from "./whatsapp.ts";

/**
 * Materiais do chat: imagens de apoio organizadas em seções, que a equipe envia pela tela
 * Conversas (rotas do processo do bot; ver server/WHATSAPP_CHAT.md). Master e treinador.
 */

/** Mesmos limites do servidor (server/src/domain/materiaisChat.ts). */
export const TAMANHO_MAXIMO_NOME_SECAO = 60;
export const TAMANHO_MAXIMO_TITULO_MATERIAL = 120;
export const TAMANHO_MAXIMO_IMAGEM_MATERIAL = 8 * 1024 * 1024;
export const TAMANHO_MAXIMO_LINK_MATERIAL = 500;
export const MAXIMO_MATERIAIS_POR_ENVIO = 10;
export const TIPOS_IMAGEM_MATERIAL = ["image/jpeg", "image/png", "image/webp"];

export interface ItemMaterial {
  id: string;
  secaoId: string;
  titulo: string;
  /**
   * Com link (ex.: vídeo dos Drops), a imagem é só a capa na lista: escolher o material põe o
   * link no campo de mensagem em vez de enviar a imagem. Registros antigos podem vir sem o campo.
   */
  link?: string | null;
  mime: string;
  tamanho: number;
  ordem: number;
  atualizadoEm: number;
  atualizadoPorNome: string | null;
}

export interface SecaoMaterial {
  id: string;
  nome: string;
  ordem: number;
  itens: ItemMaterial[];
}

export interface ResultadoEnvioMateriais {
  enviadas: MensagemChat[];
  /** Imagens que não saíram depois de uma falha no meio do envio. */
  naoEnviadas: string[];
  erro: string | null;
}

const BASE = "/api/whatsapp/materiais";
const json = (metodo: string, corpo: unknown): RequestInit => ({ method: metodo, body: JSON.stringify(corpo) });
const id = (valor: string) => encodeURIComponent(valor);

export async function listarMateriais(): Promise<SecaoMaterial[]> {
  return (await requisitar<{ secoes: SecaoMaterial[] }>(BASE, {}, "Não foi possível carregar os materiais.")).secoes;
}

export async function criarSecaoMaterial(nome: string): Promise<SecaoMaterial> {
  return (await requisitar<{ secao: SecaoMaterial }>(`${BASE}/secoes`, json("POST", { nome }), "Não foi possível criar a seção.")).secao;
}

export async function renomearSecaoMaterial(secaoId: string, nome: string): Promise<SecaoMaterial> {
  return (await requisitar<{ secao: SecaoMaterial }>(
    `${BASE}/secoes/${id(secaoId)}`, json("PATCH", { nome }), "Não foi possível renomear a seção.",
  )).secao;
}

/** Devolve quantas imagens foram apagadas junto com a seção. */
export async function excluirSecaoMaterial(secaoId: string): Promise<number> {
  return (await requisitar<{ imagensExcluidas: number }>(
    `${BASE}/secoes/${id(secaoId)}`, { method: "DELETE" }, "Não foi possível excluir a seção.",
  )).imagensExcluidas;
}

export async function ordenarSecoesMaterial(ids: string[]): Promise<void> {
  await requisitar(`${BASE}/secoes/ordem`, json("PUT", { ids }), "Não foi possível reordenar as seções.");
}

export async function ordenarItensMaterial(secaoId: string, ids: string[]): Promise<void> {
  await requisitar(`${BASE}/secoes/${id(secaoId)}/ordem`, json("PUT", { ids }), "Não foi possível reordenar as imagens.");
}

/**
 * `imagem` em base64, sem o prefixo `data:`. Com `link` de vídeo do YouTube, a imagem pode ficar
 * `null`: o servidor usa a capa (thumbnail) do vídeo.
 */
export async function adicionarImagemMaterial(
  secaoId: string,
  titulo: string,
  imagem: string | null,
  link?: string | null,
): Promise<ItemMaterial> {
  return (await requisitar<{ item: ItemMaterial }>(
    `${BASE}/itens`,
    json("POST", { secaoId, titulo, imagem, ...(link ? { link } : {}) }),
    link ? "Não foi possível adicionar o Drop." : "Não foi possível adicionar a imagem.",
  )).item;
}

export async function alterarImagemMaterial(
  itemId: string,
  /** `link: null` (ou vazio) remove o link. */
  alteracao: { titulo?: string; secaoId?: string; imagem?: string; link?: string | null },
): Promise<ItemMaterial> {
  return (await requisitar<{ item: ItemMaterial }>(
    `${BASE}/itens/${id(itemId)}`, json("PATCH", alteracao), "Não foi possível alterar a imagem.",
  )).item;
}

export async function excluirImagemMaterial(itemId: string): Promise<void> {
  await requisitar(`${BASE}/itens/${id(itemId)}`, { method: "DELETE" }, "Não foi possível excluir a imagem.");
}

/** Envia na ordem dada; a legenda vai junto da primeira imagem. */
export async function enviarMateriais(conversaId: string, itens: string[], legenda: string): Promise<ResultadoEnvioMateriais> {
  const dados = await requisitar<ResultadoEnvioMateriais>(
    `/api/whatsapp/conversas/${id(conversaId)}/materiais`,
    json("POST", { itens, legenda }),
    "Não foi possível enviar os materiais pelo WhatsApp.",
  );
  return { enviadas: dados.enviadas, naoEnviadas: dados.naoEnviadas, erro: dados.erro };
}

/**
 * Imagens já baixadas nesta aba, por versão (`id` + `atualizadoEm`): abrir os materiais de
 * novo não baixa tudo outra vez, e trocar a imagem muda a chave.
 */
const imagens = new Map<string, Promise<string>>();

export function urlImagemMaterial(item: Pick<ItemMaterial, "id" | "atualizadoEm">): Promise<string> {
  const chave = `${item.id}:${item.atualizadoEm}`;
  let promessa = imagens.get(chave);
  if (!promessa) {
    promessa = (async () => {
      let resposta: Response;
      try {
        resposta = await fetch(`${WHATSAPP_API_URL}${BASE}/itens/${id(item.id)}/arquivo?v=${item.atualizadoEm}`, {
          headers: await cabecalhosAutenticados(),
        });
      } catch (erro) {
        throw new Error("Sem conexão com o serviço de WhatsApp.", { cause: erro });
      }
      if (!resposta.ok) throw new Error("Não foi possível carregar a imagem.");
      return URL.createObjectURL(await resposta.blob());
    })();
    // Falhou: tira do cache para tentar de novo na próxima vez.
    promessa.catch(() => imagens.delete(chave));
    imagens.set(chave, promessa);
  }
  return promessa;
}
