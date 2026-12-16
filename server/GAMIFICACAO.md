# Pontuações da Gamificação

## Configuração (Master)

Na tela **Gamificação**, o Master usa **Configurar pontuações** para:

- alterar os pontos das ações existentes (Treinamento realizado, Nova documentação, Atualização de documentação, Ferramenta/automação, Chamado por falha de treinamento);
- definir os pontos das ações automáticas (Gol no prazo, Gol fora do prazo, Validação do conhecimento aprovada) e a data a partir da qual elas valem;
- criar ações manuais novas (nome, descrição, pontos) e desativá-las no lançamento. Uma ação criada não é apagada, só desativada, para os lançamentos antigos manterem o nome.

A configuração fica em `configuracoes/pontuacaoGamificacao` (gravação só do Master, conforme `regrasAcessoDados.ts`). A leitura e a validação estão em `server/src/domain/pontuacaoGamificacao.ts`, usado pelo navegador e pela API. Sem documento, valem os valores de fábrica.

**Os valores novos valem só para os próximos lançamentos.** Editar um treinamento já lançado mantém os pontos dele; só cancelado/ausente zera.

O "Treinamento realizado" configurado é usado pelo Histórico, pela tela de Gamificação e pela conclusão da Validação do conhecimento (`GerenciarValidacaoConhecimento`). O desconto por contato do Suporte (`desconto_suporte`) segue a regra própria do SSX Desk e não é configurado aqui.

## Pesos do Próximo cliente (Master)

No modal **Próximo cliente**, o Master usa **Calibrar pesos** para definir as faixas da carga de cada treinador (vence a menor carga):

- **Treinamentos realizados**: faixas por idade em dias (ex.: até 10, 11 a 15, 16 a 30), cada uma com um peso. A última faixa define a janela; treinamentos mais antigos não contam. Cancelados e ausentes nunca entram.
- **Clientes na esteira, por progresso**: faixas por percentual (até 99%), cada uma com um peso; acima da última faixa o cliente vale 0. O total é multiplicado pelo `fatorCapacidade` do cadastro do treinador (tela Usuários), que continua individual.

A configuração fica em `configuracoes/pesosDistribuicao` (gravação só do Master). Leitura, validação e cálculo em `app/src/utils/pesosDistribuicao.ts` (1 a 8 faixas por grupo, limites inteiros crescentes, pesos de 0 a 100). Sem documento, ou com um grupo inválido, valem os pesos de fábrica (1,5 / 1 / 0,5 para até 10 / 15 / 30 dias; 4 / 0,5 / 0,2 para até 40% / 80% / 99%). A fila é calculada na tela: a mudança vale na hora para quem salvou e, para os demais, em até 5 minutos (cache da leitura em `services/pesosDistribuicao.ts`), aplicando-se também aos treinamentos já lançados.

Testes: em `app/`, `node --experimental-strip-types --test tests/pesosDistribuicao.test.mjs`.

## Transferir ocorrência (Master)

No detalhe da ocorrência, no Histórico, o Master usa **Transferir** ao lado do responsável (ex.: um treinador sem acesso ao Radar e o Master gerou o CSAT por ele). A rota `PATCH /api/ocorrencias/:id/responsavel` (`TransferirOcorrencia`), numa só transação:

- troca o `responsavel` da ocorrência pelo nome do usuário escolhido e registra a troca nas atualizações da ocorrência;
- se houver lançamento vinculado (`gamificacaoPontoId`, ex.: Treinamento realizado, inclusive da Validação do conhecimento), passa `treinadorId`/`treinadorNome` para o novo responsável, mantendo pontos e data. Nesse caso o destino precisa ser Treinador ou Master; sem pontos, também CS ou Suporte.

Não muda: o desconto por contato do Suporte (`gamificacaoDescontoPontoId`, que é do treinador do cliente), o Gol (do treinador do cliente) nem o `validacao_aprovada` (de quem aplicou a tentativa). A reserva CSAT continua com quem a criou.

## Lançamentos automáticos

`LancarPontosAutomaticos` roda no processo da API a cada 5 minutos (junto das tarefas automáticas) e lê empresas, ocorrências e tentativas de validação do índice de sincronização. Ao concluir uma validação aprovada, a API também dispara uma rodada cerca de 2 segundos depois (tempo para o índice enxergar a tentativa), então a `validacao_aprovada` aparece quase na hora; a rodada de 5 minutos segue como garantia. Um pedido feito durante uma rodada em andamento faz outra rodada logo em seguida, em vez de ser descartado.

| Ação | Quando | Para quem |
| --- | --- | --- |
| `gol_no_prazo` | Primeira ocorrência de Gol do cliente em até 30 dias corridos da entrada | Treinador responsável pelo cliente |
| `gol_fora_prazo` | Primeira ocorrência de Gol depois dos 30 dias | Treinador responsável pelo cliente |
| `validacao_aprovada` | Primeira tentativa concluída com ≥ 80% (em qualquer tentativa) | Treinador que aplicou a tentativa |

Regras:

- Elegibilidade do Gol igual ao indicador Gol no Prazo: sem cancelados, ongoing, conclusão unilateral ou clientes retirados do indicador pelo Master.
- Ação sem valor (ou 0) não lança nada. Só eventos a partir de `vigenteDesde` pontuam; ao salvar um valor sem data, vale a partir do dia do salvamento. Assim, definir o valor não pontua o histórico inteiro de uma vez.
- Uma vez por cliente e motivo. O controle fica em `integracoes/pontosAutomaticos` (`lancados[chave] = id do lançamento`). Se o Master excluir um lançamento automático, ele **não** é recriado.
- O lançamento usa a data do evento (`dataLancamento`), para cair no período certo do ranking.
- Responsável sem treinador ativo correspondente (ou ambíguo pelo primeiro nome) gera aviso no log e o Gol não pontua até o cadastro ser corrigido.

Testes: em `server/`, `npm run test:gamificacao`.
