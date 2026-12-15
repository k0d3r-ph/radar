# Integrações (API para sistemas parceiros)

API para sistemas externos — o primeiro é o sistema do CS — consultarem ocorrências pelo **IdCentral**, receberem as **notificações da esteira por webhook** e **registrarem atualizações** nas ocorrências do Radar. Roda no processo da API (`apiIndex.ts`).

A documentação para quem integra fica na própria API, em JSON: `GET /api/integracoes/v1` (sem chave). A tela **Integrações** do Radar (menu lateral, todos os perfis) mostra essa mesma documentação; o Master cria e revoga as chaves nela.

## Código

| Camada | Arquivo |
| --- | --- |
| Regras puras (formato JSON, eventos, chaves, assinatura) | `src/domain/integracoes.ts` |
| Contrato do repositório | `src/domain/interfaces/RepositorioIntegracoes.ts` |
| Casos de uso | `src/application/use-cases/ApiIntegracoes.ts`, `MonitorarEventosIntegracao.ts`, `EntregarWebhooksIntegracao.ts`, `GerenciarChavesIntegracao.ts` |
| Rotas, autenticação por chave e limite | `src/adapters/controllers/IntegracoesController.ts`, `documentacaoIntegracoes.ts` |
| PostgreSQL (migrações 15 e 16) | `src/infrastructure/postgres/IntegracoesRepository.ts` |
| Registro das rotas e timers | `src/infrastructure/web/integracoes.ts` |
| Tela, pop-up e sino | `app/src/pages/Integracoes/`, `app/src/context/AvisosIntegracaoContext.tsx` (consulta e pop-up), `app/src/components/SinoAvisosIntegracao.tsx` (sino no menu), `app/src/services/integracoes.ts` |

Testes: `npm run test:integracoes` (PostgreSQL descartável).

## Rotas

API pública (chave de API em `Authorization: Bearer <chave>` ou `X-Api-Key`; respostas e erros em JSON, erro no formato `{ "erro": { "codigo", "mensagem" } }`):

| Rota | Permissão |
| --- | --- |
| `GET /api/integracoes/v1` | aberta (documentação) |
| `GET /api/integracoes/v1/centrais/:idCentral` | `ocorrencias:ler` |
| `GET /api/integracoes/v1/centrais/:idCentral/ocorrencias?desde=&pagina=&limite=` | `ocorrencias:ler` |
| `GET /api/integracoes/v1/ocorrencias/:id` | `ocorrencias:ler` |
| `POST /api/integracoes/v1/ocorrencias/:id/atualizacoes` | `ocorrencias:atualizar` |
| `GET /api/integracoes/v1/eventos?depois=&limite=` | `ocorrencias:ler` |

Telas do Radar (token do Firebase):

| Rota | Perfil |
| --- | --- |
| `GET/POST /api/integracoes/chaves`, `PATCH/DELETE /api/integracoes/chaves/:id`, `POST .../:id/testar-webhook`, `GET .../:id/entregas` | `master` |
| `GET /api/integracoes/avisos?depois=` (pop-up) e `GET /api/integracoes/avisos/recentes` (sino: as 30 mais recentes) | todos os perfis do Radar; Master recebe todas, os demais só as das ocorrências de que são responsáveis |

## Regras

