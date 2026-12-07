// Reordena a esteira de temas: qualquer tema recém-ensinado que esteja "fora
// de sequência" (mais à frente que o próximo tema pendente) é puxado para
// ficar logo após o último tema já ensinado — mantendo os temas ensinados
// sempre como um prefixo contíguo, mesmo quando são ensinados em ocorrências
// separadas (uma por vez), e não só quando vários são marcados de uma vez na
// mesma ocorrência.
// Ex.: temas ensinados hoje = [Videotelemetria], já ensinados antes = [0,1] →
// Videotelemetria (originalmente na posição 6) é movido para a posição 2.
//
// "Início" e os temas finais são âncoras fixas: "Validação do conhecimento"
// seguida de "Certificado Systemsat" fecham a esteira quando presentes; esteiras
// antigas continuam usando "Conclusão". As âncoras não entram no embaralhamento
// e nenhum tema é movido para fora desses limites.
//
// Validação e certificado só contam como feitos com a validação aprovada de fato
// (`opcoes.validacaoAprovada`): a data deles pode ser só a prevista pelo "Gerar
// planejamento", e uma data prevista não pode concluir a esteira. "Conclusão" das
// esteiras antigas continua valendo pela data.
import { indicesTemasFinais, isTemaRegistradoPelaValidacao } from '../../../server/src/domain/validacaoConhecimento.ts';

