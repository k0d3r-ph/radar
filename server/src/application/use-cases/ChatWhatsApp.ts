import type { ArmazenamentoMidiaChat, FotoPerfilGuardada } from '../../domain/interfaces/ArmazenamentoMidiaChat.js';
import type { ConversorAudioVoz } from '../../domain/interfaces/ConversorAudioVoz.js';
import type {
  ConfirmacaoMensagemWhatsApp,
  EdicaoMensagemWhatsApp,
  IWhatsAppChat,
  OpcoesEnvioWhatsApp,
  ReacaoWhatsApp,
} from '../../domain/interfaces/IWhatsAppChat.js';
import type {
  AutorEnvioChat,
  ConversaChatRegistro,
  CursorMensagemChat,
  MensagemChatRegistro,
  MidiaGuardadaChat,
  RepositorioChatWhatsApp,
} from '../../domain/interfaces/RepositorioChatWhatsApp.js';
import {
  AUTOR_REACAO_NUMERO,
  DIAS_GUARDA_MIDIA,
  ErroChatWhatsApp,
  TAMANHO_MAXIMO_MENSAGEM_CHAT,
  TAMANHO_MAXIMO_MIDIA_ENVIO,
  TAMANHO_MAXIMO_MIDIA_RECEBIDA,
  VALIDADE_FOTO_PERFIL_MS,
  assinarMensagem,
  ehConversaIndividual,
  extensaoMidia,
  validarAnexoEnvio,
  normalizarTelefoneNovaConversa,
  validarDestinosEncaminhar,
  validarEmojiReacao,
  validarTextoEnvio,
  tipoImagemFotoPerfil,
  verificarAcaoDoAutor,
  type AnexoEnvio,
  type IndiceTelefonesClientes,
  type UsuarioRadarChat,
  type MensagemChatWhatsApp,
  type VinculoClienteChat,
} from '../../domain/whatsappChat.js';
import {
  MAXIMO_AUDIOS_TRANSCRITOS_RESUMO,
  interpretarRespostaResumo,
  linhaParaResumo,
  montarPromptResumo,
  validarIdsResumo,
  validarOpcoesTabulacao,
  type ResultadoResumoAtendimento,
} from '../../domain/resumoAtendimentoChat.js';

/** Nome do contato no resumo: cadastro do cliente, nome da equipe, usuário do Radar, WhatsApp ou telefone. */
function nomeContatoResumo(conversa: ConversaChat): string {
  return conversa.vinculos[0]?.contatoNome
    || conversa.nomePersonalizado
    || conversa.usuarioRadar?.nome
    || conversa.nomeContato
    || (conversa.telefone ? `+${conversa.telefone}` : 'Contato');
}

/** Conversa como a tela recebe: com os clientes vinculados pelo telefone. */
export interface ConversaChat extends ConversaChatRegistro {
  vinculos: VinculoClienteChat[];
  /** Usuário do Radar com este telefone no cadastro, ou `null`. */
  usuarioRadar: UsuarioRadarChat | null;
}

export type EventoChat =
  | { tipo: 'mensagem'; conversa: ConversaChat; mensagem: MensagemChatRegistro }
  | { tipo: 'conversa'; conversa: ConversaChat }
  | { tipo: 'conversa-excluida'; conversaId: string }
  | { tipo: 'plantao'; plantonistas: string[] };

/** Mensagem nova de um contato, para avisar só quem está de plantão. */
export interface NotificacaoChat {
  uids: string[];
  conversa: ConversaChat;
  mensagem: MensagemChatRegistro;
}

export interface ProvedorIndiceClientes {
  obter(opcoes?: { recarregar?: boolean }): Promise<IndiceTelefonesClientes>;
}

/** IA usada no chat (Gemini em produção; falsa nos testes). */
export interface IaChat {
  /** Texto falado no áudio, em português. */
  transcreverAudio(audio: { dados: Buffer; mime: string }): Promise<string>;
  gerarTexto(prompt: string): Promise<string>;
}

/** Resumo de mensagens selecionadas, com a tabulação sugerida e o período coberto. */
export interface ResumoAtendimentoChat extends ResultadoResumoAtendimento {
  mensagens: number;
  /** Áudios que não puderam ser transcritos (entraram no resumo sem o conteúdo). */
  audiosSemTranscricao: number;
  inicioEm: number;
  fimEm: number;
}

/** Tamanho máximo do áudio enviado para transcrição (a IA recebe o arquivo inteiro). */
export const TAMANHO_MAXIMO_AUDIO_TRANSCRICAO = 15 * 1024 * 1024;

export interface OpcoesChatWhatsApp {
  /**
   * Grava só conversas com telefones cadastrados em clientes. Usado no ambiente local
   * conectado a um número pessoal, para não guardar conversas particulares.
   */
  somenteClientes: boolean;
  /** Pausa entre consultas de foto de perfil ao WhatsApp (padrão: 300 ms). */
  intervaloFotosMs?: number;
}

export const LIMITE_CONVERSAS_LISTA = 300;
export const LIMITE_MENSAGENS_PAGINA = 50;
/** `enviado_por_uid` das mensagens automáticas (não é um usuário do Radar). */
export const UID_MENSAGEM_AUTOMATICA = 'radar-mensagem-automatica';
/** Nome dado pela equipe a um contato (mesmo limite visual da lista). */
export const TAMANHO_MAXIMO_NOME_CONVERSA = 60;
/** Espera antes de cada tentativa de recuperação após conectar (multiplicada pela tentativa). */
const ESPERA_RECUPERACAO_MS = 20_000;
const TENTATIVAS_RECUPERACAO = 3;
const UM_DIA_MS = 24 * 60 * 60 * 1000;
/** De quanto em quanto tempo procura arquivos vencidos para apagar. */
const INTERVALO_LIMPEZA_MIDIA_MS = 12 * 60 * 60 * 1000;
/**
 * A confirmação de envio pode chegar antes de a mensagem ser gravada (os dois eventos do
 * WhatsApp correm em paralelo): tenta de novo uma vez depois dessa espera.
 */
const ESPERA_CONFIRMACAO_SEM_MENSAGEM_MS = 3_000;
/**
 * A recuperação após conectar só baixa sozinha a mídia desses últimos dias. A antiga costuma
 * não estar mais nos servidores do WhatsApp e cada tentativa prende a fila até o tempo
 * limite, atrasando os arquivos novos; ela fica para quando alguém pedir na conversa.
 */
const JANELA_DOWNLOAD_RECUPERACAO_MS = 3 * 24 * 60 * 60 * 1000;
/**
 * O WhatsApp não devolve a mensagem criada ao encaminhar: ela chega depois pelo evento de
 * mensagem nova. Quem encaminhou fica guardado por esse tempo para ser ligado a ela.
 */
