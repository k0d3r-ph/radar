/**
 * Drops do Conhecimento (https://universidade.systemsat.com.br/wiki/drops) para os Materiais do
 * chat: lista e carga, usadas por scripts/importarDrops.ts (produção) e
 * scripts/seedMateriaisEmulador.ts (banco local). Ver server/WHATSAPP_CHAT.md, seção Materiais.
 */
import type { MateriaisRepository } from '../src/infrastructure/postgres/MateriaisRepository.js';
import { validarImagemMaterial, validarLinkMaterial, type ImagemMaterial } from '../src/domain/materiaisChat.js';

const ORIGEM_CAPAS = 'https://universidade.systemsat.com.br/pages/wiki/drops/';

/**
 * Cada Drop vai para a seção de imagens do mesmo assunto (na tela, os Drops aparecem num bloco
 * próprio, abaixo das imagens). Os nomes precisam ser os de produção; seção que não existir é
 * criada (a simulação mostra com "+ seção"). [título, arquivo da capa, vídeo].
 */
export const MANIFESTO_DROPS: Array<{ secao: string; itens: Array<[string, string, string]> }> = [
  { secao: 'Cadastro de veículo e rastreador', itens: [
    ['Cadastro de veículos para o Global Bus', 'globalbus-cadastro-veiculo.jpg', 'https://www.youtube.com/watch?v=ujRLZl5uIW8'],
  ] },
  { secao: 'Comunicação do rastreador', itens: [
    ['Envio de comando: Cliente', 'envio-de-comando-cliente.jpg', 'https://www.youtube.com/watch?v=IoLMhwh6HUc'],
    ['Envio de comando: Central', 'envio-de-comando-central.jpg', 'https://www.youtube.com/watch?v=q-JA5XxRqVo'],
    ['Envio de comando em massa', 'envio-de-comando-massa.jpg', 'https://www.youtube.com/watch?v=QTi6h1Exb3g'],
  ] },
  { secao: 'Áreas', itens: [
    ['Cadastro de Área', 'regra-cadastro-area.jpg', 'https://www.youtube.com/watch?v=NiGUpOGpMmc'],
  ] },
  { secao: 'Regras', itens: [
    ['Regra com telemetria', 'regra-telemetria.jpg', 'https://www.youtube.com/watch?v=Tc22YoM6WCw'],
    ['Regra com evento', 'regra-evento.jpg', 'https://www.youtube.com/watch?v=_PoIvbGTIQs'],
  ] },
  { secao: 'Relatórios', itens: [
    ['Relatório Geral', 'relatorio-geral.jpg', 'https://www.youtube.com/watch?v=zn_1NNeWpVg'],
    ['Alertas e Notificações', 'relatorio-alertas.jpg', 'https://www.youtube.com/watch?v=YtI3ycQegrw'],
    ['Relatório BDV', 'relatorio-bdv.jpg', 'https://www.youtube.com/watch?v=9NAigEuMVS4'],
    ['Relatório Passagem por áreas', 'relatorio-passagem-areas.jpg', 'https://www.youtube.com/watch?v=g362Cn6HgRk'],
    ['Global Bus: disponibilidade de frota', 'globalbus-disponibilidade-frota.jpg', 'https://www.youtube.com/watch?v=LdMkZ4fLnnM'],
  ] },
  // Sem seção de imagens equivalente: viram seções novas, só com Drops.
  { secao: 'Abastecimento', itens: [
    ['Não tem cálculo de eficiência. O que fazer?', 'abastecimento-sem-eficiencia.jpg', 'https://www.youtube.com/watch?v=f1E2gaYvAyY'],
    ['Abastecimento: benefícios e relatório', 'abastecimento-beneficio-relatorio.jpg', 'https://www.youtube.com/watch?v=jon6-Ixrhew'],
    ['Como calcular a eficiência do abastecimento', 'abastecimento-calculo.jpg', 'https://www.youtube.com/watch?v=flygh7zNiJ4'],
  ] },
  { secao: 'Cadastro de pessoas', itens: [
    ['Reset de senha', 'pessoa-reset-de-senha.jpg', 'https://www.youtube.com/watch?v=dIR3WWKPHME'],
    ['Perfis de acesso dos usuários', 'pessoa-perfil-de-acesso.jpg', 'https://www.youtube.com/watch?v=sxi8Q_3ZlPg'],
    ['Restrição de unidades rastreadas', 'pessoa-restrição-de-unidades-rastreadas.jpg', 'https://www.youtube.com/watch?v=h2VO3F4ediY'],
  ] },
];

async function baixarCapa(arquivo: string): Promise<ImagemMaterial> {
  const resposta = await fetch(ORIGEM_CAPAS + encodeURIComponent(arquivo));
  if (!resposta.ok) throw new Error(`capa ${arquivo}: HTTP ${resposta.status}`);
  return validarImagemMaterial(Buffer.from(await resposta.arrayBuffer()).toString('base64'));
}

/**
 * Cria os Drops que faltam, cada um no fim da sua seção (seção que não existir é criada).
 * Baixa e valida todas as capas antes de gravar a primeira. Pula o título que já existe na seção.
 */
export async function carregarDrops(
  repo: MateriaisRepository,
  { simular = false, log = console.log }: { simular?: boolean; log?: (linha: string) => void } = {},
): Promise<{ criados: number; pulados: number }> {
  const capas = new Map<string, ImagemMaterial>();
  for (const { itens } of MANIFESTO_DROPS) {
    for (const [, arquivo, link] of itens) {
      validarLinkMaterial(link);
      capas.set(arquivo, await baixarCapa(arquivo));
    }
  }
  const existentes = await repo.listar();
  let criados = 0;
  let pulados = 0;
  for (const { secao, itens } of MANIFESTO_DROPS) {
    let atual = existentes.find((s) => s.nome === secao);
    if (!atual) {
      log(`+ seção ${secao}`);
      atual = simular ? { id: '', nome: secao, ordem: 0, itens: [] } : await repo.criarSecao(secao);
    }
    for (const [titulo, arquivo, link] of itens) {
      if (atual.itens.some((i) => i.titulo === titulo)) {
        pulados += 1;
        continue;
      }
      const capa = capas.get(arquivo)!;
      log(`  + ${titulo}  (${(capa.dados.length / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} KB) → ${link}`);
      if (!simular) await repo.criarItem(atual.id, titulo, capa, 'Drops do Conhecimento', link);
      criados += 1;
    }
  }
  return { criados, pulados };
}
