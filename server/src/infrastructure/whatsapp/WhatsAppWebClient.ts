import fs from 'fs';
import path from 'path';
import type { ChildProcess } from 'child_process';
import pkg from 'whatsapp-web.js';
import qrcode from 'qrcode';
import { userAgentWhatsApp } from './userAgentWhatsApp.js';
import { IWhatsAppService } from '../../domain/interfaces/IWhatsAppService.js';
import type {
  ArquivoMidiaWhatsApp,
  ConfirmacaoMensagemWhatsApp,
  ConversaRecenteWhatsApp,
  EdicaoMensagemWhatsApp,
  IWhatsAppChat,
  OpcoesEnvioWhatsApp,
  ReacaoWhatsApp,
} from '../../domain/interfaces/IWhatsAppChat.js';
import { WhatsAppSession, ConnectionStatus } from '../../domain/entities/WhatsAppSession.js';
import {
  AUTOR_REACAO_NUMERO,
  ErroChatWhatsApp,
  classificarTipoMensagem,
  ehConversaIndividual,
  normalizarAck,
  telefoneDoIdConversa,
  type AnexoEnvio,
  type CitacaoWhatsApp,
  type InfoMidiaWhatsApp,
  type MensagemChatWhatsApp,
  type TipoMensagemChat,
} from '../../domain/whatsappChat.js';

const { Client, LocalAuth, MessageMedia } = pkg;

/** Tipos de mensagem cujo arquivo o Radar baixa e mostra. */
const TIPOS_COM_ARQUIVO = new Set<TipoMensagemChat>(['imagem', 'video', 'audio', 'documento', 'figurinha']);
/**
 * Tempo máximo para o WhatsApp Web entregar um arquivo. Mídia recente chega em segundos;
 * a antiga depende de o celular de quem enviou mandar de novo, o que costuma não acontecer.
 */
const TEMPO_LIMITE_DOWNLOAD_MS = 45_000;
const TEMPO_LIMITE_FOTO_PERFIL_MS = 15_000;

/** De quanto em quanto tempo o bot confere se a página do WhatsApp Web ainda responde. */
const INTERVALO_VERIFICACAO_PAGINA_MS = 60_000;

export const MENSAGEM_WHATSAPP_RECONECTANDO =
  'A conexão com o WhatsApp Web caiu e está sendo refeita. Aguarde alguns segundos e envie de novo.';

/**
 * Erros do Puppeteer que indicam que a página do WhatsApp Web morreu (recarregou por conta
 * própria, o Chromium fechou ou o computador hibernou). Daí em diante toda chamada falha
 * até a página ser reaberta; um tempo limite comum não entra aqui.
 */
export function paginaDoWhatsAppCaiu(erro: unknown): boolean {
  const mensagem = erro instanceof Error ? erro.message : String(erro ?? '');
  return /detached Frame|Navigating frame was detached|Execution context was destroyed|Session closed|Target closed|Connection closed|page has been closed|Protocol error.*(closed|detached)/i
    .test(mensagem);
}

/** Id serializado de um campo do WhatsApp Web, que pode vir como texto ou como objeto. */
function idSerializado(valor: unknown): string | null {
  if (typeof valor === 'string') return valor || null;
  const serializado = (valor as { _serialized?: unknown } | null | undefined)?._serialized;
  return typeof serializado === 'string' && serializado ? serializado : null;
}

/**
 * Citação de uma resposta, com o que o WhatsApp Web informa da mensagem citada.
 * `idsDoContato`: ids da outra pessoa da conversa; numa conversa individual, quem não é
 * ela é o próprio número.
 */
export function citacaoDaMensagem(dados: any, idsDoContato: string[]): CitacaoWhatsApp | null {
  const citada = dados?.quotedMsg;
  if (!citada || typeof citada !== 'object') return null;
  const idCurto = typeof dados.quotedStanzaID === 'string' && dados.quotedStanzaID ? dados.quotedStanzaID : null;
  const tipo = classificarTipoMensagem(citada.type) ?? 'outro';
  // Em mensagens com arquivo, `body` traz a miniatura em base64: o texto é a legenda.
  const bruto = tipo === 'texto' ? citada.body : citada.caption;
  const texto = typeof bruto === 'string' ? bruto : '';
  const participante = idSerializado(dados.quotedParticipant);
  const deMim = participante ? !idsDoContato.includes(participante) : null;
  return { id: null, idCurto, tipo, texto, deMim };
}

/**
 * Reação do evento `message_reaction` no formato do Radar; `null` se faltar a mensagem.
 * O horário vem em segundos em algumas versões do WhatsApp Web e em milissegundos em outras.
 */
export function converterReacao(reacao: any): ReacaoWhatsApp | null {
  const mensagemId = idSerializado(reacao?.msgId);
  if (!mensagemId) return null;
  const doNumero = reacao?.id?.fromMe === true;
  const autor = doNumero ? AUTOR_REACAO_NUMERO : idSerializado(reacao?.senderId);
  if (!autor) return null;
  const bruto = Number(reacao?.timestamp) || 0;
  const reagidaEm = bruto > 0 ? (bruto < 1e12 ? bruto * 1000 : bruto) : Date.now();
  return { mensagemId, autor, emoji: typeof reacao?.reaction === 'string' ? reacao.reaction : '', reagidaEm };
}