const normalizarTema = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function reordenarTemasEnsinados(
  linhasTema: string[],
  linhasData: string[],
  indicesEnsinados: number[],
  dataStr: string,
  currentPhase?: number,
  linhasReagendamentos: number[] = [],
  opcoes: { validacaoAprovada?: boolean } = {},
): { newTemas: string[]; newDatas: string[]; newReagendamentos: number[]; ultimoIndice: number } {
  // Filtra tema e data juntos: linhas vazias não são fases pendentes.
  const indicesValidos = linhasTema.flatMap((tema, indice) => tema.trim() ? [indice] : []);
  linhasData = indicesValidos.map((indice) => linhasData[indice] ?? "");
  linhasReagendamentos = indicesValidos.map((indice) => linhasReagendamentos[indice] ?? 0);
  linhasTema = indicesValidos.map((indice) => linhasTema[indice]);
  indicesEnsinados = indicesEnsinados.map((indice) => indicesValidos.indexOf(indice)).filter((indice) => indice !== -1);

  const idxInicio = linhasTema.findIndex((t) => normalizarTema(t) === "inicio");
  const idxFinais = indicesTemasFinais(linhasTema);
  const ehAncora = (idx: number) => idx === idxInicio || idxFinais.includes(idx);

  const inicioItem =
    idxInicio !== -1
      ? {
          tema: linhasTema[idxInicio],
          data: linhasData[idxInicio] ?? "",
          reagendamentos: linhasReagendamentos[idxInicio] ?? 0,
        }
      : null;
  // Âncoras finais na ordem em que fecham a esteira (validação, depois certificado).
  const finaisItens = idxFinais.map((idx) => ({
    idx,
    tema: linhasTema[idx],
    data: linhasData[idx] ?? "",
    reagendamentos: linhasReagendamentos[idx] ?? 0,
  }));

  // "Meio": todos os temas exceto as âncoras fixas — é nele que a reordenação por sequência ocorre
  const newTemas = linhasTema.filter((_, idx) => !ehAncora(idx));
  const newDatas = linhasTema
    .map((_, idx) => idx)
    .filter((idx) => !ehAncora(idx))
    .map((idx) => linhasData[idx] ?? "");
  const newReagendamentos = linhasTema
    .map((_, idx) => idx)
    .filter((idx) => !ehAncora(idx))
    .map((idx) => linhasReagendamentos[idx] ?? 0);

  // Fronteira atual: quantos temas do meio já foram efetivamente ensinados.
  // `currentPhase` (quando informado) é a fonte confiável — é o mesmo índice já
  // persistido na empresa e mantido por todos os fluxos que marcam temas como
  // ensinados. Não usamos presença de data para inferir isso: "Gerar
  // planejamento" (Esteira.tsx) preenche datas futuras em todas as fases como
  // previsão, não como registro de tema já ministrado, e uma varredura por data
  // trataria esse planejamento como progresso real. Para registros antigos sem
  // `currentPhase` definido, cai no comportamento anterior (varredura por data).
  let frontIndex: number;
  if (currentPhase !== undefined) {
    const offsetInicio = inicioItem ? 1 : 0;
    frontIndex = Math.max(
      0,
      Math.min(newDatas.length, currentPhase - offsetInicio + 1),
    );
  } else {
    frontIndex = 0;
    while (frontIndex < newDatas.length && newDatas[frontIndex].trim() !== "") {
      frontIndex++;
    }
  }

  // Processa os temas ensinados nesta ocorrência em ordem crescente de índice original
  const indicesOrdenados = [...indicesEnsinados].sort((a, b) => a - b);

  for (const idxOriginal of indicesOrdenados) {
    const temaAlvo = linhasTema[idxOriginal];
    const normalizado = normalizarTema(temaAlvo);

    if (normalizado === "inicio") {
      if (inicioItem && inicioItem.data.trim() === "")
        inicioItem.data = dataStr;
      continue;
    }
    const finalItem = finaisItens.find((item) => item.idx === idxOriginal);
    if (finalItem) {
      if (finalItem.data.trim() === "") finalItem.data = dataStr;
      continue;
    }

    const posAtual = newTemas.findIndex(
      (t) => normalizarTema(t) === normalizado,
    );

    if (posAtual === -1 || posAtual < frontIndex) {
      // Já processado/ensinado antes (ou tema duplicado) — não retrocede a fronteira
      continue;
    }

    newDatas[posAtual] = dataStr;

    if (posAtual > frontIndex) {
      const [tRemovido] = newTemas.splice(posAtual, 1);
      const [dRemovido] = newDatas.splice(posAtual, 1);
      const [reagendamentosRemovidos] = newReagendamentos.splice(posAtual, 1);
      newTemas.splice(frontIndex, 0, tRemovido);
      newDatas.splice(frontIndex, 0, dRemovido);
      newReagendamentos.splice(frontIndex, 0, reagendamentosRemovidos);
    }

    frontIndex++;
  }

  const temasFinais = [
    ...(inicioItem ? [inicioItem.tema] : []),
    ...newTemas,
    ...finaisItens.map((item) => item.tema),
  ];
  const datasFinais = [
    ...(inicioItem ? [inicioItem.data] : []),
    ...newDatas,
    ...finaisItens.map((item) => item.data),
  ];
  const reagendamentosFinais = [
    ...(inicioItem ? [inicioItem.reagendamentos] : []),
    ...newReagendamentos,
    ...finaisItens.map((item) => item.reagendamentos),
  ];

  // Última posição (no array final) que faz parte do progresso já concluído.
  // "Início" conta como concluída assim que ocupa a posição fixa (não trava o
  // progresso dos demais temas por falta da própria data — empresas antigas
  // podem nunca ter tido essa data preenchida). Os temas finais só contam quando
  // todos os temas do meio já estiverem preenchidos, em sequência e cada um com data;
  // validação e certificado exigem ainda a aprovação (ver o cabeçalho).
  let ultimoIndice = (inicioItem ? 1 : 0) + frontIndex - 1;
  if (frontIndex === newTemas.length) {
    for (const item of finaisItens) {
      if (item.data.trim() === "") break;
      if (isTemaRegistradoPelaValidacao(item.tema) && !opcoes.validacaoAprovada) break;
      ultimoIndice++;
    }
  }

  return {
    newTemas: temasFinais,
    newDatas: datasFinais,
    newReagendamentos: reagendamentosFinais,
    ultimoIndice,
  };
}
