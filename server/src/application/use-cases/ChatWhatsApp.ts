import type { ArmazenamentoMidiaChat } from '../../domain/interfaces/ArmazenamentoMidiaChat.js';
import type { IWhatsAppChat } from '../../domain/interfaces/IWhatsAppChat.js';
import type {
  AutorEnvioChat,
  ConversaChatRegistro,
  CursorMensagemChat,
  MensagemChatRegistro,
  MidiaGuardadaChat,
  RepositorioChatWhatsApp,
} from '../../domain/interfaces/RepositorioChatWhatsApp.js';
import {
  DIAS_GUARDA_MIDIA,
  ErroChatWhatsApp,
  TAMANHO_MAXIMO_MENSAGEM_CHAT,
  TAMANHO_MAXIMO_MIDIA_RECEBIDA,
  assinarMensagem,
  ehConversaIndividual,
  extensaoMidia,
  validarAnexoEnvio,
  validarTextoEnvio,
  type IndiceTelefonesClientes,
  type MensagemChatWhatsApp,
  type VinculoClienteChat,
} from '../../domain/whatsappChat.js';

/** Conversa como a tela recebe: com os clientes vinculados pelo telefone. */
export interface ConversaChat extends ConversaChatRegistro {
  vinculos: VinculoClienteChat[];
}

export type EventoChat =
  | { tipo: 'mensagem'; conversa: ConversaChat; mensagem: MensagemChatRegistro }
  | { tipo: 'conversa'; conversa: ConversaChat };

export interface ProvedorIndiceClientes {
  obter(opcoes?: { recarregar?: boolean }): Promise<IndiceTelefonesClientes>;
}

export interface OpcoesChatWhatsApp {
  /**
   * Grava só conversas com telefones cadastrados em clientes. Usado no ambiente local
   * conectado a um número pessoal, para não guardar conversas particulares.
   */
  somenteClientes: boolean;
}

