import type { ImagemMaterial, ItemMaterial, SecaoMaterial } from '../materiaisChat.js';

export interface AlteracaoItemMaterial {
  titulo?: string;
  secaoId?: string;
  imagem?: ImagemMaterial;
  /** `null` remove o link; ausente mantém o atual. */
  link?: string | null;
}

/** Seções e imagens dos materiais do chat (PostgreSQL, migração 11). */
export interface RepositorioMateriais {
  /** Seções na ordem, cada uma com as imagens na ordem (sem o conteúdo das imagens). */
  listar(): Promise<SecaoMaterial[]>;
  imagem(itemId: string): Promise<(ImagemMaterial & { titulo: string }) | null>;
  criarSecao(nome: string): Promise<SecaoMaterial>;
  /** `null` quando a seção não existe. */
  renomearSecao(id: string, nome: string): Promise<SecaoMaterial | null>;
  /** Apaga a seção com as imagens dela. Devolve quantas imagens foram apagadas, ou `null` se não existe. */
  excluirSecao(id: string): Promise<number | null>;
  /** Na mesma transação, confere com `validarNovaOrdem` que a lista tem exatamente as seções atuais. */
  ordenarSecoes(ids: unknown): Promise<void>;
  /** Imagem nova no fim da seção; `null` quando a seção não existe. */
  criarItem(
    secaoId: string,
    titulo: string,
    imagem: ImagemMaterial,
    autorNome: string | null,
    link?: string | null,
  ): Promise<ItemMaterial | null>;
  /** Mover de seção coloca a imagem no fim da seção de destino. `null` quando a imagem ou a seção não existe. */
  alterarItem(id: string, alteracao: AlteracaoItemMaterial, autorNome: string | null): Promise<ItemMaterial | null>;
  excluirItem(id: string): Promise<boolean>;
  /** Idem para as imagens da seção; `false` quando a seção não existe. */
  ordenarItens(secaoId: string, ids: unknown): Promise<boolean>;
}
