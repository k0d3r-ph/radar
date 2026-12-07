import express from 'express';
import { criarAppBase } from './expressBase.js';
import { WhatsAppController } from '../../adapters/controllers/WhatsAppController.js';
import type { ChatWhatsAppController } from '../../adapters/controllers/ChatWhatsAppController.js';
import type { MateriaisController } from '../../adapters/controllers/MateriaisController.js';
import type { MensagensAutomaticasController } from '../../adapters/controllers/MensagensAutomaticasController.js';
import { WhatsAppWebClient } from '../whatsapp/WhatsAppWebClient.js';
import { AutenticadorRadar, PERFIS_GESTORES, PERFIS_RADAR } from '../../adapters/middlewares/autenticacaoRadar.js';

/**
 * Processo do bot do WhatsApp: só as rotas que dependem do cliente Puppeteer/
 * Chromium. CSAT, ocorrências, sincronização, IA, Centrais e gestão de usuários
 * ficam no processo leve (ver apiExpress.ts) para não competir por CPU/memória
 * com o Chromium.
 */
export function createExpressApp(
  controller: WhatsAppController,
  whatsappService: WhatsAppWebClient,
  autenticador: AutenticadorRadar,
  chat?: ChatWhatsAppController,
  materiais?: MateriaisController,
  mensagensAutomaticas?: MensagensAutomaticasController,
): express.Express {
  const app = criarAppBase();

  // Chat (ver server/WHATSAPP_CHAT.md): só master e treinador, os mesmos perfis do socket.
  if (chat) {
    const gestores = autenticador.exigir(PERFIS_GESTORES);
    app.get('/api/whatsapp/conversas', gestores, (req, res) => chat.conversas(req, res));
    app.post('/api/whatsapp/conversas', gestores, (req, res) => chat.iniciarConversa(req, res));
    app.delete('/api/whatsapp/conversas/:id', gestores, (req, res) => chat.excluirConversa(req, res));
    app.get('/api/whatsapp/plantao', gestores, (req, res) => chat.plantao(req, res));
    app.put('/api/whatsapp/plantao/:uid', gestores, (req, res) => chat.definirPlantao(req, res));
    app.get('/api/whatsapp/conversas/:id/mensagens', gestores, (req, res) => chat.mensagens(req, res));
    app.post('/api/whatsapp/conversas/:id/mensagens', gestores, (req, res) => chat.enviar(req, res));
    app.post('/api/whatsapp/conversas/:id/lida', gestores, (req, res) => chat.marcarLida(req, res));
    app.put('/api/whatsapp/conversas/:id/nome', gestores, (req, res) => chat.renomearConversa(req, res));
    app.post('/api/whatsapp/conversas/:id/resumo', gestores, (req, res) => chat.resumir(req, res));
    app.post('/api/whatsapp/mensagens/:mensagemId/transcricao', gestores, (req, res) => chat.transcrever(req, res));
    app.get('/api/whatsapp/conversas/:id/foto', gestores, (req, res) => chat.foto(req, res));
    app.post('/api/whatsapp/conversas/:id/midias', gestores, (req, res) => chat.enviarMidia(req, res));
    app.get('/api/whatsapp/midias/:mensagemId', gestores, (req, res) => chat.midia(req, res));
    app.patch('/api/whatsapp/mensagens/:mensagemId', gestores, (req, res) => chat.editar(req, res));
    app.delete('/api/whatsapp/mensagens/:mensagemId', gestores, (req, res) => chat.apagar(req, res));
    app.post('/api/whatsapp/mensagens/:mensagemId/encaminhar', gestores, (req, res) => chat.encaminhar(req, res));
    app.post('/api/whatsapp/mensagens/:mensagemId/reacao', gestores, (req, res) => chat.reagir(req, res));

    // Materiais: imagens de apoio em seções, editadas e enviadas pelos mesmos perfis.
    if (materiais) {
      app.get('/api/whatsapp/materiais', gestores, materiais.listar);
      app.get('/api/whatsapp/materiais/itens/:id/arquivo', gestores, (req, res) => materiais.imagem(req, res));
      app.post('/api/whatsapp/materiais/secoes', gestores, materiais.criarSecao);
      app.put('/api/whatsapp/materiais/secoes/ordem', gestores, materiais.ordenarSecoes);
      app.patch('/api/whatsapp/materiais/secoes/:id', gestores, materiais.renomearSecao);
      app.delete('/api/whatsapp/materiais/secoes/:id', gestores, materiais.excluirSecao);
      app.put('/api/whatsapp/materiais/secoes/:id/ordem', gestores, materiais.ordenarItens);
      app.post('/api/whatsapp/materiais/itens', gestores, materiais.adicionarImagem);
      app.patch('/api/whatsapp/materiais/itens/:id', gestores, materiais.alterarItem);
      app.delete('/api/whatsapp/materiais/itens/:id', gestores, materiais.excluirItem);
      app.post('/api/whatsapp/conversas/:id/materiais', gestores, materiais.enviar);
    }

    // Mensagens automáticas (fora do expediente, feriados...): cadastro pelos mesmos perfis.
    if (mensagensAutomaticas) {
      app.get('/api/whatsapp/mensagens-automaticas', gestores, mensagensAutomaticas.listar);
      app.post('/api/whatsapp/mensagens-automaticas', gestores, mensagensAutomaticas.criar);
      app.put('/api/whatsapp/mensagens-automaticas/:id', gestores, mensagensAutomaticas.atualizar);
      app.delete('/api/whatsapp/mensagens-automaticas/:id', gestores, mensagensAutomaticas.excluir);
      app.get('/api/whatsapp/feriados', gestores, mensagensAutomaticas.feriadosDoAno);
      app.post('/api/whatsapp/feriados', gestores, mensagensAutomaticas.criarFeriado);
      app.put('/api/whatsapp/feriados/nacionais/:codigo/:ano', gestores, mensagensAutomaticas.editarFeriadoNacional);
      app.delete('/api/whatsapp/feriados/nacionais/:codigo/:ano', gestores, mensagensAutomaticas.excluirFeriadoNacional);
      app.post('/api/whatsapp/feriados/nacionais/:codigo/:ano/restaurar', gestores, mensagensAutomaticas.restaurarFeriadoNacional);
      app.put('/api/whatsapp/feriados/:id', gestores, mensagensAutomaticas.atualizarFeriado);
      app.delete('/api/whatsapp/feriados/:id', gestores, mensagensAutomaticas.excluirFeriado);
    }
  }

  // Status e desconexão: mesmos perfis da tela /whatsapp. O status traz o número conectado e o QR Code.
  app.get('/api/whatsapp/status', autenticador.exigir(PERFIS_GESTORES), (req, res) => controller.status(req, res));
  app.post('/api/whatsapp/send', autenticador.exigir(PERFIS_RADAR), (req, res) => controller.send(req, res));
  app.post('/api/whatsapp/disconnect', autenticador.exigir(PERFIS_GESTORES), (req, res) => controller.disconnect(req, res));

  // Depuração do Puppeteer: a imagem mostra as conversas abertas no WhatsApp Web.
  app.get('/api/whatsapp/screenshot', autenticador.exigir(['master']), async (req, res) => {
    try {
      const screenshot = await whatsappService.takeScreenshot();
      if (screenshot) {
        const img = Buffer.from(screenshot, 'base64');
        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Content-Length': img.length,
          'Cache-Control': 'no-store',
        });
        res.end(img);
      } else {
        res.status(404).json({ error: 'Nenhum screenshot disponível. Cliente pode não estar inicializado.' });
      }
    } catch (err: any) {
      res.status(500).json({ error: 'Erro ao obter screenshot', details: err.message });
    }
  });

  return app;
}