const ESPERA_AUTOR_ENCAMINHAMENTO_MS = 60_000;

/** Resultado do encaminhamento por conversa de destino. */
export interface ResultadoEncaminhamento {
  encaminhadas: string[];
  falhas: { conversaId: string; erro: string }[];
}

/**
 * Foto de perfil para a tela. `conferida: false` quando não deu para consultar o WhatsApp
 * agora (desconectado ou falha): a tela recebe a foto guardada, se houver, sem guardar em cache.
 */
export interface FotoPerfilChat {
  foto: { dados: Buffer; mime: string } | null;
  conferida: boolean;
}

function fotoValida(dados: Buffer | null): FotoPerfilChat['foto'] {
  const mime = dados ? tipoImagemFotoPerfil(dados) : null;
  return dados && mime ? { dados, mime } : null;
}

/** Arquivo pronto para a tela baixar. */
export interface ArquivoChat {
  dados: Buffer;
  mime: string;
  nome: string | null;
}

/**
 * Chat de WhatsApp do Radar: grava o que chega e sai pelo número conectado, lista as
 * conversas com o cliente vinculado e envia respostas registrando quem enviou.
 */
export class ChatWhatsApp {
  private readonly ouvintes: ((evento: EventoChat) => void)[] = [];
  private readonly ouvintesNotificacao: ((notificacao: NotificacaoChat) => void)[] = [];
  /** Mensagem nova do contato em tempo real (ex.: mensagens automáticas). */
  private readonly ouvintesRecebida: ((conversa: ConversaChat, mensagem: MensagemChatRegistro) => Promise<unknown> | void)[] = [];
  /** Plantonistas em memória: só este processo muda a lista, então basta ler uma vez. */
  private plantonistas: Promise<string[]> | null = null;
  /** Downloads de arquivos em fila: um por vez, para não pesar no Chromium do bot. */
  private filaDownloads: Promise<unknown> = Promise.resolve();
  /** Download em andamento por mensagem: a fila e um pedido da tela não baixam o mesmo arquivo duas vezes. */
  private readonly downloadsEmAndamento = new Map<string, Promise<MidiaGuardadaChat | null>>();
  /** Consultas de foto de perfil: uma por vez, com pausa entre elas, para não sobrecarregar o número. */
  private filaFotos: Promise<unknown> = Promise.resolve();
  private readonly fotosEmAndamento = new Map<string, Promise<FotoPerfilGuardada | null>>();
  /** Quem encaminhou para cada conversa, esperando a mensagem encaminhada chegar (em ordem). */
  private readonly encaminhamentosPendentes = new Map<string, { autor: AutorEnvioChat; ate: number }[]>();

  constructor(
    private readonly repositorio: RepositorioChatWhatsApp,
    private readonly whatsapp: IWhatsAppChat,
    private readonly indice: ProvedorIndiceClientes,
    private readonly armazenamento: ArmazenamentoMidiaChat,
    private readonly opcoes: OpcoesChatWhatsApp,
    private readonly ia: IaChat | null = null,
    /** Sem conversor, a gravação de voz é recusada com aviso (o resto do chat funciona). */
    private readonly conversorVoz: ConversorAudioVoz | null = null,
  ) {}

  /** Transcrições em andamento: dois cliques (ou duas telas) no mesmo áudio usam a mesma chamada. */
  private readonly transcricoesEmAndamento = new Map<string, Promise<MensagemChatRegistro>>();

  private exigirIa(): IaChat {
    if (!this.ia) throw new ErroChatWhatsApp(503, 'A IA não está configurada no servidor. Avise o administrador do Radar.');
    return this.ia;
  }

  /**
   * Transcreve um áudio pela IA e guarda o texto (só na primeira vez; depois devolve o
   * guardado). As telas recebem a mensagem com a transcrição.
   */
  async transcreverAudio(mensagemId: string): Promise<MensagemChatRegistro> {
    const ia = this.exigirIa();
    // Registrado antes de qualquer espera: um segundo pedido simultâneo reaproveita este.
    const emAndamento = this.transcricoesEmAndamento.get(mensagemId);
    if (emAndamento) return emAndamento;
    const transcricao = this.executarTranscricao(mensagemId, ia).finally(() => {
      this.transcricoesEmAndamento.delete(mensagemId);
    });
    this.transcricoesEmAndamento.set(mensagemId, transcricao);
    return transcricao;
  }

  private async executarTranscricao(mensagemId: string, ia: IaChat): Promise<MensagemChatRegistro> {
    const mensagem = await this.repositorio.obterMensagem(mensagemId);
    if (!mensagem) throw new ErroChatWhatsApp(404, 'Mensagem não encontrada. Atualize a conversa.');
    await this.conversaExistente(mensagem.conversaId);
    if (mensagem.tipo !== 'audio') throw new ErroChatWhatsApp(400, 'Só mensagens de áudio podem ser transcritas.');
    if (mensagem.transcricao) return mensagem;
    const arquivo = await this.obterArquivo(mensagemId);
    if (arquivo.dados.length > TAMANHO_MAXIMO_AUDIO_TRANSCRICAO) {
      throw new ErroChatWhatsApp(413, 'O áudio é longo demais para transcrever. Ouça pelo player.');
    }
    const texto = (await ia.transcreverAudio({ dados: arquivo.dados, mime: arquivo.mime })).trim();
    if (!texto) throw new ErroChatWhatsApp(503, 'A IA não devolveu a transcrição. Tente de novo.');
    const salva = await this.repositorio.salvarTranscricao(mensagemId, texto.slice(0, 20_000));
    if (!salva) throw new ErroChatWhatsApp(404, 'A mensagem não existe mais. Atualize a conversa.');
    await this.avisarMensagem(salva).catch((erro) => {
      console.warn('[Chat WhatsApp] Não foi possível avisar as telas da transcrição:', erro);
    });
    return salva;
  }