/** Dados do arquivo informados pelo WhatsApp Web, antes de baixar. */
function infoMidia(msg: any, tipo: TipoMensagemChat): InfoMidiaWhatsApp | null {
  if (!msg.hasMedia || !TIPOS_COM_ARQUIVO.has(tipo)) return null;
  const tamanho = Number(msg._data?.size);
  return {
    mime: typeof msg._data?.mimetype === 'string' ? msg._data.mimetype : null,
    nome: typeof msg._data?.filename === 'string' && msg._data.filename ? msg._data.filename : null,
    tamanho: Number.isFinite(tamanho) && tamanho > 0 ? tamanho : null,
  };
}

export class WhatsAppWebClient implements IWhatsAppService, IWhatsAppChat {
  private client: any = null;
  private session: WhatsAppSession;
  private readonly statusCallbacks: ((session: WhatsAppSession) => void)[] = [];
  private readonly mensagemCallbacks: ((mensagem: MensagemChatWhatsApp) => void)[] = [];
  private readonly conectadoCallbacks: (() => void)[] = [];
  private readonly confirmacaoCallbacks: ((confirmacao: ConfirmacaoMensagemWhatsApp) => void)[] = [];
  private readonly edicaoCallbacks: ((edicao: EdicaoMensagemWhatsApp) => void)[] = [];
  private readonly apagadaCallbacks: ((mensagemId: string) => void)[] = [];
  private readonly reacaoCallbacks: ((reacao: ReacaoWhatsApp) => void)[] = [];
  /** Telefone de cada conversa `@lid` já resolvido (o WhatsApp não muda esse vínculo). */
  private readonly telefonesLid = new Map<string, string | null>();
  /** `@lid` de cada conversa `@c.us` já consultada (`null`: o WhatsApp não informou um). */
  private readonly lidsTelefone = new Map<string, string | null>();
  private initializingPromise: Promise<void> | null = null;
  /** Reabertura da página em andamento (só uma por vez). */
  private reaberturaPromise: Promise<void> | null = null;
  private verificacaoPagina: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.session = new WhatsAppSession('disconnected');
  }

  onStatusChange(callback: (session: WhatsAppSession) => void): void {
    this.statusCallbacks.push(callback);
    // Dispara imediatamente o status atual para o novo listener
    callback(this.session);
  }

  onMensagem(callback: (mensagem: MensagemChatWhatsApp) => void): void {
    this.mensagemCallbacks.push(callback);
  }

  onConectado(callback: () => void): void {
    this.conectadoCallbacks.push(callback);
  }

  onConfirmacao(callback: (confirmacao: ConfirmacaoMensagemWhatsApp) => void): void {
    this.confirmacaoCallbacks.push(callback);
  }

  onEdicao(callback: (edicao: EdicaoMensagemWhatsApp) => void): void {
    this.edicaoCallbacks.push(callback);
  }

  onApagada(callback: (mensagemId: string) => void): void {
    this.apagadaCallbacks.push(callback);
  }

  onReacao(callback: (reacao: ReacaoWhatsApp) => void): void {
    this.reacaoCallbacks.push(callback);
  }

  estaConectado(): boolean {
    return this.session.status === 'connected' && !!this.client;
  }

  private updateStatus(status: ConnectionStatus, qrCode?: string, userInfo?: { name: string; number: string }) {
    this.session = new WhatsAppSession(status, qrCode, userInfo);
    for (const callback of this.statusCallbacks) {
      try {
        callback(this.session);
      } catch (erro) {
        console.error('[WhatsApp] Erro ao avisar mudança de status:', erro);
      }
    }
  }

  getStatus(): WhatsAppSession {
    return this.session;
  }

  private iniciarVerificacaoPagina() {
    this.pararVerificacaoPagina();
    this.verificacaoPagina = setInterval(() => void this.verificarPagina(), INTERVALO_VERIFICACAO_PAGINA_MS);
    this.verificacaoPagina.unref?.();
  }

  private pararVerificacaoPagina() {
    if (this.verificacaoPagina) clearInterval(this.verificacaoPagina);
    this.verificacaoPagina = null;
  }

  /**
   * Fecha o cliente e garante que o Chromium dele terminou. O `destroy()` da biblioteca só
   * fecha o navegador se a conexão com ele ainda estiver de pé: com a página caída
   * ("detached Frame"), ela já tinha caído, o processo continuava aberto segurando o perfil
   * da sessão, e toda nova abertura falhava com "The browser is already running" até
   * reiniciar o bot. Nunca lança erro.
   */
  private async fecharNavegador(cliente: { destroy(): Promise<void>; pupBrowser?: { process?(): ChildProcess | null } } | null) {
    if (!cliente) return;
    const processo = cliente.pupBrowser?.process?.() ?? null;
    try {
      await Promise.race([
        cliente.destroy(),
        new Promise((_, rejeitar) => setTimeout(() => rejeitar(new Error('o navegador não fechou em 15 s')), 15_000).unref?.()),
      ]);
    } catch (erro) {
      console.warn('[WhatsApp] Erro ao fechar o navegador (será encerrado à força):', erro instanceof Error ? erro.message : erro);
    }
    if (!processo || processo.exitCode !== null || processo.signalCode !== null) return;
    console.warn(`[WhatsApp] O Chromium (pid ${processo.pid}) continuou aberto depois de fechar o cliente. Encerrando à força...`);
    const terminou = new Promise<void>((resolver) => {
      processo.once('exit', () => resolver());
      setTimeout(resolver, 5_000).unref?.();
    });
    try {
      processo.kill('SIGKILL');
    } catch (erro) {
      console.warn('[WhatsApp] Não foi possível encerrar o Chromium:', erro instanceof Error ? erro.message : erro);
      return;
    }
    await terminou;
  }

  /** Detecta a página morta antes que alguém tente enviar (e enquanto mensagens deixariam de chegar). */
  private async verificarPagina() {
    if (!this.estaConectado() || this.reaberturaPromise) return;
    try {
      if (!this.client.pupPage || this.client.pupPage.isClosed?.()) throw new Error('page has been closed');
      await this.client.pupPage.evaluate(() => 1);
    } catch (erro) {
      if (paginaDoWhatsAppCaiu(erro)) void this.reabrirPagina(erro instanceof Error ? erro.message : String(erro));
    }
  }

  /**
   * Fecha o Chromium e abre o WhatsApp Web de novo com a sessão salva (sem QR Code).
   * Ao ficar pronto, o evento `ready` dispara a recuperação das mensagens do período.
   */
  reabrirPagina(motivo: string): Promise<void> {
    if (this.reaberturaPromise) return this.reaberturaPromise;
    this.reaberturaPromise = (async () => {
      console.warn(`[WhatsApp] A página do WhatsApp Web caiu (${motivo}). Reabrindo com a sessão salva...`);
      this.pararVerificacaoPagina();
      const antigo = this.client;
      this.client = null;
      this.initializingPromise = null;
      this.updateStatus('authenticating');
      try {
        await this.fecharNavegador(antigo);
      } catch (erro) {
        console.warn('[WhatsApp] Erro ao fechar a página antiga (pode ser ignorado):', erro);
      }
      try {
        await this.initialize();
      } catch (erro) {
        console.error('[WhatsApp] Não foi possível reabrir o WhatsApp Web:', erro);
      }
    })().finally(() => {
      this.reaberturaPromise = null;
    });
    return this.reaberturaPromise;
  }

  /** Se a falha veio da página morta, dispara a reabertura e troca o erro técnico por um aviso claro. */
  private tratarFalhaPagina(erro: unknown): never {
    if (paginaDoWhatsAppCaiu(erro)) {
      void this.reabrirPagina(erro instanceof Error ? erro.message : String(erro));
      throw new Error(MENSAGEM_WHATSAPP_RECONECTANDO);
    }
    throw erro;
  }

  private exigirConexao() {
    if (this.reaberturaPromise) throw new Error(MENSAGEM_WHATSAPP_RECONECTANDO);
    if (!this.estaConectado()) throw new Error('Não há uma sessão conectada ativa no WhatsApp.');
  }

  private cleanSingletonLock() {
    const dataPath = process.env.WWEBJS_AUTH_PATH || './.wwebjs_auth';
    const clientId = 'radar-whatsapp-session';
    const sessionDir = path.join(dataPath, `session-${clientId}`);

    // Os arquivos Singleton* são links simbólicos para "<hostname>-<pid>" do processo que os
    // criou. Ao recriar o container, o alvo some e o link fica quebrado: fs.existsSync segue
    // o link e devolve false, então a trava nunca era removida e o Chromium recusava o perfil
    // ("The profile appears to be in use by another Chromium process"). Remove o próprio link.
    for (const fileName of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) {
      const filePath = path.join(sessionDir, fileName);
      try {
        fs.unlinkSync(filePath);
        console.log(`[WhatsApp] Lock do Chromium removido: ${filePath}`);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          console.warn(`[WhatsApp] Aviso ao tentar limpar ${fileName}:`, error);
        }
      }
    }
  }

  private deleteSessionFolder() {
    try {
      const dataPath = process.env.WWEBJS_AUTH_PATH || './.wwebjs_auth';
      const clientId = 'radar-whatsapp-session';
      const sessionPath = path.join(dataPath, `session-${clientId}`);
      if (fs.existsSync(sessionPath)) {
        console.log(`[WhatsApp] Removendo pasta de sessão do WhatsApp em: ${sessionPath}`);
        fs.rmSync(sessionPath, { recursive: true, force: true });
        console.log('[WhatsApp] Pasta de sessão limpa com sucesso.');
      }
    } catch (error) {
      console.error('[WhatsApp] Erro ao tentar remover pasta de sessão:', error);
    }
  }

  async initialize(): Promise<void> {
    if (this.client) {
      console.log('Cliente WhatsApp já instanciado. Status atual:', this.session.status);
      return;
    }

    if (this.initializingPromise) {
      return this.initializingPromise;
    }

    this.cleanSingletonLock();

    this.initializingPromise = (async () => {
      let initTimeout: NodeJS.Timeout | null = null;
      const clearInitTimeout = () => {
        if (initTimeout) {
          clearTimeout(initTimeout);
          initTimeout = null;
        }
      };

      try {
        console.log('Iniciando instância do cliente WhatsApp...');
        // Mesma versão do Chromium real: um Chrome antigo no user agent impede vincular aparelhos novos.
        const agenteNavegador = userAgentWhatsApp();
        console.log(`[WhatsApp] User agent: ${agenteNavegador}`);
        this.updateStatus('authenticating');

        this.client = new Client({
          authStrategy: new LocalAuth({
            clientId: 'radar-whatsapp-session',
            dataPath: process.env.WWEBJS_AUTH_PATH || './.wwebjs_auth'
          }),
          userAgent: agenteNavegador,
          // VM com poucos recursos: o carregamento do WhatsApp Web pode ser lento.
          // 300s (5 min) para dar margem suficiente sem precisar re-escanear o QR.
          authTimeoutMs: 300000,
          puppeteer: {
            headless: true,
            executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
            protocolTimeout: 300000,
            args: [
              '--no-sandbox',
              '--disable-setuid-sandbox',
              '--disable-dev-shm-usage',
              '--disable-accelerated-2d-canvas',
              '--no-first-run',
              '--no-zygote',
              '--disable-gpu'
            ],
            // Em ambientes Windows, o puppeteer geralmente encontra a instalação local
          }
        });
        // Eventos atrasados de um cliente já substituído (após reabrir a página) são ignorados.
        const cliente = this.client;
        const ehAtual = () => this.client === cliente;

        // Timeout de segurança para evitar travamento infinito no estado 'authenticating'.
        // Definido como 360s (6 min) — acima do authTimeoutMs de 300s — para que o
        // próprio erro da lib dispare antes deste, evitando descarte prematuro da sessão.
        initTimeout = setTimeout(async () => {
          if (this.session.status === 'authenticating') {
            console.error('[WhatsApp] Timeout de 360s atingido durante a inicialização.');
            this.updateStatus('disconnected');
            if (this.client) {
              try {
                await this.fecharNavegador(this.client);
              } catch (destroyError) {
                console.error('[WhatsApp] Erro ao destruir cliente após timeout:', destroyError);
              }
            }
            this.client = null;
            this.initializingPromise = null;
          }
        }, 360000);

        this.client.on('loading_screen', (percent: any, message: any) => {
          console.log(`[WhatsApp] Carregando: ${percent}% - ${message}`);
        });

        this.client.on('qr', async (qr: string) => {
          clearInitTimeout();
          console.log('QR Code recebido. Convertendo para Base64...');
          try {
            const qrCodeBase64 = await qrcode.toDataURL(qr);
            this.updateStatus('qrcode', qrCodeBase64);
          } catch (err) {
            console.error('Erro ao gerar imagem base64 do QR Code:', err);
            this.updateStatus('disconnected');
          }
        });

        this.client.on('authenticated', () => {
          clearInitTimeout();
          console.log('Cliente autenticado com sucesso!');
          this.updateStatus('authenticating');
        });

        this.client.on('auth_failure', async (msg: any) => {
          if (!ehAtual()) return;
          clearInitTimeout();
          this.pararVerificacaoPagina();
          console.error('Falha na autenticação do WhatsApp Web:', msg);
          this.updateStatus('disconnected');
          try {
            await this.fecharNavegador(this.client);
          } catch (e) {
            console.warn('[WhatsApp] Erro ao destruir cliente no auth_failure (pode ser ignorado):', e);
          }
          this.deleteSessionFolder();
          this.client = null;
          this.initializingPromise = null;
        });

        this.client.on('ready', () => {
          if (!ehAtual()) return;
          clearInitTimeout();
          console.log('WhatsApp Web está pronto!');
          this.iniciarVerificacaoPagina();
          const name = this.client.info?.pushname || 'Radar CRM';
          const number = this.client.info?.wid?.user || '';
          this.updateStatus('connected', undefined, { name, number });
          for (const callback of this.conectadoCallbacks) {
            try {
              callback();
            } catch (erro) {
              console.error('[WhatsApp] Erro ao avisar conexão pronta:', erro);
            }
          }
        });

        // Toda mensagem criada numa conversa (recebida ou enviada de qualquer aparelho do número).
        this.client.on('message_create', (msg: any) => {
          if (this.mensagemCallbacks.length === 0) return;
          this.converterMensagem(msg).then((mensagem) => {
            if (!mensagem) return;
            for (const callback of this.mensagemCallbacks) {
              try {
                callback(mensagem);
              } catch (erro) {
                console.error('[WhatsApp] Erro ao repassar mensagem recebida:', erro);
              }
            }
          }).catch((erro) => console.error('[WhatsApp] Falha ao converter mensagem:', erro));
        });

        // Enviada, entregue, lida, reproduzida: só interessa nas mensagens que saíram pelo número.
        this.client.on('message_ack', (msg: any, ackBruto: unknown) => {
          if (!ehAtual() || !msg?.fromMe || this.confirmacaoCallbacks.length === 0) return;
          const mensagemId = msg.id?._serialized;
          const ack = normalizarAck(ackBruto ?? msg.ack);
          if (!mensagemId || ack === null) return;
          for (const callback of this.confirmacaoCallbacks) {
            try {
              callback({ mensagemId, ack });
            } catch (erro) {
              console.error('[WhatsApp] Erro ao repassar confirmação de leitura:', erro);
            }
          }
        });

        // Texto ou legenda editados (pelo contato ou pelo número, de qualquer aparelho).
        this.client.on('message_edit', (msg: any, novoTexto: unknown) => {
          if (!ehAtual() || this.edicaoCallbacks.length === 0) return;
          const mensagemId = msg?.id?._serialized;
          if (!mensagemId || typeof novoTexto !== 'string') return;
          const editadaEm = Number(msg._data?.latestEditSenderTimestampMs) || Date.now();
          for (const callback of this.edicaoCallbacks) {
            try {
              callback({ mensagemId, texto: novoTexto, editadaEm });
            } catch (erro) {
              console.error('[WhatsApp] Erro ao repassar edição de mensagem:', erro);
            }
          }
        });

        // Reação feita, trocada ou tirada (texto vazio), pelo contato ou pelo próprio número.
        this.client.on('message_reaction', (reacao: any) => {
          if (!ehAtual() || this.reacaoCallbacks.length === 0) return;
          const convertida = converterReacao(reacao);
          if (!convertida) return;
          for (const callback of this.reacaoCallbacks) {
            try {
              callback(convertida);
            } catch (erro) {
              console.error('[WhatsApp] Erro ao repassar reação:', erro);
            }
          }
        });

        // Apagada para todos. O id pode vir na própria mensagem ou na chave do aviso de remoção.
        this.client.on('message_revoke_everyone', (msg: any, anterior: any) => {
          if (!ehAtual() || this.apagadaCallbacks.length === 0) return;
          const ids = new Set(
            [msg?.id?._serialized, idSerializado(msg?.protocolMessageKey), anterior?.id?._serialized]
              .filter((id): id is string => typeof id === 'string' && id !== ''),
          );
          for (const mensagemId of ids) {
            for (const callback of this.apagadaCallbacks) {
              try {
                callback(mensagemId);
              } catch (erro) {
                console.error('[WhatsApp] Erro ao repassar mensagem apagada:', erro);
              }
            }
          }
        });

        this.client.on('disconnected', async (reason: any) => {
          if (!ehAtual()) return;
          clearInitTimeout();
          this.pararVerificacaoPagina();
          console.log('Cliente desconectado do WhatsApp Web. Razão:', reason);
          this.updateStatus('disconnected');
          try {
            await this.fecharNavegador(this.client);
          } catch (e) {
            console.warn('[WhatsApp] Erro ao destruir cliente no disconnected (pode ser ignorado):', e);
          }
          this.deleteSessionFolder();
          this.client = null;
          this.initializingPromise = null;
        });

        await this.client.initialize();
      } catch (error) {
        clearInitTimeout();
        console.error('Erro crítico na inicialização do WhatsApp Web:', error);
        this.updateStatus('disconnected');
        if (this.client) {
          try {
            await this.fecharNavegador(this.client);
          } catch (destroyError) {
            console.error('Erro ao destruir cliente após falha de inicialização:', destroyError);
          }
        }
        this.client = null;
        this.initializingPromise = null;
        throw error;
      }
    })();

    return this.initializingPromise;
  }

  async disconnect(): Promise<void> {
    if (!this.client) {
      console.log('Nenhum cliente ativo para desconectar.');
      this.updateStatus('disconnected');
      return;
    }

    console.log('Desconectando e limpando sessão do WhatsApp...');
    this.pararVerificacaoPagina();
    try {
      this.updateStatus('authenticating');
      await this.client.logout();
      await this.fecharNavegador(this.client);
    } catch (error) {
      console.error('Erro ao realizar logout/destroy do cliente WhatsApp:', error);
      // Força a destruição se falhar
      try {
        await this.fecharNavegador(this.client);
      } catch (e) {}
    } finally {
      this.client = null;
      this.initializingPromise = null;
      this.updateStatus('disconnected');
    }
  }

  async sendMessage(to: string, message: string, imageBase64?: string, filename?: string): Promise<boolean> {
    this.exigirConexao();

    try {
      // Cada chamada deve conter apenas um número, nunca uma lista concatenada.
      if (!/^[+\d\s().-]+$/.test(to)) {
        throw new Error('Informe apenas um telefone por envio, com DDD.');
      }
      let cleanNumber = to.replace(/\D/g, '').replace(/^0+/, '');
      if (cleanNumber.length === 10 || cleanNumber.length === 11) {
        cleanNumber = '55' + cleanNumber;
      }
      if (!/^55\d{10,11}$/.test(cleanNumber)) {
        throw new Error('Número de WhatsApp inválido. Informe DDD e número.');
      }

      // Não inventa um chatId quando o número não existe ou a consulta falha.
      // Usa o identificador retornado pelo WhatsApp, inclusive se ele normalizar
      // a representação do telefone cadastrado.
      let resolveTimer: ReturnType<typeof setTimeout> | undefined;
      let resolvedId;
      try {
        resolvedId = await Promise.race([
          this.client.getNumberId(cleanNumber),
          new Promise<never>((_, reject) => {
            resolveTimer = setTimeout(() => reject(new Error(
              'Tempo limite ao verificar o número no WhatsApp. Tente novamente.',
            )), 10000);
          }),
        ]);
      } finally {
        clearTimeout(resolveTimer);
      }
      if (!resolvedId?._serialized) {
        throw new Error(`O número ${cleanNumber} não está cadastrado no WhatsApp. Confira o DDD e o número.`);
      }
      const chatId = resolvedId._serialized;

      console.log(`Enviando mensagem para: ${chatId}`);

      if (imageBase64) {
        // Trata formato base64 com ou sem prefixo MIME
        let base64Data = imageBase64;
        let mimeType = 'image/png';
        
        if (imageBase64.includes(';base64,')) {
          const parts = imageBase64.split(';base64,');
          const mimePart = parts[0];
          mimeType = mimePart.replace('data:', '');
          base64Data = parts[1];
        }

        const media = new MessageMedia(mimeType, base64Data, filename || 'esteira.png');
        const sent = await this.client.sendMessage(chatId, media, {
          caption: message,
          waitUntilMsgSent: true,
        });
        if (!sent) throw new Error('O WhatsApp não confirmou o envio da imagem.');
        console.log('Mensagem com imagem enviada com sucesso!');
      } else {
        const sent = await this.client.sendMessage(chatId, message, { waitUntilMsgSent: true });
        if (!sent) throw new Error('O WhatsApp não confirmou o envio da mensagem.');
        console.log('Mensagem de texto enviada com sucesso!');
      }

      return true;
    } catch (error) {
      console.error('Erro ao enviar mensagem pelo WhatsApp:', error);
      this.tratarFalhaPagina(error);
    }
  }

  /** Telefone (só dígitos) de uma conversa; para `@lid` pergunta ao WhatsApp e guarda em memória. */
  private async resolverTelefone(conversaId: string): Promise<string | null> {
    const direto = telefoneDoIdConversa(conversaId);
    if (direto || !conversaId.endsWith('@lid')) return direto;
    if (this.telefonesLid.has(conversaId)) return this.telefonesLid.get(conversaId) ?? null;
    let telefone: string | null = null;
    try {
      const [resultado] = await this.client.getContactLidAndPhone([conversaId]);
      telefone = resultado?.pn ? telefoneDoIdConversa(resultado.pn) : null;
    } catch (erro) {
      console.warn(`[WhatsApp] Não foi possível descobrir o telefone de ${conversaId}:`, erro);
      return null; // não guarda: tenta de novo na próxima mensagem
    }
    this.telefonesLid.set(conversaId, telefone);
    return telefone;
  }

  /**
   * Identificador único da conversa no Radar. O WhatsApp pode manter, para o mesmo contato,
   * uma conversa antiga pelo telefone (`@c.us`) e outra pelo `@lid`; quando ele informa o
   * `@lid` do número, as duas viram a conversa `@lid`.
   */
  private async idConversaRadar(conversaId: string): Promise<string> {
    if (!conversaId.endsWith('@c.us')) return conversaId;
    if (this.lidsTelefone.has(conversaId)) return this.lidsTelefone.get(conversaId) ?? conversaId;
    let lid: string | null = null;
    try {
      const [resultado] = await this.client.getContactLidAndPhone([conversaId]);
      lid = typeof resultado?.lid === 'string' && resultado.lid.endsWith('@lid') ? resultado.lid : null;
    } catch (erro) {
      console.warn(`[WhatsApp] Não foi possível descobrir o @lid de ${conversaId}:`, erro);
      return conversaId; // não guarda: tenta de novo na próxima mensagem
    }
    this.lidsTelefone.set(conversaId, lid);
    if (lid && !this.telefonesLid.get(lid)) this.telefonesLid.set(lid, telefoneDoIdConversa(conversaId));
    return lid ?? conversaId;
  }

  /** Converte a mensagem do whatsapp-web.js; `null` para grupos, status e avisos de sistema. */
  private async converterMensagem(msg: any): Promise<MensagemChatWhatsApp | null> {
    if (!msg?.id?._serialized || msg.isStatus) return null;
    const idWhatsApp: string | undefined = msg.fromMe ? msg.to : msg.from;
    if (!ehConversaIndividual(idWhatsApp)) return null;
    const conversaId = await this.idConversaRadar(idWhatsApp);
    // Apagada para todos: o WhatsApp já trocou o conteúdo. Serve só para marcar a gravada.
    const apagada = msg.type === 'revoked';
    const tipo = apagada ? 'outro' : classificarTipoMensagem(msg.type);
    if (!tipo) return null;
    const editadaEm = Number(msg._data?.latestEditSenderTimestampMs) || null;
    return {
      id: msg.id._serialized,
      conversaId,
      telefone: await this.resolverTelefone(conversaId),
      nomeContato: msg.fromMe ? null : (msg._data?.notifyName || null),
      deMim: !!msg.fromMe,
      tipo,
      // Em mensagens com arquivo, a biblioteca já entrega a legenda como body.
      texto: !apagada && typeof msg.body === 'string' ? msg.body : '',
      enviadaEm: (Number(msg.timestamp) || Math.floor(Date.now() / 1000)) * 1000,
      midia: apagada ? null : infoMidia(msg, tipo),
      ack: msg.fromMe ? normalizarAck(msg.ack) : null,
      citacao: apagada ? null : citacaoDaMensagem(msg._data, [idWhatsApp, conversaId]),
      encaminhada: !!msg.isForwarded,
      editadaEm: apagada ? null : editadaEm,
      ...(apagada ? { apagada: true } : {}),
    };
  }

  /** Mensagem do WhatsApp Web pelo id; erro claro se ele não a encontrar. */
  private async mensagemDoWhatsApp(mensagemId: string): Promise<any> {
    let msg: any;
    try {
      msg = await this.client.getMessageById(mensagemId);
    } catch (erro) {
      this.tratarFalhaPagina(erro);
    }
    if (!msg) throw new ErroChatWhatsApp(404, 'O WhatsApp não encontrou esta mensagem no aparelho. Ela pode ser antiga demais.');
    return msg;
  }

  async editarMensagem(mensagemId: string, texto: string): Promise<void> {
    this.exigirConexao();
    const msg = await this.mensagemDoWhatsApp(mensagemId);
    if (!msg.fromMe) throw new ErroChatWhatsApp(403, 'Só dá para editar mensagens enviadas pelo número do Radar.');
    let editada: unknown;
    try {
      editada = await msg.edit(texto);
    } catch (erro) {
      this.tratarFalhaPagina(erro);
    }
    // A biblioteca devolve nada quando o WhatsApp não permite mais editar (prazo ou tipo).
    if (!editada) {
      throw new ErroChatWhatsApp(400, 'O WhatsApp não permitiu editar esta mensagem. O prazo é de 15 minutos depois do envio.');
    }
  }

  /**
   * Apaga para todos. Não usa `Message.delete(true)` da biblioteca porque, fora do prazo,
   * ele apaga só no aparelho do Radar sem avisar: aqui a recusa vira erro.
   */
  async apagarParaTodos(mensagemId: string): Promise<void> {
    this.exigirConexao();
    let resultado: unknown;
    try {
      resultado = await this.client.pupPage.evaluate(async (id: string) => {
        const w = globalThis as any;
        const { Msg, Chat } = w.require('WAWebCollections');
        const msg = Msg.get(id) || (await Msg.getMessagesById([id]))?.messages?.[0];
        if (!msg) return 'nao-encontrada';
        if (!w.require('WAWebMsgActionCapability').canSenderRevokeMsg(msg)) return 'nao-permitido';
        const chat = Chat.get(msg.id.remote) || (await Chat.find(msg.id.remote));
        const { Cmd } = w.require('WAWebCmd');
        if (w.WWebJS.compareWwebVersions(w.Debug.VERSION, '>=', '2.3000.0')) {
          await Cmd.sendRevokeMsgs(chat, { list: [msg], type: 'message' }, { clearMedia: true });
        } else {
          await Cmd.sendRevokeMsgs(chat, [msg], { clearMedia: true, type: 'Sender' });
        }
        return 'ok';
      }, mensagemId);
    } catch (erro) {
      this.tratarFalhaPagina(erro);
    }
    if (resultado === 'nao-encontrada') {
      throw new ErroChatWhatsApp(404, 'O WhatsApp não encontrou esta mensagem no aparelho. Ela pode ser antiga demais.');
    }
    if (resultado !== 'ok') {
      throw new ErroChatWhatsApp(400, 'O WhatsApp não permitiu apagar esta mensagem para todos. O prazo pode ter passado.');
    }
  }

  async resolverNumero(telefone: string): Promise<{ conversaId: string; telefone: string | null } | null> {
    this.exigirConexao();
    let numero: unknown;
    try {
      numero = await this.client.getNumberId(telefone);
    } catch (erro) {
      this.tratarFalhaPagina(erro);
    }
    const idWhatsApp = idSerializado(numero);
    if (!idWhatsApp || !ehConversaIndividual(idWhatsApp)) return null;
    const conversaId = await this.idConversaRadar(idWhatsApp);
    return { conversaId, telefone: (await this.resolverTelefone(conversaId)) ?? telefoneDoIdConversa(idWhatsApp) };
  }

  async reagir(mensagemId: string, emoji: string): Promise<void> {
    this.exigirConexao();
    const msg = await this.mensagemDoWhatsApp(mensagemId);
    try {
      await msg.react(emoji);
    } catch (erro) {
      this.tratarFalhaPagina(erro);
    }
  }

  async encaminhar(mensagemId: string, conversaId: string): Promise<void> {
    this.exigirConexao();
    const msg = await this.mensagemDoWhatsApp(mensagemId);
    try {
      await msg.forward(conversaId);
    } catch (erro) {
      this.tratarFalhaPagina(erro);
    }
  }

  async baixarFotoPerfil(conversaId: string): Promise<Buffer | null> {
    this.exigirConexao();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let url: string | undefined;
    try {
      url = await Promise.race([
        this.client.getProfilePicUrl(conversaId) as Promise<string | undefined>,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Tempo limite ao consultar a foto no WhatsApp.')), TEMPO_LIMITE_FOTO_PERFIL_MS);
        }),
      ]);
    } catch (erro) {
      this.tratarFalhaPagina(erro);
    } finally {
      clearTimeout(timer);
    }
    if (!url) return null;
    // O link do WhatsApp expira: a imagem é baixada aqui e o link nunca vai para a tela.
    const resposta = await fetch(url, { signal: AbortSignal.timeout(TEMPO_LIMITE_FOTO_PERFIL_MS) });
    if (resposta.status === 404) return null;
    if (!resposta.ok) throw new Error(`O WhatsApp respondeu ${resposta.status} ao baixar a foto.`);
    return Buffer.from(await resposta.arrayBuffer());
  }

  async baixarMidia(mensagemId: string): Promise<ArquivoMidiaWhatsApp | null> {
    if (!this.estaConectado() || this.reaberturaPromise) return null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const msg = await this.client.getMessageById(mensagemId);
      if (!msg?.hasMedia) return null;
      const media = await Promise.race([
        msg.downloadMedia(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Tempo limite ao baixar o arquivo do WhatsApp.')), TEMPO_LIMITE_DOWNLOAD_MS);
        }),
      ]);
      if (!media?.data) return null;
      return {
        dados: Buffer.from(media.data, 'base64'),
        mime: media.mimetype || null,
        nome: media.filename || null,
      };
    } catch (erro) {
      return this.tratarFalhaPagina(erro);
    } finally {
      clearTimeout(timer);
    }
  }

  async enviarMidia(
    conversaId: string,
    anexo: AnexoEnvio,
    legenda: string,
    opcoes: OpcoesEnvioWhatsApp = {},
  ): Promise<MensagemChatWhatsApp> {
    this.exigirConexao();
    const media = new MessageMedia(anexo.mime, anexo.base64, anexo.nome, anexo.tamanho);
    let enviada: any;
    try {
      enviada = await this.client.sendMessage(conversaId, media, {
        // Mensagem de voz não aceita legenda no WhatsApp.
        caption: anexo.modo === 'voz' ? undefined : legenda || undefined,
        sendMediaAsDocument: anexo.modo === 'documento',
        sendAudioAsVoice: anexo.modo === 'voz',
        quotedMessageId: opcoes.citadaId,
        waitUntilMsgSent: true,
      });
    } catch (erro) {
      this.tratarFalhaPagina(erro);
    }
    if (!enviada) throw new Error('O WhatsApp não confirmou o envio do arquivo.');
    const mensagem = await this.converterMensagem(enviada);
    if (!mensagem) throw new Error('O WhatsApp enviou o arquivo, mas não foi possível registrá-lo no Radar.');
    return mensagem;
  }

  async enviarTexto(conversaId: string, texto: string, opcoes: OpcoesEnvioWhatsApp = {}): Promise<MensagemChatWhatsApp> {
    this.exigirConexao();
    let enviada: any;
    try {
      enviada = await this.client.sendMessage(conversaId, texto, { quotedMessageId: opcoes.citadaId, waitUntilMsgSent: true });
    } catch (erro) {
      this.tratarFalhaPagina(erro);
    }
    if (!enviada) throw new Error('O WhatsApp não confirmou o envio da mensagem.');
    const mensagem = await this.converterMensagem(enviada);
    if (!mensagem) throw new Error('O WhatsApp enviou a mensagem, mas não foi possível registrá-la no Radar.');
    return mensagem;
  }

  async listarConversasRecentes(limite: number): Promise<ConversaRecenteWhatsApp[]> {
    if (!this.estaConectado()) return [];
    const chats: any[] = await this.client.getChats();
    const recentes = chats
      .filter((chat) => !chat.isGroup && ehConversaIndividual(chat.id?._serialized))
      .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
      .slice(0, limite);
    // Conversas do WhatsApp do mesmo contato (telefone e @lid) viram uma só, somando as não lidas.
    const porConversa = new Map<string, ConversaRecenteWhatsApp>();
    for (const chat of recentes) {
      const idWhatsApp: string = chat.id._serialized;
      const conversaId = await this.idConversaRadar(idWhatsApp);
      const naoLidas = Number(chat.unreadCount) || 0;
      const existente = porConversa.get(conversaId);
      if (existente) {
        existente.naoLidas += naoLidas;
        existente.idsWhatsApp?.push(idWhatsApp);
      } else {
        porConversa.set(conversaId, { conversaId, naoLidas, idsWhatsApp: [idWhatsApp] });
      }
    }
    return [...porConversa.values()];
  }

  async buscarMensagens(conversaId: string, limite: number): Promise<MensagemChatWhatsApp[]> {
    if (!this.estaConectado()) return [];
    const chat = await this.client.getChatById(conversaId);
    const mensagens: any[] = await chat.fetchMessages({ limit: limite });
    const convertidas: MensagemChatWhatsApp[] = [];
    for (const msg of mensagens) {
      const mensagem = await this.converterMensagem(msg);
      if (mensagem) convertidas.push(mensagem);
    }
    return convertidas;
  }

  async takeScreenshot(): Promise<string | null> {
    if (this.client && this.client.pupPage) {
      try {
        const screenshot = await this.client.pupPage.screenshot({ encoding: 'base64' });
        return screenshot;
      } catch (err) {
        console.error('Erro ao tirar screenshot do Puppeteer:', err);
        return null;
      }
    }
    return null;
  }
}
