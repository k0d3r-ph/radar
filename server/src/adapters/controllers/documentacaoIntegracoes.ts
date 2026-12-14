import {
  DESCRICAO_ESCOPOS, DESCRICAO_EVENTOS, ESCOPOS_INTEGRACAO, ESPERAS_REENVIO_MS, EVENTO_TESTE, EVENTOS_INTEGRACAO,
  LIMITE_DESCRICAO_ATUALIZACAO,
} from '../../domain/integracoes.js';

export const LIMITE_REQUISICOES_POR_MINUTO = 300;

const exemploCliente = {
  id: 'Xk3pQ9aLm2',
  nome: 'Central Exemplo Rastreamento',
  idCentral: '4521',
  responsavel: 'Ana Souza',
  csResponsavel: 'Bruno Lima',
  tipoEsteira: 'Fast',
  produto: 'Pro',
  dataEntrada: '2026-10-01',
  situacao: {
    suspenso: false, cancelado: false, riscoChurn: true, ongoing: false, concluido: false,
    dataSuspensao: null, pendencia: null,
  },
  atualizadoEm: '2026-12-14T13:02:11.000Z',
};

const exemploOcorrencia = {
  id: 'aB12cD34eF56gH78iJ90',
  numero: '#1542',
  cliente: { id: 'Xk3pQ9aLm2', nome: 'Central Exemplo Rastreamento', idCentral: '4521' },
  tipo: 'Problema',
  departamento: 'Suporte',
  descricao: 'Cliente relatou que os relatórios de rota não abrem.',
  responsavel: 'Carlos Pereira',
  temas: ['Relatórios'],
  dataOcorrencia: '2026-12-12T17:30:00.000Z',
  criadaEm: '2026-12-12T17:31:05.000Z',
  atualizadaEm: '2026-12-13T12:00:00.000Z',
  origem: 'radar',
  alertaChurn: false,
  retirouAlertaChurn: false,
  suspendeuCliente: false,
  cancelouCliente: false,
  retornouEsteira: false,
  chamado: { aberto: true, descricao: 'Relatório de rotas fora do ar', link: null },
  atualizacoes: [
    { descricao: 'Chamado aberto com o time de produto.', em: '2026-12-12T18:00:00.000Z', autor: 'Carlos Pereira', origem: 'radar', sistema: null, idExterno: null },
    { descricao: 'CS entrou em contato e o cliente confirmou a correção.', em: '2026-12-13T12:00:00.000Z', autor: 'Bruno Lima', origem: 'integracao', sistema: 'Sistema do CS', idExterno: 'cs-98765' },
  ],
};

const exemploEvento = {
  id: 'evt_381',
  tipo: 'cliente.risco_churn',
  criadoEm: '2026-12-14T13:03:00.000Z',
  idCentral: '4521',
  dados: { cliente: exemploCliente },
};

const minutos = (ms: number) => (ms >= 3_600_000 ? `${ms / 3_600_000} h` : `${ms / 60_000} min`);