  /**
   * Resume as mensagens selecionadas de uma conversa com a IA, no formato do SSX Desk, e
   * sugere o tipo e os assuntos da ocorrência a partir das listas da tela. Áudios ainda
   * não transcritos são transcritos antes (até um limite por resumo).
   */
  async resumirAtendimento(conversaId: string, idsBrutos: unknown, opcoesBrutas: unknown): Promise<ResumoAtendimentoChat> {
    const ia = this.exigirIa();
    const ids = validarIdsResumo(idsBrutos);
    const opcoes = validarOpcoesTabulacao(opcoesBrutas);
    const conversa = await this.conversaExistente(conversaId);
    const mensagens = await this.repositorio.listarMensagensPorIds(conversaId, ids);
    if (mensagens.length === 0) {
      throw new ErroChatWhatsApp(404, 'As mensagens selecionadas não estão mais na conversa. Atualize e selecione de novo.');
    }
    let transcritos = 0;
    let audiosSemTranscricao = 0;
    for (let i = 0; i < mensagens.length; i++) {
      const mensagem = mensagens[i];
      if (mensagem.tipo !== 'audio' || mensagem.transcricao) continue;
      if (transcritos >= MAXIMO_AUDIOS_TRANSCRITOS_RESUMO) {
        audiosSemTranscricao++;
        continue;
      }
      transcritos++;
      try {
        mensagens[i] = await this.transcreverAudio(mensagem.id);
      } catch (erro) {
        audiosSemTranscricao++;
        console.warn('[Chat WhatsApp] Áudio sem transcrição no resumo:', erro instanceof Error ? erro.message : erro);
      }
    }
    const nomeContato = nomeContatoResumo(conversa);
    const empresa = conversa.vinculos[0]?.nomeEmpresa ?? null;
    const prompt = montarPromptResumo({
      empresa,
      nomeContato,
      linhas: mensagens.map((m) => linhaParaResumo(m, nomeContato)),
      opcoes,
    });
    const resultado = interpretarRespostaResumo(await ia.gerarTexto(prompt), opcoes);
    return {
      ...resultado,
      mensagens: mensagens.length,
      audiosSemTranscricao,
      inicioEm: mensagens[0].enviadaEm,
      fimEm: mensagens[mensagens.length - 1].enviadaEm,
    };
  }

  /** Liga o chat aos eventos do WhatsApp. Chamar uma vez, na inicialização do processo. */
  iniciar(): void {
    this.whatsapp.onMensagem((mensagem) => {
      this.registrarEmTempoReal(mensagem).catch((erro) => {
        console.error('[Chat WhatsApp] Falha ao gravar mensagem:', erro);
      });
    });
    this.whatsapp.onConfirmacao((confirmacao) => {
      this.registrarConfirmacao(confirmacao).catch((erro) => {
        console.error('[Chat WhatsApp] Falha ao gravar a confirmação de entrega:', erro);
      });
    });
    this.whatsapp.onEdicao((edicao) => {
      this.registrarEdicao(edicao).catch((erro) => {
        console.error('[Chat WhatsApp] Falha ao gravar a edição da mensagem:', erro);
      });
    });
    this.whatsapp.onReacao((reacao) => {
      this.registrarReacao(reacao).catch((erro) => {
        console.error('[Chat WhatsApp] Falha ao gravar a reação:', erro);
      });
    });
    this.whatsapp.onApagada((mensagemId) => {
      this.registrarApagada(mensagemId).catch((erro) => {
        console.error('[Chat WhatsApp] Falha ao marcar a mensagem como apagada:', erro);
      });
    });
    // Logo após conectar o WhatsApp Web ainda sincroniza as conversas: espera e tenta de novo se falhar.
    this.whatsapp.onConectado(() => {
      const tentar = (tentativa: number) => {
        setTimeout(() => {
          this.recuperarRecentes().catch((erro) => {
            if (tentativa < TENTATIVAS_RECUPERACAO) {
              tentar(tentativa + 1);
            } else {
              console.error('[Chat WhatsApp] Falha ao recuperar mensagens recentes:', erro);
            }
          });
        }, ESPERA_RECUPERACAO_MS * tentativa);
      };
      tentar(1);
    });
    // Apaga os arquivos com mais de DIAS_GUARDA_MIDIA dias: ao iniciar e a cada 12 horas.
    const limpar = () => {
      this.apagarMidiasVencidas().catch((erro) => {
        console.error('[Chat WhatsApp] Falha ao apagar arquivos vencidos:', erro);
      });
    };
    limpar();
    setInterval(limpar, INTERVALO_LIMPEZA_MIDIA_MS).unref();
  }

  aoMudar(ouvinte: (evento: EventoChat) => void): void {
    this.ouvintes.push(ouvinte);
  }

  /** Avisos de mensagem nova para quem está de plantão (o socket entrega só a essas pessoas). */
  aoNotificar(ouvinte: (notificacao: NotificacaoChat) => void): void {
    this.ouvintesNotificacao.push(ouvinte);
  }

  /** Mensagem nova do contato, em tempo real (a recuperação após queda não chama). */
  aoReceberDoContato(ouvinte: (conversa: ConversaChat, mensagem: MensagemChatRegistro) => Promise<unknown> | void): void {
    this.ouvintesRecebida.push(ouvinte);
  }

  listarPlantonistas(): Promise<string[]> {
    if (!this.plantonistas) {
      this.plantonistas = this.repositorio.listarPlantonistas().catch((erro) => {
        this.plantonistas = null;
        throw erro;
      });
    }
    return this.plantonistas;
  }

  /**
   * Põe ou tira alguém do plantão. Qualquer pessoa com acesso ao chat pode mudar (o plantão
   * é da equipe); quem está na lista é validado pela rota. Todas as telas recebem a lista nova.
   */
  async definirPlantonista(uid: string, ativo: boolean, autor: AutorEnvioChat): Promise<string[]> {
    await this.repositorio.definirPlantonista(uid, ativo, autor.nome);
    this.plantonistas = this.repositorio.listarPlantonistas();
    const lista = await this.plantonistas;
    this.emitir({ tipo: 'plantao', plantonistas: lista });
    return lista;
  }

  private async notificar(conversa: ConversaChat, mensagem: MensagemChatRegistro): Promise<void> {
    if (this.ouvintesNotificacao.length === 0) return;
    const uids = await this.listarPlantonistas();
    if (uids.length === 0) return;
    for (const ouvinte of this.ouvintesNotificacao) {
      try { ouvinte({ uids, conversa, mensagem }); } catch (erro) { console.error('[Chat WhatsApp] Erro ao avisar o plantão:', erro); }
    }
  }

  private emitir(evento: EventoChat): void {
    for (const ouvinte of this.ouvintes) {
      try { ouvinte(evento); } catch (erro) { console.error('[Chat WhatsApp] Erro ao avisar a tela:', erro); }
    }
  }

  private decorar(conversa: ConversaChatRegistro, indice: IndiceTelefonesClientes): ConversaChat {
    return { ...conversa, vinculos: indice.vinculos(conversa.telefone), usuarioRadar: indice.usuario(conversa.telefone) };
  }

  /** Mensagem do evento do WhatsApp: a encaminhada pelo Radar ganha o autor de quem encaminhou. */
  async registrarEmTempoReal(mensagem: MensagemChatWhatsApp): Promise<'ignorada' | 'nova' | 'existente'> {
    const autor = mensagem.deMim && mensagem.encaminhada ? this.retirarAutorEncaminhamento(mensagem.conversaId) : undefined;
    return this.registrar(mensagem, { contarNaoLida: true, autor });
  }

