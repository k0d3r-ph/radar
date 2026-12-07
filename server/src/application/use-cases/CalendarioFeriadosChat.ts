import type { RepositorioFeriados } from '../../domain/interfaces/RepositorioFeriados.js';
import {
  anoValido,
  calendarioDoAno,
  ehFeriado,
  feriadosNacionais,
  lerAjusteNacional,
  lerFeriadoProprio,
  MAXIMO_FERIADOS_PROPRIOS,
  type CalendarioFeriados,
  type FeriadoDoAno,
  type FeriadoOculto,
} from '../../domain/feriados.js';
import { ErroChatWhatsApp } from '../../domain/whatsappChat.js';

export interface FeriadosDoAno {
  ano: number;
  feriados: FeriadoDoAno[];
  ocultos: FeriadoOculto[];
}

/**
 * Calendário de feriados das mensagens automáticas (ver server/WHATSAPP_CHAT.md): os
 * nacionais vêm calculados; a equipe inclui os próprios e ajusta ou exclui os nacionais.
 * Fica em memória e só é relido depois de uma alteração (é consultado a cada mensagem
 * recebida). Cada alteração devolve o ano atualizado, para a tela não precisar reler.
 */
export class CalendarioFeriadosChat {
  private cache: Promise<CalendarioFeriados> | null = null;

  constructor(private readonly repositorio: RepositorioFeriados) {}

  private calendario(): Promise<CalendarioFeriados> {
    if (!this.cache) {
      this.cache = this.repositorio.carregar().catch((erro) => {
        this.cache = null;
        throw erro;
      });
    }
    return this.cache;
  }

  private lerAno(valor: unknown): number {
    const ano = typeof valor === 'number' ? valor : Number(valor);
    if (!anoValido(ano)) throw new ErroChatWhatsApp(400, 'Ano inválido.');
    return ano;
  }

  private codigoNacional(codigo: string, ano: number): string {
    if (!feriadosNacionais(ano).some((f) => f.codigo === codigo)) throw new ErroChatWhatsApp(404, 'Feriado nacional não encontrado.');
    return codigo;
  }

  async doAno(anoInformado: unknown): Promise<FeriadosDoAno> {
    const ano = this.lerAno(anoInformado);
    return { ano, ...calendarioDoAno(await this.calendario(), ano) };
  }

  /** A data (`AAAA-MM-DD`, de Brasília) é feriado? Usado pelas mensagens automáticas. */
  async ehFeriado(data: string): Promise<boolean> {
    return ehFeriado(await this.calendario(), data);
  }

  private async depoisDeAlterar(ano: number): Promise<FeriadosDoAno> {
    this.cache = null;
    return this.doAno(ano);
  }

  async criarProprio(entrada: unknown, porNome: string | null): Promise<FeriadosDoAno> {
    const { dados, erros } = lerFeriadoProprio(entrada);
    if (!dados) throw new ErroChatWhatsApp(400, Object.values(erros)[0] ?? 'Confira os dados do feriado.');
    if (await this.repositorio.contarProprios() >= MAXIMO_FERIADOS_PROPRIOS) {
      throw new ErroChatWhatsApp(409, `O calendário já tem ${MAXIMO_FERIADOS_PROPRIOS} feriados próprios. Exclua os que não valem mais.`);
    }
    await this.repositorio.criarProprio(dados, porNome);
    return this.depoisDeAlterar(Number(dados.data.slice(0, 4)));
  }

  async atualizarProprio(id: string, entrada: unknown, porNome: string | null): Promise<FeriadosDoAno> {
    const { dados, erros } = lerFeriadoProprio(entrada);
    if (!dados) throw new ErroChatWhatsApp(400, Object.values(erros)[0] ?? 'Confira os dados do feriado.');
    const atualizado = await this.repositorio.atualizarProprio(id, dados, porNome);
    if (!atualizado) {
      this.cache = null;
      throw new ErroChatWhatsApp(404, 'Este feriado foi excluído por outra pessoa. Atualize o calendário.');
    }
    return this.depoisDeAlterar(Number(dados.data.slice(0, 4)));
  }

  async excluirProprio(id: string, anoInformado: unknown): Promise<FeriadosDoAno> {
    const ano = this.lerAno(anoInformado);
    const excluido = await this.repositorio.excluirProprio(id);
    if (!excluido) {
      this.cache = null;
      throw new ErroChatWhatsApp(404, 'Este feriado já tinha sido excluído.');
    }
    return this.depoisDeAlterar(ano);
  }

  /** Troca nome e/ou data de um nacional só naquele ano; voltar ao original desfaz o ajuste. */
  async editarNacional(codigoInformado: string, anoInformado: unknown, entrada: unknown, porNome: string | null): Promise<FeriadosDoAno> {
    const ano = this.lerAno(anoInformado);
    const codigo = this.codigoNacional(codigoInformado, ano);
    const { dados, erros } = lerAjusteNacional(entrada, ano);
    if (!dados) throw new ErroChatWhatsApp(400, Object.values(erros)[0] ?? 'Confira os dados do feriado.');
    const original = feriadosNacionais(ano).find((f) => f.codigo === codigo)!;
    if (dados.nome === original.nome && dados.data === original.data) await this.repositorio.removerAjustes(codigo, [ano]);
    else await this.repositorio.salvarAjuste({ codigo, ano, oculto: false, nome: dados.nome, data: dados.data }, porNome);
    return this.depoisDeAlterar(ano);
  }

  /** Tira um nacional do calendário, só naquele ano ou em todos. */
  async excluirNacional(codigoInformado: string, anoInformado: unknown, todosAnos: boolean, porNome: string | null): Promise<FeriadosDoAno> {
    const ano = this.lerAno(anoInformado);
    const codigo = this.codigoNacional(codigoInformado, ano);
    await this.repositorio.salvarAjuste({ codigo, ano: todosAnos ? null : ano, oculto: true }, porNome);
    return this.depoisDeAlterar(ano);
  }

  /** Volta o nacional ao original naquele ano, desfazendo também a exclusão de todos os anos. */
  async restaurarNacional(codigoInformado: string, anoInformado: unknown): Promise<FeriadosDoAno> {
    const ano = this.lerAno(anoInformado);
    const codigo = this.codigoNacional(codigoInformado, ano);
    await this.repositorio.removerAjustes(codigo, [ano, null]);
    return this.depoisDeAlterar(ano);
  }
}
