import type { IaChat } from '../../application/use-cases/ChatWhatsApp.js';
import { ErroChatWhatsApp } from '../../domain/whatsappChat.js';
import { GeminiIndisponivelError, GeminiTempoEsgotadoError, gerarTextoGemini, sobrecargaGemini } from './gemini.js';

const PROMPT_TRANSCRICAO = `Transcreva fielmente a fala deste áudio de WhatsApp, em português do Brasil.
Responda só com a transcrição, sem comentários, títulos ou aspas. Mantenha números, nomes e termos técnicos como foram ditos e use pontuação para facilitar a leitura.
Se não houver fala compreensível, responda exatamente: [sem fala compreensível]`;

/** O Gemini aceita o tipo sem parâmetros ("audio/ogg", não "audio/ogg; codecs=opus"). */
function mimeAudio(mime: string): string {
  const base = mime.split(';')[0].trim().toLowerCase();
  return base.startsWith('audio/') ? base : 'audio/ogg';
}

/** Erros do Gemini em mensagens que a tela pode mostrar. */
function traduzirErro(erro: unknown): never {
  if (erro instanceof ErroChatWhatsApp) throw erro;
  if (erro instanceof GeminiIndisponivelError) {
    throw new ErroChatWhatsApp(503, 'A IA não está configurada no servidor. Avise o administrador do Radar.');
  }
  if (sobrecargaGemini(erro)) {
    throw new ErroChatWhatsApp(503, 'A IA está com muita demanda agora. Tente de novo em alguns instantes.');
  }
  if (erro instanceof GeminiTempoEsgotadoError) {
    throw new ErroChatWhatsApp(503, 'A IA demorou demais para responder. Tente de novo.');
  }
  console.error('[Chat WhatsApp] Erro da IA:', erro instanceof Error ? erro.message : erro);
  throw new ErroChatWhatsApp(503, 'Não foi possível falar com a IA agora. Tente de novo.');
}

/** IA do chat pelo Gemini (mesma chave e modelos dos outros recursos de IA do Radar). */
export class IaChatGemini implements IaChat {
  async transcreverAudio(audio: { dados: Buffer; mime: string }): Promise<string> {
    try {
      return await gerarTextoGemini(
        [{ inlineData: { mimeType: mimeAudio(audio.mime), data: audio.dados.toString('base64') } }, { text: PROMPT_TRANSCRICAO }],
        { prazoMs: 45_000, esperaReservaMs: 15_000 },
      );
    } catch (erro) {
      return traduzirErro(erro);
    }
  }

  async gerarTexto(prompt: string): Promise<string> {
    try {
      return await gerarTextoGemini(prompt, { prazoMs: 45_000, esperaReservaMs: 12_000 });
    } catch (erro) {
      return traduzirErro(erro);
    }
  }
}