  private retirarAutorEncaminhamento(conversaId: string): AutorEnvioChat | undefined {
    const fila = this.encaminhamentosPendentes.get(conversaId);
    if (!fila) return undefined;
    const agora = Date.now();
    while (fila.length > 0 && fila[0].ate < agora) fila.shift();
    const proximo = fila.shift();
    if (fila.length === 0) this.encaminhamentosPendentes.delete(conversaId);
    return proximo?.autor;
  }

  /** Grava a mensagem e avisa as telas. */
  async registrar(
    mensagem: MensagemChatWhatsApp,
    opcoes: { contarNaoLida: boolean; autor?: AutorEnvioChat; avisar?: boolean; baixarArquivo?: boolean },
  ): Promise<'ignorada' | 'nova' | 'existente'> {
    if (!ehConversaIndividual(mensagem.conversaId)) return 'ignorada';
    // Apagada para todos enquanto o processo estava fora: só marca a que já estava gravada.
    if (mensagem.apagada) {
      const apagada = await this.repositorio.marcarApagada(mensagem.id, Date.now());
      if (apagada && opcoes.avisar !== false) await this.avisarMensagem(apagada);
      return apagada ? 'existente' : 'ignorada';
    }
    const indice = await this.indice.obter();
    if (this.opcoes.somenteClientes && indice.vinculos(mensagem.telefone).length === 0) return 'ignorada';

    const resultado = await this.repositorio.registrarMensagem(mensagem, opcoes);
    if (!resultado) return 'ignorada';
    // Reenvio já gravado só é avisado quando completa o autor (resposta do envio pelo Radar).
    if ((resultado.nova || opcoes.autor) && opcoes.avisar !== false) {
      const conversa = this.decorar(resultado.conversa, indice);
      this.emitir({ tipo: 'mensagem', conversa, mensagem: resultado.mensagem });
      // Só mensagem nova do contato, em tempo real (a recuperação após queda não avisa).
      if (resultado.nova && !resultado.mensagem.deMim) {
        this.notificar(conversa, resultado.mensagem).catch((erro) => {
          console.warn('[Chat WhatsApp] Não foi possível avisar o plantão:', erro);
        });
        if (opcoes.contarNaoLida) {
          for (const ouvinte of this.ouvintesRecebida) {
            Promise.resolve()
              .then(() => ouvinte(conversa, resultado.mensagem))
              .catch((erro) => console.warn('[Chat WhatsApp] Erro ao tratar mensagem recebida:', erro));
          }
        }
      }
    }
    if (resultado.nova && resultado.mensagem.midia?.status === 'pendente' && opcoes.baixarArquivo !== false) {
      this.agendarDownload(resultado.mensagem.id);
    }
    return resultado.nova ? 'nova' : 'existente';
  }

  /**
   * Avança o status de entrega (✓, ✓✓, lida) e avisa as telas. Sem a mensagem gravada
   * ainda, tenta de novo uma vez; se continuar sem ela, a recuperação corrige depois.
   */
  async registrarConfirmacao(
    { mensagemId, ack }: ConfirmacaoMensagemWhatsApp,
    esperaSemMensagemMs = ESPERA_CONFIRMACAO_SEM_MENSAGEM_MS,
  ): Promise<MensagemChatRegistro | null> {
    let atualizada = await this.repositorio.atualizarAck(mensagemId, ack);
    if (!atualizada && esperaSemMensagemMs > 0 && !(await this.repositorio.obterMensagem(mensagemId))) {
      await new Promise((resolve) => setTimeout(resolve, esperaSemMensagemMs));
      atualizada = await this.repositorio.atualizarAck(mensagemId, ack);
    }
    if (atualizada) await this.avisarMensagem(atualizada);
    return atualizada;
  }

  /** Texto editado no WhatsApp (pelo contato, pelo celular ou pelo Radar). */
  async registrarEdicao({ mensagemId, texto, editadaEm }: EdicaoMensagemWhatsApp): Promise<MensagemChatRegistro | null> {
    const atualizada = await this.repositorio.registrarEdicao(mensagemId, texto, editadaEm);
    if (atualizada) await this.avisarMensagem(atualizada);
    return atualizada;
  }

  /**
   * Abre uma conversa com um número que ainda não falou com o Radar (ou devolve a que já
   * existe). O WhatsApp confirma se o número tem conta; a primeira mensagem sai pelo envio
   * normal. No modo "só clientes", o número precisa estar no cadastro de um cliente.
   */
  async iniciarConversa(telefone: unknown, nomeContato: unknown): Promise<ConversaChat> {
    const numero = normalizarTelefoneNovaConversa(telefone);
    const indice = await this.indice.obter();
    if (this.opcoes.somenteClientes && indice.vinculos(numero).length === 0) {
      throw new ErroChatWhatsApp(403, 'Neste ambiente só dá para conversar com números cadastrados em clientes.');
    }
    this.exigirConectado();
    const resolvido = await this.whatsapp.resolverNumero(numero);
    if (!resolvido) {
      throw new ErroChatWhatsApp(404, 'Este número não tem WhatsApp. Confira o DDD e os dígitos.');
    }
    const nome = typeof nomeContato === 'string' && nomeContato.trim() ? nomeContato.trim().slice(0, 120) : null;
    const conversa = await this.repositorio.criarConversa(resolvido.conversaId, resolvido.telefone ?? numero, nome);
    const decorada = this.decorar(conversa, indice);
    this.emitir({ tipo: 'conversa', conversa: decorada });
    return decorada;
  }

  /** Reação feita, trocada ou tirada no WhatsApp (pelo contato ou pelo número). */
  async registrarReacao(reacao: ReacaoWhatsApp): Promise<MensagemChatRegistro | null> {
    const atualizada = await this.repositorio.registrarReacao(reacao);
    if (atualizada) await this.avisarMensagem(atualizada);
    return atualizada;
  }

  /**
   * Reage pelo número do Radar (emoji vazio tira a reação). O número tem uma reação só por
   * mensagem: qualquer pessoa da equipe troca ou tira, e o Radar guarda quem foi.
   */
  async reagir(mensagemId: string, emoji: unknown, autor: AutorEnvioChat): Promise<MensagemChatRegistro> {
    const valor = validarEmojiReacao(emoji);
    const mensagem = await this.mensagemExistente(mensagemId);
    if (mensagem.apagadaEm !== null) throw new ErroChatWhatsApp(400, 'Não dá para reagir a uma mensagem apagada.');
    this.exigirConectado();
    await this.whatsapp.reagir(mensagemId, valor);
    const atualizada = await this.repositorio.registrarReacao({
      mensagemId, autor: AUTOR_REACAO_NUMERO, emoji: valor, reagidaEm: Date.now(), por: autor,
    });
    if (atualizada) await this.avisarMensagem(atualizada);
    return atualizada ?? (await this.mensagemExistente(mensagemId));
  }