/** Documentação da API em JSON (GET /api/integracoes/v1, público) — a tela Integrações exibe a mesma. */
export function documentacaoIntegracoes(baseUrl: string) {
  return {
    nome: 'API de integrações do Radar',
    versao: 'v1',
    baseUrl: `${baseUrl}/api/integracoes/v1`,
    formato: 'Todas as respostas são JSON (UTF-8). Datas e horas em ISO 8601 (UTC); datas sem horário em AAAA-MM-DD (horário de Brasília).',
    autenticacao: {
      descricao: 'Envie a chave de API criada pelo Master do Radar em toda requisição. A chave aparece uma única vez, ao ser criada; guarde-a em local seguro.',
      cabecalho: 'Authorization: Bearer <chave>',
      alternativa: 'X-Api-Key: <chave>',
      escopos: ESCOPOS_INTEGRACAO.map(escopo => ({ escopo, descricao: DESCRICAO_ESCOPOS[escopo] })),
    },
    limites: {
      requisicoesPorMinuto: LIMITE_REQUISICOES_POR_MINUTO,
      observacao: 'Acima do limite a API responde 429 com o cabeçalho Retry-After (segundos).',
    },
    erros: {
      formato: { erro: { codigo: 'central_nao_encontrada', mensagem: 'Nenhum cliente do Radar tem o IdCentral 4521.' } },
      status: {
        400: 'Requisição inválida (veja "codigo" e "mensagem").',
        401: 'Chave ausente, inválida ou revogada.',
        403: 'A chave não tem a permissão (escopo) exigida.',
        404: 'Recurso não encontrado.',
        429: 'Limite de requisições excedido.',
        503: 'Serviço temporariamente indisponível; tente novamente.',
      },
    },
    endpoints: [
      {
        metodo: 'GET',
        caminho: '/centrais/{idCentral}',
        escopo: 'ocorrencias:ler',
        descricao: 'Clientes do Radar vinculados ao IdCentral, com a situação na esteira (suspensão, cancelamento, risco de churn, ongoing, conclusão e pendência).',
        exemploResposta: { idCentral: '4521', clientes: [exemploCliente] },
      },
      {
        metodo: 'GET',
        caminho: '/centrais/{idCentral}/ocorrencias',
        escopo: 'ocorrencias:ler',
        descricao: 'Ocorrências dos clientes do IdCentral, da mais recente para a mais antiga, com as atualizações de cada uma.',
        parametros: {
          desde: 'Opcional. ISO 8601. Só ocorrências criadas ou alteradas a partir deste instante (para sincronização incremental).',
          pagina: 'Opcional. Padrão 1.',
          limite: 'Opcional. Itens por página, de 1 a 500. Padrão 100.',
        },
        exemploResposta: {
          idCentral: '4521',
          clientes: [{ id: exemploCliente.id, nome: exemploCliente.nome }],
          total: 1, pagina: 1, limite: 100,
          ocorrencias: [exemploOcorrencia],
        },
      },
      {
        metodo: 'GET',
        caminho: '/ocorrencias/{id}',
        escopo: 'ocorrencias:ler',
        descricao: 'Uma ocorrência pelo id do Radar.',
        exemploResposta: { ocorrencia: exemploOcorrencia },
      },
      {
        metodo: 'POST',
        caminho: '/ocorrencias/{id}/atualizacoes',
        escopo: 'ocorrencias:atualizar',
        descricao: 'Registra uma atualização na ocorrência do Radar. As atualizações existentes nunca são alteradas. A equipe do Radar recebe um aviso na tela.',
        corpo: {
          descricao: `Obrigatório. Texto da atualização (até ${LIMITE_DESCRICAO_ATUALIZACAO} caracteres).`,
          autor: 'Opcional. Nome de quem fez a atualização no seu sistema (até 120 caracteres). Sem ele, aparece o nome da chave.',
          idExterno: 'Opcional, recomendado. Id da atualização no seu sistema: reenviar o mesmo idExterno não duplica a atualização (responde 200 com "criada": false).',
        },
        exemploCorpo: { descricao: 'CS entrou em contato e o cliente confirmou a correção.', autor: 'Bruno Lima', idExterno: 'cs-98765' },
        exemploResposta: { criada: true, ocorrencia: exemploOcorrencia },
        status: { 201: 'Atualização registrada.', 200: 'Mesmo idExterno já registrado; nada foi alterado.' },
      },
      {
        metodo: 'GET',
        caminho: '/eventos',
        escopo: 'ocorrencias:ler',
        descricao: 'Eventos da esteira em ordem crescente (os mesmos enviados aos webhooks). Use para conferir ou recuperar o que não chegou pelo webhook. Ficam disponíveis por 30 dias.',
        parametros: {
          depois: 'Opcional. Número do último evento já processado (o número de "evt_381" é 381). Padrão 0.',
          limite: 'Opcional. De 1 a 500. Padrão 100.',
        },
        exemploResposta: { eventos: [exemploEvento], proximo: 381 },
      },
    ],
    webhooks: {
      descricao: 'Quando a chave tem uma URL de webhook, o Radar envia um POST JSON a cada evento escolhido. Responda com HTTP 2xx em até 10 segundos; processe de forma assíncrona se precisar de mais tempo.',
      deteccao: 'As mudanças são verificadas a cada minuto; o evento pode chegar até cerca de 1 minuto depois da alteração no Radar.',
      cabecalhos: {
        'X-Radar-Evento': 'Tipo do evento, ex.: cliente.suspenso.',
        'X-Radar-Entrega': 'Id do evento (evt_<número>); use para ignorar entregas repetidas.',
        'X-Radar-Tentativa': 'Número da tentativa (1 na primeira).',
        'X-Radar-Assinatura': 't=<segundos>,v1=<hex>: HMAC-SHA256 de "<segundos>.<corpo bruto>" com o segredo do webhook.',
      },
      assinatura: {
        algoritmo: 'HMAC-SHA256',
        mensagemAssinada: '<t>.<corpo bruto da requisição>',
        exemploNode: [
          "const crypto = require('crypto');",
          'function assinaturaValida(corpoBruto, cabecalho, segredo) {',
          "  const partes = Object.fromEntries(cabecalho.split(',').map(p => p.split('=')));",
          '  if (Math.abs(Date.now() / 1000 - Number(partes.t)) > 300) return false;',
          "  const esperado = crypto.createHmac('sha256', segredo).update(`${partes.t}.${corpoBruto}`).digest('hex');",
          "  return crypto.timingSafeEqual(Buffer.from(esperado, 'hex'), Buffer.from(partes.v1, 'hex'));",
          '}',
        ].join('\n'),
      },
      reenvio: {
        descricao: `Se a resposta não for 2xx, o Radar tenta de novo após ${ESPERAS_REENVIO_MS.map(minutos).join(', ')} (${ESPERAS_REENVIO_MS.length + 1} tentativas no total). Uma entrega pode chegar mais de uma vez: trate pelo id do evento.`,
      },
      eventos: [
        ...EVENTOS_INTEGRACAO.map(tipo => ({ tipo, descricao: DESCRICAO_EVENTOS[tipo] })),
        { tipo: EVENTO_TESTE, descricao: 'Enviado pelo botão "Testar webhook" na tela Integrações do Radar.' },
      ],
      exemploCorpo: exemploEvento,
    },
  };
}
