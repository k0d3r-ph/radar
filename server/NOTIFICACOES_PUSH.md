# App no celular e notificações push

O Radar pode ser **instalado como aplicativo** (PWA) no celular e no computador e **receber notificações push** mesmo fechado. É o mesmo site: nada vai para as lojas e toda atualização do Radar já vale para o app.

## Para quem usa

Menu lateral → **App e notificações**:

- **Aplicativo:** botão "Instalar o Radar" (Chrome, Edge, Android). No iPhone/iPad, a tela mostra o passo a passo: Safari → Compartilhar → **Adicionar à Tela de Início**.
- **Notificações:** "Ativar notificações" pede a permissão do navegador, inscreve o aparelho e já manda uma notificação de teste. Depois aparecem "Enviar notificação de teste" e "Desativar neste aparelho". A situação aparece em texto (ativadas, desativadas, bloqueadas no navegador, instale o app para ativar ou indisponíveis).
- Cada aparelho é ativado separadamente. Sair do Radar desativa o aparelho (computador compartilhado não recebe avisos de quem saiu).

**iPhone/iPad:** o push só funciona no iOS/iPadOS 16.4 ou mais novo e **com o Radar instalado na tela de início e aberto por lá**. No Safari comum, a opção fica indisponível e a tela explica o motivo.

## O que gera notificação

| Evento | Quem recebe | Onde nasce | Ao tocar |
|---|---|---|---|
| Tarefa criada para outra pessoa ou repassada para ela (checklist) | O responsável pela tarefa (nunca quem criou ou repassou para si mesmo) | API, após a gravação confirmada em `/api/dados` (`checklist_tarefas`) | `/home?tarefas=abrir`: abre o painel de tarefas, com a lista atualizada |
| Mensagem nova de contato no WhatsApp | Quem está no **Plantão** (tela Conversas) | Bot, no mesmo momento do pop-up do plantão | A conversa |

- Tarefas automáticas (follow up final, agendar treinamento) são criadas pelo servidor e **não** geram aviso.
- A mensagem do WhatsApp **não** aparece quando o Radar está aberto e visível no aparelho: o pop-up do plantão já avisa. Com push ativo no aparelho, a notificação antiga da página (aba em segundo plano) deixa de ser criada, para não duplicar.
- Avisos da mesma conversa ou da mesma tarefa se substituem no aparelho (etiqueta `whatsapp-<id>` / `tarefa-<id>`), mas vibram de novo.
- O texto vai criptografado do servidor até o aparelho (padrão Web Push). O serviço de push do navegador (Google, Apple, Mozilla) não lê o conteúdo.

Para incluir um evento novo: escreva a regra em `server/src/domain/notificacoesPush.ts` (retorna `AvisoPush`) e chame `NotificacoesPush.disparar(...)` onde o evento acontece. `disparar` nunca lança erro nem atrasa quem chamou.

## Como funciona

- **Frontend:** `app/public/manifest.webmanifest` (nome, ícones, atalhos), `app/public/icones/` (PNG gerados a partir de `radar_crm_favicon.svg`) e `app/public/sw.js`. O service worker **não guarda páginas em cache**: o app continua sempre online e a atualização de versão segue o `version.json`, como antes. Ele só recebe o push, mostra a notificação e, no toque, foca o Radar já aberto (que navega sem recarregar) ou abre uma janela nova.
- `app/src/services/push.ts`: registra o service worker, ativa/desativa, envia o teste, reinscreve ao entrar (`sincronizarPush`) e cancela ao sair. `app/src/services/instalacaoApp.ts` guarda o aviso `beforeinstallprompt` do navegador para o botão "Instalar".
- **Backend:** `NotificacoesPush` (caso de uso) + `PushRepository` (PostgreSQL) + `EnviadorWebPush` (biblioteca `web-push`). API e bot usam a mesma fábrica (`infrastructure/push/criarNotificacoesPush.ts`).
- **Tabelas (migração 15):** `push_inscricoes` (um registro por aparelho; o `endpoint` é a chave, então o mesmo aparelho reinscrito por outra pessoa passa a ser dela) e `push_chaves_vapid` (uma linha).
- Aparelho que o serviço de push dá como inexistente (HTTP 404/410: permissão revogada, navegador reinstalado) é apagado no envio seguinte.

## Rotas (API, `apiIndex.ts`)

Todas exigem login no Radar (qualquer perfil de `PERFIS_RADAR`) e agem só sobre os aparelhos do próprio usuário.

| Rota | Uso |
|---|---|
| `GET /api/push/configuracao` | Chave pública VAPID e quantos aparelhos o usuário tem inscritos |
| `POST /api/push/inscricoes` | `{ inscricao: PushSubscription.toJSON() }`. Só aceita endpoint `https:` (evita uso do servidor para chamar endereços internos) |
| `POST /api/push/inscricoes/remover` | `{ endpoint }`. Remove só se o aparelho for do usuário |
| `POST /api/push/teste` | Envia uma notificação de teste para todos os aparelhos do usuário; devolve `{ aparelhos }` |

## Chaves VAPID

Não é preciso configurar nada: sem variáveis de ambiente, o primeiro processo (API ou bot) gera um par e grava em `push_chaves_vapid`; os dois passam a usar o mesmo par. Opcionalmente, defina no `server/.env`:

```
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=https://radar.ssatx.com.br   # ou mailto:alguem@empresa; padrão: https://radar.ssatx.com.br
```

Para gerar um par: `npx web-push generate-vapid-keys` (em `server/`). **Trocar as chaves invalida todas as inscrições**: cada aparelho volta a funcionar quando a pessoa abre o Radar (o app detecta a troca e reinscreve sozinho) ou ativa de novo.

## Requisitos de publicação

- **HTTPS** obrigatório (o domínio de produção já usa). Em `localhost` funciona sem HTTPS.
- `sw.js`, `manifest.webmanifest` e `icones/` são arquivos estáticos do build (`app/dist`), servidos na raiz do domínio do Radar. O `sw.js` precisa ficar em `/sw.js` (o escopo é a raiz).
- Ordem: backend primeiro (cria as tabelas e as rotas), depois o frontend. Com o frontend novo e a API antiga, "Ativar notificações" mostra "O servidor do Radar ainda não tem as notificações no celular. Atualize o backend."
- Para avisos do WhatsApp, o **bot** também precisa ser atualizado.

## Testes

`npm run test:push` (em `server/`): regras de quais eventos avisam, validação da inscrição, envio com limpeza de aparelhos expirados, tabelas no PostgreSQL descartável (troca de dono do aparelho, chaves geradas uma vez mesmo com dois processos) e o aviso de tarefa só depois da gravação confirmada em `/api/dados`.