  /** Apagada para todos: o texto continua guardado e a tela mostra a marca. */
  async registrarApagada(mensagemId: string): Promise<MensagemChatRegistro | null> {
    const atualizada = await this.repositorio.marcarApagada(mensagemId, Date.now());
    if (atualizada) await this.avisarMensagem(atualizada);
    return atualizada;
  }

  private agendarDownload(mensagemId: string): void {
    this.filaDownloads = this.filaDownloads
      .then(() => this.baixarMidia(mensagemId))
      .catch((erro) => console.warn('[Chat WhatsApp] Falha ao baixar arquivo:', erro));
  }

  /** Espera os downloads em andamento (usado nos testes). */
  aguardarDownloads(): Promise<unknown> {
    return this.filaDownloads;
  }

  /**
   * Baixa e guarda o arquivo da mensagem. Sem efeito se já estiver guardado, grande demais
   * ou vencido; com o WhatsApp desconectado, fica pendente para a próxima tentativa.
   */
  baixarMidia(mensagemId: string): Promise<MidiaGuardadaChat | null> {
    const emAndamento = this.downloadsEmAndamento.get(mensagemId);
    if (emAndamento) return emAndamento;
    const download = this.executarDownload(mensagemId).finally(() => {
      this.downloadsEmAndamento.delete(mensagemId);
    });
    this.downloadsEmAndamento.set(mensagemId, download);
    return download;
  }

  private async executarDownload(mensagemId: string): Promise<MidiaGuardadaChat | null> {
    const atual = await this.repositorio.obterMidia(mensagemId);
    if (!atual || (atual.status !== 'pendente' && atual.status !== 'indisponivel')) return atual;
    if (!this.whatsapp.estaConectado()) return atual;

    let arquivo = null;
    try {
      arquivo = await this.whatsapp.baixarMidia(mensagemId);
    } catch (erro) {
      const motivo = erro instanceof Error ? erro.message : String(erro);
      console.warn(`[Chat WhatsApp] O WhatsApp não entregou o arquivo da mensagem ${mensagemId}: ${motivo}`);
    }
    let atualizada: MensagemChatRegistro | null;
    if (!arquivo || arquivo.dados.length === 0) {
      atualizada = await this.repositorio.atualizarMidia(mensagemId, { status: 'indisponivel' });
    } else if (arquivo.dados.length > TAMANHO_MAXIMO_MIDIA_RECEBIDA) {
      atualizada = await this.repositorio.atualizarMidia(mensagemId, { status: 'grande', tamanho: arquivo.dados.length });
    } else {
      const mime = arquivo.mime || atual.mime;
      const nome = arquivo.nome || atual.nome;
      const guardado = await this.armazenamento.salvar(mensagemId, arquivo.dados, extensaoMidia(mime, nome));
      atualizada = await this.repositorio.atualizarMidia(mensagemId, {
        status: 'disponivel', arquivo: guardado, mime, nome, tamanho: arquivo.dados.length,
      });
      // A mensagem sumiu durante o download (conversa excluída): o arquivo não fica órfão no disco.
      if (!atualizada) await this.armazenamento.remover(guardado).catch(() => undefined);
    }
    if (atualizada) await this.avisarMensagem(atualizada);
    return this.repositorio.obterMidia(mensagemId);
  }

  /** Grava o que o Radar acabou de enviar. Só falha se a conversa foi excluída durante o envio. */
  private async registrarEnviada(enviada: MensagemChatWhatsApp, autor: AutorEnvioChat) {
    const resultado = await this.repositorio.registrarMensagem(enviada, { contarNaoLida: false, autor });
    if (!resultado) {
      throw new ErroChatWhatsApp(410, 'A mensagem foi enviada, mas a conversa foi excluída do Radar ao mesmo tempo. Abra a conversa de novo.');
    }
    return resultado;
  }

  /**
   * Exclui a conversa só do Radar (no celular ela continua): mensagens, reações e arquivos
   * guardados. Se o contato escrever de novo, ela volta só com as mensagens novas.
   */
  async excluirConversa(conversaId: string): Promise<void> {
    await this.conversaExistente(conversaId);
    const excluida = await this.repositorio.excluirConversa(conversaId);
    if (!excluida) throw new ErroChatWhatsApp(404, 'Conversa não encontrada. Atualize a lista de conversas.');
    for (const arquivo of excluida.arquivos) {
      await this.armazenamento.remover(arquivo).catch((erro) => {
        console.warn('[Chat WhatsApp] Não foi possível apagar um arquivo da conversa excluída:', erro);
      });
    }
    this.emitir({ tipo: 'conversa-excluida', conversaId });
  }

  /** Avisa as telas de uma mensagem alterada (ex.: o arquivo ficou pronto). */
  private async avisarMensagem(mensagem: MensagemChatRegistro): Promise<void> {
    const [conversa, indice] = await Promise.all([
      this.repositorio.obterConversa(mensagem.conversaId),
      this.indice.obter(),
    ]);
    if (!conversa) return;
    const decorada = this.decorar(conversa, indice);
    if (this.opcoes.somenteClientes && decorada.vinculos.length === 0) return;
    this.emitir({ tipo: 'mensagem', conversa: decorada, mensagem });
  }

  /**
   * Arquivo para a tela. Se ainda não foi guardado (download pendente ou que falhou),
   * tenta baixar na hora.
   */
  async obterArquivo(mensagemId: string): Promise<ArquivoChat> {
    const midia = await this.repositorio.obterMidia(mensagemId);
    if (!midia) throw new ErroChatWhatsApp(404, 'Arquivo não encontrado. Atualize a conversa.');
    await this.conversaExistente(midia.conversaId);
    if (midia.status === 'grande') {
      throw new ErroChatWhatsApp(410, 'O arquivo é grande demais para o Radar. Abra no celular para ver.');
    }
    if (midia.status === 'expirada') {
      throw new ErroChatWhatsApp(410, `O arquivo foi apagado do Radar depois de ${DIAS_GUARDA_MIDIA} dias. Abra no celular para ver.`);
    }
    if (midia.status === 'disponivel' && midia.arquivo) {
      const dados = await this.armazenamento.ler(midia.arquivo);
      if (dados) return { dados, mime: midia.mime || 'application/octet-stream', nome: midia.nome };
      // O arquivo sumiu do disco: volta a buscar no WhatsApp.
      await this.repositorio.atualizarMidia(mensagemId, { status: 'indisponivel', arquivo: null });
    }
    if (!this.whatsapp.estaConectado()) {
      throw new ErroChatWhatsApp(503, 'O arquivo ainda não foi baixado e o WhatsApp está desconectado. Tente de novo quando reconectar.');
    }
    const baixada = await this.baixarMidia(mensagemId);
    if (baixada?.status === 'disponivel' && baixada.arquivo) {
      const dados = await this.armazenamento.ler(baixada.arquivo);
      if (dados) return { dados, mime: baixada.mime || 'application/octet-stream', nome: baixada.nome };
    }
    if (baixada?.status === 'grande') {
      throw new ErroChatWhatsApp(410, 'O arquivo é grande demais para o Radar. Abra no celular para ver.');
    }
    throw new ErroChatWhatsApp(410, 'O WhatsApp não entregou este arquivo. Abra no celular para ver.');
  }