export const LIMITE_CONVERSAS_LISTA = 300;
export const LIMITE_MENSAGENS_PAGINA = 50;
/** Espera antes de cada tentativa de recuperação após conectar (multiplicada pela tentativa). */
const ESPERA_RECUPERACAO_MS = 20_000;
const TENTATIVAS_RECUPERACAO = 3;
const UM_DIA_MS = 24 * 60 * 60 * 1000;
/** De quanto em quanto tempo procura arquivos vencidos para apagar. */
const INTERVALO_LIMPEZA_MIDIA_MS = 12 * 60 * 60 * 1000;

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
  /** Downloads de arquivos em fila: um por vez, para não pesar no Chromium do bot. */
  private filaDownloads: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly repositorio: RepositorioChatWhatsApp,
    private readonly whatsapp: IWhatsAppChat,
    private readonly indice: ProvedorIndiceClientes,
    private readonly armazenamento: ArmazenamentoMidiaChat,
    private readonly opcoes: OpcoesChatWhatsApp,
  ) {}

  /** Liga o chat aos eventos do WhatsApp. Chamar uma vez, na inicialização do processo. */
  iniciar(): void {
    this.whatsapp.onMensagem((mensagem) => {
      this.registrar(mensagem, { contarNaoLida: true }).catch((erro) => {
        console.error('[Chat WhatsApp] Falha ao gravar mensagem:', erro);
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

  private emitir(evento: EventoChat): void {
    for (const ouvinte of this.ouvintes) {
      try { ouvinte(evento); } catch (erro) { console.error('[Chat WhatsApp] Erro ao avisar a tela:', erro); }
    }
  }

  private decorar(conversa: ConversaChatRegistro, indice: IndiceTelefonesClientes): ConversaChat {
    return { ...conversa, vinculos: indice.vinculos(conversa.telefone) };
  }

  /** Grava a mensagem e avisa as telas. */
  async registrar(
    mensagem: MensagemChatWhatsApp,
    opcoes: { contarNaoLida: boolean; autor?: AutorEnvioChat; avisar?: boolean },
  ): Promise<'ignorada' | 'nova' | 'existente'> {
    if (!ehConversaIndividual(mensagem.conversaId)) return 'ignorada';
    const indice = await this.indice.obter();
    if (this.opcoes.somenteClientes && indice.vinculos(mensagem.telefone).length === 0) return 'ignorada';

    const resultado = await this.repositorio.registrarMensagem(mensagem, opcoes);
    // Reenvio já gravado só é avisado quando completa o autor (resposta do envio pelo Radar).
    if ((resultado.nova || opcoes.autor) && opcoes.avisar !== false) {
      this.emitir({ tipo: 'mensagem', conversa: this.decorar(resultado.conversa, indice), mensagem: resultado.mensagem });
    }
    if (resultado.nova && resultado.mensagem.midia?.status === 'pendente') this.agendarDownload(resultado.mensagem.id);
    return resultado.nova ? 'nova' : 'existente';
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
  async baixarMidia(mensagemId: string): Promise<MidiaGuardadaChat | null> {
    const atual = await this.repositorio.obterMidia(mensagemId);
    if (!atual || (atual.status !== 'pendente' && atual.status !== 'indisponivel')) return atual;
    if (!this.whatsapp.estaConectado()) return atual;

    let arquivo = null;
    try {
      arquivo = await this.whatsapp.baixarMidia(mensagemId);
    } catch (erro) {
      console.warn('[Chat WhatsApp] O WhatsApp não entregou o arquivo da mensagem:', erro);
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
    }
    if (atualizada) await this.avisarMensagem(atualizada);
    return this.repositorio.obterMidia(mensagemId);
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

  async enviar(conversaId: string, texto: unknown, autor: AutorEnvioChat): Promise<MensagemChatRegistro> {
    const conteudo = validarTextoEnvio(texto);
    await this.conversaExistente(conversaId);
    if (!this.whatsapp.estaConectado()) {
      throw new ErroChatWhatsApp(503, 'O WhatsApp está desconectado. Conecte o número na tela WhatsApp e tente de novo.');
    }
    const enviada = await this.whatsapp.enviarTexto(conversaId, assinarMensagem(autor.nome, conteudo));
    const resultado = await this.repositorio.registrarMensagem(enviada, { contarNaoLida: false, autor });
    const indice = await this.indice.obter();
    this.emitir({ tipo: 'mensagem', conversa: this.decorar(resultado.conversa, indice), mensagem: resultado.mensagem });
    return resultado.mensagem;
  }

  /** Envia um arquivo (com legenda opcional) e guarda a cópia para exibir no Radar. */
  async enviarMidia(conversaId: string, arquivo: unknown, legenda: unknown, autor: AutorEnvioChat): Promise<MensagemChatRegistro> {
    const anexo = validarAnexoEnvio(arquivo);
    const textoLegenda = typeof legenda === 'string' ? legenda.trim() : '';
    if (textoLegenda.length > TAMANHO_MAXIMO_MENSAGEM_CHAT) {
      throw new ErroChatWhatsApp(400, `A legenda passou de ${TAMANHO_MAXIMO_MENSAGEM_CHAT} caracteres. Divida em partes menores.`);
    }
    await this.conversaExistente(conversaId);
    if (!this.whatsapp.estaConectado()) {
      throw new ErroChatWhatsApp(503, 'O WhatsApp está desconectado. Conecte o número na tela WhatsApp e tente de novo.');
    }
    const enviada = await this.whatsapp.enviarMidia(conversaId, anexo, assinarMensagem(autor.nome, textoLegenda));
    const resultado = await this.repositorio.registrarMensagem(
      { ...enviada, midia: enviada.midia ?? { mime: anexo.mime, nome: anexo.nome, tamanho: anexo.tamanho } },
      { contarNaoLida: false, autor },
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

  async marcarComoLida(conversaId: string): Promise<ConversaChat> {
    await this.conversaExistente(conversaId);
    const conversa = await this.repositorio.marcarComoLida(conversaId);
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
        for (const mensagem of mensagens) {
          if (await this.registrar(mensagem, { contarNaoLida: false, avisar: false }) === 'nova') {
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
