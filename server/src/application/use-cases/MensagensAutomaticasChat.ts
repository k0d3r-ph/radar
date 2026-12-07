import type { ConversaChatRegistro, MensagemChatRegistro } from '../../domain/interfaces/RepositorioChatWhatsApp.js';
import type { RepositorioMensagensAutomaticas } from '../../domain/interfaces/RepositorioMensagensAutomaticas.js';
import {
  escolherMensagemAutomatica,
  JANELA_RESPOSTA_EQUIPE_MS,
  lerMensagemAutomatica,
  momentoBrasilia,
  type DadosMensagemAutomatica,
  type MensagemAutomatica,
} from '../../domain/mensagensAutomaticas.js';
import { ErroChatWhatsApp } from '../../domain/whatsappChat.js';

/** Quem envia de fato (o chat): manda o texto sem assinatura e grava na conversa. */
export interface EnviadorMensagemAutomatica {
  enviarAutomatica(conversaId: string, texto: string, nomeMensagem: string): Promise<unknown>;
}

export interface OpcoesMensagensAutomaticas {
  /** `WHATSAPP_ENVIO_AUTOMATICO_BLOQUEADO`: cadastro funciona, mas nada é enviado. */
  envioBloqueado: boolean;
  relogio?: () => number;
  /** Calendário de feriados (CalendarioFeriadosChat), para "Feriados contam como dia sem atendimento". */
  feriados?: { ehFeriado(data: string): Promise<boolean> };
}

export type ResultadoAvaliacao =
  | 'bloqueado' | 'sem_regra' | 'equipe_respondeu' | 'ja_enviada' | 'enviada' | 'falhou';

/**
 * Mensagens automáticas do chat (ver server/WHATSAPP_CHAT.md): cadastro (Master e treinador)
 * e o envio quando um contato escreve. A lista fica em memória e só é relida depois de uma
 * alteração, para não consultar o banco a cada mensagem recebida.
 */
export class MensagensAutomaticasChat {
  private cache: Promise<MensagemAutomatica[]> | null = null;

  constructor(
    private readonly repositorio: RepositorioMensagensAutomaticas,
    private readonly enviador: EnviadorMensagemAutomatica,
    private readonly opcoes: OpcoesMensagensAutomaticas,
  ) {}

  get envioBloqueado(): boolean {
    return this.opcoes.envioBloqueado;
  }

  private agora(): number {
    return (this.opcoes.relogio ?? Date.now)();
  }

  listar(): Promise<MensagemAutomatica[]> {
    if (!this.cache) {
      this.cache = this.repositorio.listar().catch((erro) => {
        this.cache = null;
        throw erro;
      });
    }
    return this.cache;
  }

  /**
   * Hoje (em Brasília) é feriado? Só consulta o calendário se alguma mensagem ativa depende
   * disso. Sem calendário ou com falha nele, segue como dia comum: o expediente vale.
   */
  async ehFeriadoAgora(mensagens?: MensagemAutomatica[], agora = this.agora()): Promise<boolean> {
    const lista = mensagens ?? await this.listar();
    const usa = lista.some((m) => m.ativa && m.quando.tipo === 'fora_expediente' && m.quando.feriadosSemAtendimento);
    if (!usa || !this.opcoes.feriados) return false;
    return this.opcoes.feriados.ehFeriado(momentoBrasilia(agora).data).catch((erro) => {
      console.warn('[Mensagens automáticas] Não foi possível consultar o calendário de feriados:', erro instanceof Error ? erro.message : erro);
      return false;
    });
  }

  private ler(entrada: unknown): DadosMensagemAutomatica {
    const { dados, erros } = lerMensagemAutomatica(entrada);
    if (!dados) throw new ErroChatWhatsApp(400, Object.values(erros)[0] ?? 'Confira os dados da mensagem.');
    return dados;
  }

  async criar(entrada: unknown, porNome: string | null): Promise<MensagemAutomatica> {
    const criada = await this.repositorio.criar(this.ler(entrada), porNome);
    this.cache = null;
    return criada;
  }

  async atualizar(id: string, entrada: unknown, porNome: string | null): Promise<MensagemAutomatica> {
    const atualizada = await this.repositorio.atualizar(id, this.ler(entrada), porNome);
    this.cache = null;
    if (!atualizada) throw new ErroChatWhatsApp(404, 'Esta mensagem automática foi excluída por outra pessoa. Atualize a lista.');
    return atualizada;
  }

  async excluir(id: string): Promise<void> {
    const excluida = await this.repositorio.excluir(id);
    this.cache = null;
    if (!excluida) throw new ErroChatWhatsApp(404, 'Esta mensagem automática já tinha sido excluída.');
  }

  /**
   * Chamado quando chega, em tempo real, uma mensagem nova do contato. Envia no máximo uma
   * automática: a que vale agora, se a equipe não respondeu a conversa há pouco e se o
   * contato não a recebeu dentro do intervalo dela.
   */
  async aoReceber(conversa: Pick<ConversaChatRegistro, 'id'>, mensagem: Pick<MensagemChatRegistro, 'deMim'>): Promise<ResultadoAvaliacao> {
    if (mensagem.deMim) return 'sem_regra';
    if (this.opcoes.envioBloqueado) return 'bloqueado';
    const agora = this.agora();
    const mensagens = await this.listar();
    const regra = escolherMensagemAutomatica(mensagens, agora, await this.ehFeriadoAgora(mensagens, agora));
    if (!regra) return 'sem_regra';
    const ultimaDaEquipe = await this.repositorio.ultimaMensagemDaEquipe(conversa.id);
    if (ultimaDaEquipe !== null && agora - ultimaDaEquipe < JANELA_RESPOSTA_EQUIPE_MS) return 'equipe_respondeu';
    const reservada = await this.repositorio.reservarEnvio(conversa.id, regra.id, agora, agora - regra.intervaloHoras * 3_600_000);
    if (!reservada) return 'ja_enviada';
    try {
      await this.enviador.enviarAutomatica(conversa.id, regra.texto, regra.nome);
      return 'enviada';
    } catch (erro) {
      await this.repositorio.liberarEnvio(conversa.id, regra.id, agora).catch(() => undefined);
      console.warn(`[Mensagens automáticas] Não foi possível enviar "${regra.nome}":`, erro instanceof Error ? erro.message : erro);
      return 'falhou';
    }
  }
}