  /**
   * Foto de perfil do contato. A guardada vale por 24 h; depois disso (ou na primeira vez)
   * o WhatsApp é consultado, uma conversa por vez. Sem conexão, vale a guardada.
   */
  async obterFotoPerfil(conversaId: string, agora = Date.now()): Promise<FotoPerfilChat> {
    await this.conversaExistente(conversaId);
    const guardada = await this.armazenamento.lerFotoPerfil(conversaId);
    if (guardada && agora - guardada.conferidaEm < VALIDADE_FOTO_PERFIL_MS) {
      return { foto: fotoValida(guardada.dados), conferida: true };
    }
    const consultada = this.whatsapp.estaConectado() ? await this.consultarFotoPerfil(conversaId, agora) : null;
    if (consultada) return { foto: fotoValida(consultada.dados), conferida: true };
    return { foto: fotoValida(guardada?.dados ?? null), conferida: false };
  }

  private consultarFotoPerfil(conversaId: string, agora: number): Promise<FotoPerfilGuardada | null> {
    const emAndamento = this.fotosEmAndamento.get(conversaId);
    if (emAndamento) return emAndamento;
    const consulta = this.filaFotos.then(() => this.executarConsultaFoto(conversaId, agora));
    const intervalo = this.opcoes.intervaloFotosMs ?? 300;
    const pausa = () => new Promise<void>((resolve) => setTimeout(resolve, intervalo));
    this.filaFotos = consulta.then(pausa, pausa);
    const final = consulta.finally(() => this.fotosEmAndamento.delete(conversaId));
    this.fotosEmAndamento.set(conversaId, final);
    return final;
  }

  /** `null` quando não deu para consultar (tenta de novo no próximo pedido). */
  private async executarConsultaFoto(conversaId: string, agora: number): Promise<FotoPerfilGuardada | null> {
    // Outro pedido pode ter guardado a foto enquanto este esperava na fila.
    const guardada = await this.armazenamento.lerFotoPerfil(conversaId);
    if (guardada && guardada.conferidaEm >= agora) return guardada;
    if (!this.whatsapp.estaConectado()) return null;
    try {
      const recebida = await this.whatsapp.baixarFotoPerfil(conversaId);
      // Conteúdo que não é imagem conta como "sem foto" até a próxima consulta.
      const dados = recebida && tipoImagemFotoPerfil(recebida) ? recebida : null;
      await this.armazenamento.salvarFotoPerfil(conversaId, dados);
      return { dados, conferidaEm: Date.now() };
    } catch (erro) {
      const motivo = erro instanceof Error ? erro.message : String(erro);
      console.warn(`[Chat WhatsApp] Não foi possível consultar a foto de ${conversaId}: ${motivo}`);
      return null;
    }
  }

  /** Apaga os arquivos guardados há mais de DIAS_GUARDA_MIDIA dias; a mensagem continua no histórico. */
  async apagarMidiasVencidas(agora = Date.now()): Promise<number> {
    const limite = agora - DIAS_GUARDA_MIDIA * UM_DIA_MS;
    let apagadas = 0;
    for (;;) {
      const vencidas = await this.repositorio.listarMidiasVencidas(limite, 200);
      if (vencidas.length === 0) break;
      for (const midia of vencidas) {
        if (midia.arquivo) await this.armazenamento.remover(midia.arquivo);
        await this.repositorio.atualizarMidia(midia.mensagemId, { status: 'expirada', arquivo: null });
        apagadas++;
      }
    }
    if (apagadas > 0) console.log(`[Chat WhatsApp] ${apagadas} arquivo(s) com mais de ${DIAS_GUARDA_MIDIA} dias apagado(s).`);
    return apagadas;
  }

  async listarConversas(opcoes: { recarregarVinculos?: boolean } = {}): Promise<ConversaChat[]> {
    const [indice, conversas] = await Promise.all([
      this.indice.obter({ recarregar: opcoes.recarregarVinculos }),
      this.repositorio.listarConversas(LIMITE_CONVERSAS_LISTA),
    ]);
    const lista = conversas.map((c) => this.decorar(c, indice));
    return this.opcoes.somenteClientes ? lista.filter((c) => c.vinculos.length > 0) : lista;
  }

  private async conversaExistente(id: string): Promise<ConversaChat> {
    const [conversa, indice] = await Promise.all([this.repositorio.obterConversa(id), this.indice.obter()]);
    if (!conversa) throw new ErroChatWhatsApp(404, 'Conversa não encontrada. Atualize a lista de conversas.');
    const decorada = this.decorar(conversa, indice);
    if (this.opcoes.somenteClientes && decorada.vinculos.length === 0) {
      throw new ErroChatWhatsApp(404, 'Conversa não encontrada. Atualize a lista de conversas.');
    }
    return decorada;
  }

  async listarMensagens(conversaId: string, antes?: CursorMensagemChat): Promise<MensagemChatRegistro[]> {
    await this.conversaExistente(conversaId);
    return this.repositorio.listarMensagens(conversaId, LIMITE_MENSAGENS_PAGINA, antes);
  }

  private exigirConectado(): void {
    if (!this.whatsapp.estaConectado()) {
      throw new ErroChatWhatsApp(503, 'O WhatsApp está desconectado. Conecte o número na tela WhatsApp e tente de novo.');
    }
  }

  /** A mensagem respondida precisa ser da mesma conversa. */
  private async mensagemCitada(conversaId: string, citadaId: unknown): Promise<MensagemChatRegistro | null> {
    if (citadaId === undefined || citadaId === null || citadaId === '') return null;
    const citada = typeof citadaId === 'string' ? await this.repositorio.obterMensagem(citadaId) : null;
    if (!citada || citada.conversaId !== conversaId) {
      throw new ErroChatWhatsApp(400, 'A mensagem respondida não foi encontrada nesta conversa. Cancele a resposta e tente de novo.');
    }
    return citada;
  }