- **IdCentral → ocorrências.** O cliente (`empresas`) tem `idCentral`; a ocorrência se liga ao cliente pelo nome (`empresa`, sem diferenciar maiúsculas, como nas telas) ou, nas importadas do SSX Desk, por `ssxDesk.empresaId`. Mais de um cliente pode ter o mesmo IdCentral: a resposta traz todos. A consulta usa o índice incremental em memória (`IndiceSincronizacao`), sem leitura completa do banco a cada chamada.
- **Chaves.** Guardadas só como hash SHA-256; a chave aparece uma vez, na criação. O Master edita permissões, URL e eventos do webhook de uma chave ativa (`PATCH`) sem trocar a chave: mudar a URL mantém o segredo; incluir webhook numa chave que não tinha gera o segredo e o devolve uma única vez; entregas pendentes de eventos desmarcados (ou com o webhook removido) são encerradas como falha. A mudança de permissões vale na hora no processo que atendeu a edição. Revogar vale em até 30 s (cache por processo) e encerra as entregas pendentes da chave. Limite de 300 requisições por minuto por chave (em memória, por processo). `ultimo_uso_em` é gravado no máximo uma vez por minuto.
- **Atualização externa.** Só acrescenta ao fim de `atualizacoes` (transação), com `origem: "integracao"`, `sistema` (nome da chave), `chaveId` e, se informado, `idExterno`. Reenviar o mesmo `idExterno` pela mesma chave não duplica (responde 200 com `criada: false`). Atualiza `updatedAt`, então a sincronização das telas recebe a mudança. O Histórico marca essas atualizações com "via <sistema>".
- **Pop-up e sino.** Cada atualização externa também entra em `integracao_atualizacoes_recebidas`, com o `responsavel` da ocorrência naquele momento (e `responsavel_chave`, o nome sem espaços extras e em minúsculas, ver `chaveResponsavel`). **Recorte por perfil, feito no servidor:** o Master recebe todas; os demais perfis só as de ocorrências cujo responsável é o nome do próprio cadastro (ou o e-mail, sem nome), a mesma regra do Histórico. O perfil Painel não consulta. Transferir a ocorrência depois não move avisos já recebidos.
- **Consulta única.** Ao entrar, a tela busca `/avisos/recentes` (lista do sino) e depois `/avisos?depois=<maior id>` a cada minuto com a aba visível; a mesma resposta alimenta o pop-up e o sino. `ultimoId` é o maior id da tabela inteira (cursor), mesmo para quem só vê as suas. No `localStorage`, por usuário: o último aviso mostrado em pop-up (`radar:avisosIntegracao:<uid>`; quem entra pela primeira vez não recebe pop-ups antigos) o último visto no sino (`radar:avisosIntegracaoLidos:<uid>`; o contador mostra os mais novos e zera ao abrir a lista) e os avisos marcados como "Estou ciente" ou abertos (`radar:avisosIntegracaoCientes:<uid>`), que saem da lista do sino. O "Estou ciente" existe no item do sino, no topo da lista (todas) e no pop-up; como as demais marcas, vale por navegador.

## Eventos e webhooks

- **Detecção.** A cada minuto, `MonitorarEventosIntegracao` compara a situação de cada cliente (`isSuspended`, `isCancelled`, `alerta` = risco de churn, `isOngoing`, conclusão da esteira) com a última gravada em `integracao_estado_clientes`. Cliente visto pela primeira vez — inclusive todos, na primeira execução após a implantação — só tem a situação gravada, sem evento. Por comparar estados, uma ida e volta dentro do mesmo minuto não gera evento.
- **Eventos:** `cliente.suspenso`, `cliente.suspensao_encerrada`, `cliente.cancelado`, `cliente.risco_churn`, `cliente.risco_churn_encerrado`, `cliente.ongoing`, `cliente.ongoing_encerrado`, `cliente.esteira_concluida`. Cancelamento é definitivo: cliente já cancelado não gera eventos de saída.
- **Fila.** O evento e uma entrega por chave inscrita (ativa, com webhook e o evento marcado) são gravados na mesma transação da nova situação. `EntregarWebhooksIntegracao` roda a cada 15 s: reserva as entregas vencidas (`for update skip locked` + reserva de 2 min), envia e marca como entregue ou reagenda (1 min, 5 min, 15 min, 1 h, 3 h, 6 h, 12 h, 24 h); depois disso fica como falha. O sistema externo recupera pelo `GET /v1/eventos`.
- **Assinatura.** `X-Radar-Assinatura: t=<segundos>,v1=<hex>`, HMAC-SHA256 de `<t>.<corpo>` com o segredo do webhook (gerado na criação da chave e mostrado uma vez). O envio não segue redirecionamentos e tem tempo limite de 10 s.
- **Retenção.** Eventos, entregas e atualizações recebidas com mais de 30 dias são apagados uma vez por dia.

## Implantação

- As migrações 15 e 16 são aplicadas na inicialização da API. A 16 preenche o responsável dos avisos já recebidos com o responsável atual da ocorrência. Só o processo da API (`tarefasAutomaticas`) roda o monitor e as entregas.
- O proxy da VPS precisa encaminhar `/api/integracoes/*` para o processo da API (porta da API), como as demais rotas `/api/*` desse processo.
- A URL do webhook é cadastrada pelo Master; aceita `https://` e `http://` (prefira https: o corpo leva dados do cliente).