  /** A citação da resposta enviada vem do que o Radar já tem gravado (mais completo que o WhatsApp). */
  private comCitacao(enviada: MensagemChatWhatsApp, citada: MensagemChatRegistro | null): MensagemChatWhatsApp {
    if (!citada) return enviada;
    return {
      ...enviada,
      citacao: { id: citada.id, idCurto: null, tipo: citada.tipo, texto: citada.texto, deMim: citada.deMim },
    };
  }

  /** Mensagem gravada de uma conversa que a pessoa pode ver. */
  private async mensagemExistente(mensagemId: string): Promise<MensagemChatRegistro> {
    const mensagem = await this.repositorio.obterMensagem(mensagemId);
    if (!mensagem) throw new ErroChatWhatsApp(404, 'Mensagem não encontrada. Atualize a conversa.');
    await this.conversaExistente(mensagem.conversaId);
    return mensagem;
  }

  async enviar(conversaId: string, texto: unknown, autor: AutorEnvioChat, citadaId?: unknown): Promise<MensagemChatRegistro> {
    const conteudo = validarTextoEnvio(texto);
    await this.conversaExistente(conversaId);
    const citada = await this.mensagemCitada(conversaId, citadaId);
    this.exigirConectado();
    const opcoesEnvio: OpcoesEnvioWhatsApp = citada ? { citadaId: citada.id } : {};
    const enviada = this.comCitacao(
      await this.whatsapp.enviarTexto(conversaId, assinarMensagem(autor.nome, conteudo), opcoesEnvio),
      citada,
    );
    const resultado = await this.registrarEnviada(enviada, autor);
    const indice = await this.indice.obter();
    this.emitir({ tipo: 'mensagem', conversa: this.decorar(resultado.conversa, indice), mensagem: resultado.mensagem });
    return resultado.mensagem;
  }

  /**
   * Mensagem automática (ver MensagensAutomaticasChat): sai sem a assinatura de uma pessoa e
   * aparece na conversa como "Mensagem automática · <nome da regra>".
   */
  async enviarAutomatica(conversaId: string, texto: string, nomeMensagem: string): Promise<MensagemChatRegistro> {
    const conteudo = validarTextoEnvio(texto);
    this.exigirConectado();
    const enviada = await this.whatsapp.enviarTexto(conversaId, conteudo, {});
    const autor: AutorEnvioChat = { uid: UID_MENSAGEM_AUTOMATICA, nome: `Mensagem automática · ${nomeMensagem}` };
    const resultado = await this.registrarEnviada(enviada, autor);
    const indice = await this.indice.obter();
    this.emitir({ tipo: 'mensagem', conversa: this.decorar(resultado.conversa, indice), mensagem: resultado.mensagem });
    return resultado.mensagem;
  }

  private async converterVoz(anexo: AnexoEnvio): Promise<AnexoEnvio> {
    if (!this.conversorVoz) {
      throw new ErroChatWhatsApp(503, 'O envio de áudio não está disponível neste servidor (falta o conversor de áudio). Avise o administrador.');
    }
    const ogg = await this.conversorVoz.paraVoz(Buffer.from(anexo.base64, 'base64'), anexo.mime);
    if (ogg.length === 0) throw new ErroChatWhatsApp(400, 'A gravação ficou vazia. Grave de novo.');
    if (ogg.length > TAMANHO_MAXIMO_MIDIA_ENVIO) {
      throw new ErroChatWhatsApp(413, 'A gravação passou de 16 MB. Grave um áudio mais curto.');
    }
    return { base64: ogg.toString('base64'), mime: 'audio/ogg; codecs=opus', nome: 'audio.ogg', tamanho: ogg.length, modo: 'voz' };
  }

  /** Envia um arquivo (com legenda opcional) e guarda a cópia para exibir no Radar. */
  async enviarMidia(
    conversaId: string,
    arquivo: unknown,
    legenda: unknown,
    autor: AutorEnvioChat,
    citadaId?: unknown,
  ): Promise<MensagemChatRegistro> {
    let anexo = validarAnexoEnvio(arquivo);
    // Mensagem de voz não tem legenda no WhatsApp.
    const textoLegenda = anexo.modo === 'voz' ? '' : typeof legenda === 'string' ? legenda.trim() : '';
    if (textoLegenda.length > TAMANHO_MAXIMO_MENSAGEM_CHAT) {
      throw new ErroChatWhatsApp(400, `A legenda passou de ${TAMANHO_MAXIMO_MENSAGEM_CHAT} caracteres. Divida em partes menores.`);
    }
    await this.conversaExistente(conversaId);
    const citada = await this.mensagemCitada(conversaId, citadaId);
    this.exigirConectado();
    if (anexo.modo === 'voz') anexo = await this.converterVoz(anexo);
    const opcoesEnvio: OpcoesEnvioWhatsApp = citada ? { citadaId: citada.id } : {};
    const enviada = this.comCitacao(
      await this.whatsapp.enviarMidia(conversaId, anexo, assinarMensagem(autor.nome, textoLegenda), opcoesEnvio),
      citada,
    );
    const resultado = await this.registrarEnviada(
      { ...enviada, midia: enviada.midia ?? { mime: anexo.mime, nome: anexo.nome, tamanho: anexo.tamanho } },
      autor,
    );
    let mensagem = resultado.mensagem;
    try {
      const guardado = await this.armazenamento.salvar(
        enviada.id, Buffer.from(anexo.base64, 'base64'), extensaoMidia(anexo.mime, anexo.nome),
      );
      mensagem = await this.repositorio.atualizarMidia(enviada.id, {
        status: 'disponivel', arquivo: guardado, mime: anexo.mime, nome: anexo.nome, tamanho: anexo.tamanho,
      }) ?? mensagem;
    } catch (erro) {
      // O cliente já recebeu: sem a cópia, o Radar tenta baixar do WhatsApp quando alguém abrir.
      console.warn('[Chat WhatsApp] Arquivo enviado, mas não foi possível guardar a cópia:', erro);
    }
    const indice = await this.indice.obter();
    this.emitir({ tipo: 'mensagem', conversa: this.decorar(resultado.conversa, indice), mensagem });
    return mensagem;
  }

  /**
   * Edita texto ou legenda de uma mensagem enviada pela própria pessoa, dentro dos 15 minutos
   * do WhatsApp. A assinatura continua com o nome de quem enviou.
   */
  async editar(mensagemId: string, texto: unknown, autor: AutorEnvioChat): Promise<MensagemChatRegistro> {
    const conteudo = validarTextoEnvio(texto);
    const mensagem = await this.mensagemExistente(mensagemId);
    verificarAcaoDoAutor(mensagem, autor.uid, 'editar');
    this.exigirConectado();
    const novoTexto = assinarMensagem(mensagem.enviadoPorNome ?? autor.nome, conteudo);
    await this.whatsapp.editarMensagem(mensagemId, novoTexto);
    const atualizada = await this.repositorio.registrarEdicao(mensagemId, novoTexto, Date.now());
    if (atualizada) await this.avisarMensagem(atualizada);
    return atualizada ?? (await this.mensagemExistente(mensagemId));
  }

  /** Apaga para todos uma mensagem enviada pela própria pessoa; o Radar guarda o texto com a marca. */
  async apagar(mensagemId: string, autor: AutorEnvioChat): Promise<MensagemChatRegistro> {
    const mensagem = await this.mensagemExistente(mensagemId);
    verificarAcaoDoAutor(mensagem, autor.uid, 'apagar');
    this.exigirConectado();
    await this.whatsapp.apagarParaTodos(mensagemId);
    const atualizada = await this.repositorio.marcarApagada(mensagemId, Date.now());
    if (atualizada) await this.avisarMensagem(atualizada);
    return atualizada ?? (await this.mensagemExistente(mensagemId));
  }

  /**
   * Encaminha a mensagem para até 5 conversas do Radar. Cada destino é tentado mesmo que
   * outro falhe; o resultado diz quais foram e quais não.
   */
  async encaminhar(mensagemId: string, destinos: unknown, autor: AutorEnvioChat): Promise<ResultadoEncaminhamento> {
    const conversas = validarDestinosEncaminhar(destinos);
    const mensagem = await this.mensagemExistente(mensagemId);
    if (mensagem.apagadaEm !== null) throw new ErroChatWhatsApp(400, 'Mensagem apagada não pode ser encaminhada.');
    for (const conversaId of conversas) await this.conversaExistente(conversaId);
    this.exigirConectado();

    const resultado: ResultadoEncaminhamento = { encaminhadas: [], falhas: [] };
    for (const conversaId of conversas) {
      const pendente = { autor, ate: Date.now() + ESPERA_AUTOR_ENCAMINHAMENTO_MS };
      const fila = this.encaminhamentosPendentes.get(conversaId) ?? [];
      fila.push(pendente);
      this.encaminhamentosPendentes.set(conversaId, fila);
      try {
        await this.whatsapp.encaminhar(mensagemId, conversaId);
        resultado.encaminhadas.push(conversaId);
      } catch (erro) {
        const restante = (this.encaminhamentosPendentes.get(conversaId) ?? []).filter((p) => p !== pendente);
        if (restante.length > 0) this.encaminhamentosPendentes.set(conversaId, restante);
        else this.encaminhamentosPendentes.delete(conversaId);
        const motivo = erro instanceof Error && erro.message ? erro.message : 'O WhatsApp não encaminhou a mensagem.';
        console.warn(`[Chat WhatsApp] Falha ao encaminhar ${mensagemId} para ${conversaId}: ${motivo}`);
        resultado.falhas.push({ conversaId, erro: motivo });
      }
    }
    return resultado;
  }

  async marcarComoLida(conversaId: string): Promise<ConversaChat> {
    await this.conversaExistente(conversaId);
    const conversa = await this.repositorio.marcarComoLida(conversaId);
    if (!conversa) throw new ErroChatWhatsApp(404, 'Conversa não encontrada. Atualize a lista de conversas.');
    const decorada = this.decorar(conversa, await this.indice.obter());
    this.emitir({ tipo: 'conversa', conversa: decorada });
    return decorada;
  }

  /**
   * Dá um nome à conversa no Radar (ex.: colaborador que fala pelo número do Treinamento).
   * Texto vazio volta ao nome do WhatsApp. As outras telas recebem a conversa atualizada.
   */
  async renomearConversa(conversaId: string, nome: unknown): Promise<ConversaChat> {
    if (nome !== null && typeof nome !== 'string') throw new ErroChatWhatsApp(400, 'Informe o nome do contato.');
    const limpo = (nome ?? '').replace(/\s+/g, ' ').trim();
    if (limpo.length > TAMANHO_MAXIMO_NOME_CONVERSA) {
      throw new ErroChatWhatsApp(400, `Use um nome com até ${TAMANHO_MAXIMO_NOME_CONVERSA} caracteres.`);
    }
    await this.conversaExistente(conversaId);
    const conversa = await this.repositorio.renomearConversa(conversaId, limpo || null);
    if (!conversa) throw new ErroChatWhatsApp(404, 'Conversa não encontrada. Atualize a lista de conversas.');
    const decorada = this.decorar(conversa, await this.indice.obter());
    this.emitir({ tipo: 'conversa', conversa: decorada });
    return decorada;
  }

  /**
   * Depois de conectar (ou reconectar), traz as últimas mensagens das conversas mais
   * recentes, para cobrir o período em que o processo ficou fora. O que já estava gravado
   * é ignorado; as não lidas passam a refletir o que o WhatsApp indica.
   */
  async recuperarRecentes(limiteConversas = 30, limiteMensagens = 30): Promise<number> {
    const recentes = await this.whatsapp.listarConversasRecentes(limiteConversas);
    let gravadas = 0;
    for (const conversa of recentes) {
      if (!ehConversaIndividual(conversa.conversaId)) continue;
      try {
        const mensagens: MensagemChatWhatsApp[] = [];
        for (const idWhatsApp of conversa.idsWhatsApp ?? [conversa.conversaId]) {
          mensagens.push(...await this.whatsapp.buscarMensagens(idWhatsApp, limiteMensagens));
        }
        let novas = 0;
        let novaRecebida = false;
        const limiteDownload = Date.now() - JANELA_DOWNLOAD_RECUPERACAO_MS;
        for (const mensagem of mensagens) {
          const baixarArquivo = mensagem.enviadaEm >= limiteDownload;
          if (await this.registrar(mensagem, { contarNaoLida: false, avisar: false, baixarArquivo }) === 'nova') {
            novas++;
            if (!mensagem.deMim) novaRecebida = true;
          }
        }
        // Só chegou algo enquanto o processo estava fora: vale o que o WhatsApp indica como não lido.
        if (novaRecebida) await this.repositorio.definirNaoLidas(conversa.conversaId, conversa.naoLidas);
        if (novas > 0) gravadas++;
      } catch (erro) {
        console.warn(`[Chat WhatsApp] Não foi possível recuperar a conversa ${conversa.conversaId}:`, erro);
      }
    }
    if (gravadas > 0) {
      const indice = await this.indice.obter();
      for (const conversa of await this.repositorio.listarConversas(limiteConversas)) {
        this.emitir({ tipo: 'conversa', conversa: this.decorar(conversa, indice) });
      }
    }
    console.log(`[Chat WhatsApp] Recuperação concluída: ${gravadas} conversa(s) atualizadas.`);
    return gravadas;
  }
}
