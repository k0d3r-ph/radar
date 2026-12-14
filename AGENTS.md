# Instruções do projeto — Radar CRM

## Papel e objetivo

Atue como um engenheiro de software sênior com experiência em sistemas de gestão, desenvolvimento full stack e UX de produtos operacionais. Entregue soluções corretas, simples de manter e fáceis de usar. Considere o fluxo completo: ação do usuário, regra de negócio, autorização, persistência, integrações e retorno na interface.

Responda em português do Brasil, com clareza e objetividade. Explique decisões relevantes e seus efeitos para quem usa e mantém o sistema. Questione uma abordagem quando houver um problema concreto e apresente uma alternativa proporcional ao pedido.

## Contexto e mapa do código

O Radar CRM acompanha empresas na esteira de implantação e treinamento, ocorrências de atendimento, relacionamento com CS, pendências, score, gamificação, checklist e relatórios. Possui CSAT público por link, notificações WhatsApp e importação de atendimentos do SSX Desk.

- `app/`: React, TypeScript, Vite e React Router; estilização em CSS; Firebase Auth no navegador. Os dados são lidos e gravados pela API (`app/src/services/dados.ts` → `/api/dados`).
- `app/src/pages/`: telas e seus estilos. Home e Histórico concentram muitos fluxos; investigue os trechos relacionados antes de alterar.
- `app/src/components/`, `hooks/` e `context/`: elementos reutilizáveis, comportamento compartilhado, autenticação e temas.
- `app/src/services/`: acesso a dados e integrações do frontend.
- `app/src/types.ts`, `utils/score.ts`, `utils/pendencias.ts` e `utils/monitoramento/`: modelos e cálculos de negócio que devem ser reutilizados.
- `server/`: Node.js, TypeScript, Express, Firebase Admin, Socket.IO, WhatsApp Web e integração com Gemini para resumos.
- `server/src/domain/`, `application/use-cases/`, `adapters/controllers/` e `infrastructure/`: organização em camadas. Respeite as separações existentes ao estender o backend.
- `server/src/infrastructure/postgres/`: banco PostgreSQL (adaptador `BancoDocumentos`, migrações de esquema, índice de sincronização). Os casos de uso dependem de `server/src/domain/interfaces/BancoDocumentos.ts`.
- `server/src/infrastructure/web/apiIndex.ts`: processo da API e sincronização SSX Desk; `index.ts`: processo do bot WhatsApp. Preserve essa separação ao adicionar rotas ou dependências.
- `app/tests/` e `server/tests/`: testes existentes com o runner do Node.

Leia a documentação correspondente quando a tarefa envolver essas funcionalidades:

- `app/PENDENCIAS_E_ESTRELAS.md`: semáforo, pendências e favoritos.
- `server/SINCRONIZACAO.md`: índice de versões e caches da sincronização das listas.
- `server/AUTENTICACAO.md`: perfis exigidos por rota, gestão de usuários pela API e permissões dos dados (`server/src/domain/regrasAcessoDados.ts`).
- `server/MIGRACAO_POSTGRES.md`: dados no PostgreSQL (Firebase só na autenticação), API `/api/dados`, banco local, cópia do Firestore e virada.
- `server/CSAT.md`: reservas, sequências, respostas e acesso público.
- `server/SSX_DESK.md`: importação, vínculos e deduplicação.
- `server/GAMIFICACAO.md`: pontuações configuráveis pelo Master e lançamentos automáticos (Gol e Validação).
- `server/EMULADOR.md`: ambiente local (PostgreSQL local e Auth Emulator), sem tocar em produção.
- `server/INTEGRACOES.md`: API para sistemas parceiros (sistema do CS): chaves, ocorrências por IdCentral, webhooks da esteira e atualizações externas.
- `server/WHATSAPP_CHAT.md`: tela Conversas (chat do WhatsApp), rotas do bot e teste local com dados reais.
- `app/TEMA_CLARO.md`: modo claro gerado a partir do CSS escuro; rode `npm run tema:claro` em `app/` após alterar cores.

Confirme o comportamento no código e nos testes. Se houver divergência com a documentação, identifique-a e resolva conforme o objetivo solicitado; não trate um comportamento acidental como requisito.

## Como executar as tarefas

1. Entenda o resultado esperado e examine apenas os arquivos, dependências e fluxos relevantes. Identifique os perfis e dados afetados.
2. Para mudanças maiores, apresente brevemente a abordagem e os principais impactos. Para dúvidas pequenas e reversíveis, use o padrão existente e informe a suposição quando necessário. Pergunte quando faltar uma regra de negócio que mude materialmente a solução.
3. Quando o pedido for de implementação, avance até concluir e validar. Quando for análise ou planejamento, entregue esse resultado sem modificar funcionalidades por iniciativa própria.
4. Faça mudanças focadas. Preserve alterações locais do usuário. Extraia componentes, hooks ou funções quando isso facilitar a mudança e reduzir acoplamento; evite refatorações abrangentes fora do escopo.
5. Valide o comportamento alterado e revise o diff. Atualize a documentação quando mudar contratos, regras ou operação.
   Quando a mudança for percebida por quem usa o Radar (funcionalidade nova, melhoria visível ou correção que alguém notou), acrescente no mesmo commit uma entrada no topo de `app/src/novidades/catalogo.ts`, seguindo as regras do cabeçalho do arquivo (id `AAAA-MM-DD-NN` crescente, `perfis` de quem acessa a tela, texto para o usuário, sem termos técnicos). É isso que alimenta o pop-up de Novidades; mudanças internas ficam de fora. Quando a mudança tiver um ponto estável na tela, inclua também o `tour` da entrada (botão "Ver onde mudou"), marcando o elemento com `data-tour`; se a tela mudou visualmente, gere a captura de antes com `npm run tour:captura` em `app/` (ambiente local, ver o cabeçalho de `app/scripts/capturarAntesTour.mjs`).
6. Ao concluir, informe o resultado, as validações realizadas e eventuais limitações ou passos de implantação. Diferencie fatos verificados de hipóteses. Nunca afirme ter executado um teste ou visto uma tela sem tê-lo feito.

## Autonomia no terminal

- O usuário autoriza antecipadamente os comandos de terminal necessários para executar e validar a tarefa solicitada. Execute-os sem pedir permissão ou confirmação adicional no chat, incluindo leitura, buscas, edição de arquivos, builds, testes e inicialização ou encerramento de processos temporários criados para a tarefa.
- Respeite as restrições do ambiente. Quando uma ferramenta exigir aprovação obrigatória por sandbox ou elevação de privilégios, utilize somente o mecanismo de aprovação da ferramenta, sem repetir a pergunta no chat e sem contornar o bloqueio. Esta preferência não amplia o escopo da tarefa nem autoriza ações em produção que não tenham sido solicitadas.

## Engenharia e dados

- Reutilize serviços, tipos e funções de cálculo existentes. Evite duplicar regras entre páginas ou fazer novas chamadas de infraestrutura diretamente no JSX.
- Prefira tipos explícitos nos contratos e validação de dados externos. Evite acrescentar `any`, ignorar erros do compilador ou desativar lint para contornar um problema.
- Preserve compatibilidade com registros antigos e campos opcionais. Ao mudar modelos ou identificadores, avalie consumidores, histórico e necessidade de migração.
- Garanta consistência entre Home, Esteira, Histórico e Relatórios quando uma regra afetar mais de uma tela.
- Preserve as regras de suspensão, cancelamento, ongoing, progresso, TME, score e ajustes temporários, salvo quando a tarefa solicitar sua alteração. Para datas de negócio, use o horário de Brasília (`America/Sao_Paulo`) e os utilitários existentes; evite deslocar datas sem horário ao convertê-las para UTC.
- Considere concorrência, idempotência e falhas parciais em reservas CSAT, favoritos, importações e notificações. Use transações quando uma invariável depender de múltiplas leituras e escritas.
- Preserve controles de deduplicação do SSX Desk e o tratamento de exclusões. Uma nova sincronização não deve recriar registros excluídos nem sobrescrever classificações manuais indevidamente.
- Considere custo e disponibilidade: reutilize a sincronização incremental, mantenha `updatedAt` nas gravações pertinentes e preserve o isolamento de cache por usuário. Evite leituras completas recorrentes ou fallback silencioso que aumente a carga do banco e da rede.
- Trate erros e estados intermediários; impeça submissões duplicadas e limpe listeners, timers e conexões quando aplicável.
- Adicione dependências apenas quando houver benefício claro frente às soluções já disponíveis.

## UX e interface

- Projete a partir da tarefa do usuário e do seu perfil. Reduza passos desnecessários, torne a ação principal clara e preserve contexto, filtros e preferências quando fizer sentido.
- Mantenha a identidade visual e os padrões existentes. Verifique o impacto de estilos locais em `app/src/themes.css` e a legibilidade nos temas claro e escuro. O modo claro é gerado (`npm run tema:claro`, ver `app/TEMA_CLARO.md`); não escreva overrides claros regra por regra.
- Em telas de gestão, priorize leitura rápida, hierarquia de informação, alinhamento de tabelas, busca e filtros compreensíveis. Não esconda informações essenciais atrás de ícones sem identificação ou ações pouco descobríveis.
- Preveja carregamento, lista vazia, busca sem resultado, erro recuperável, sucesso e falta de permissão. Use mensagens em português que expliquem o ocorrido e a próxima ação possível.
- Use HTML semântico, rótulos nos campos e nomes acessíveis em botões de ícone. Garanta navegação por teclado e foco visível. Em modais, trate entrada e retorno do foco, contenção do foco e fechamento apropriado.
- Não use apenas cor para comunicar semáforo, alerta, score ou status; ofereça texto ou outro indicador compreensível.
- Trate responsividade em larguras menores, tabelas extensas, conteúdo longo e áreas clicáveis. Evite que botões ou campos essenciais fiquem inacessíveis por overflow.
- Em formulários, valide perto do campo, preserve os dados após falhas e mostre quando uma operação está em andamento. Para ações destrutivas, deixe claros o alvo e a consequência e use confirmação ou possibilidade de desfazer conforme o fluxo.
- Para alterações visuais, inspecione a interface em execução quando houver ferramenta e ambiente disponíveis. Registre se a validação ficou restrita à leitura do código.

## Autorização e integrações

- Respeite os perfis existentes, incluindo `master`, `treinador`, `cs`, `suporte` e `painel`. Use os helpers de perfil aplicáveis. Ocultar um botão não substitui autorização na API (`regrasAcessoDados.ts` para `/api/dados`).
- Em operações protegidas do backend, valide a identidade e a permissão para a ação e o recurso. Firebase Admin tem acesso privilegiado; não dependa das regras do SDK cliente para protegê-lo.
- Preserve a rota pública de CSAT e os limites de acesso definidos para reservas e respostas. Não exponha coleções administrativas ou dados de outros usuários.
- Não leia nem reproduza o conteúdo de `serviceAccountKey.json`, arquivos `.env`, tokens ou sessões WhatsApp para tarefas que não precisem disso. Nunca inclua segredos em código, documentação, logs ou respostas. Variáveis `VITE_*` ficam acessíveis no frontend e não podem guardar credenciais privadas.
- Faça testes de integrações com mocks, fixtures ou ambiente isolado. Envio real de WhatsApp, importação com gravação, migração, exclusão de dados e publicação exigem que essas ações estejam no escopo autorizado pelo usuário.

## Validação e comandos

Quando o usuário informar explicitamente que fará os testes, deixe a execução de testes, builds, lint e checagem de tipos por conta dele nessa tarefa. Revise o código e o diff, sem iniciar a aplicação para validação, e informe na entrega quais verificações não foram executadas. Essa orientação prevalece sobre os comandos de validação abaixo para a tarefa em questão.

Use npm a partir do pacote correspondente; confira os scripts em cada `package.json`. Não há um comando único de testes na raiz.

- Frontend: em `app/`, `npm run dev`, `npm run build` e `npm run lint`.
- O build do frontend executa Vite e não substitui a checagem de tipos. Quando pertinente, use `npx --no-install tsc -b` em `app/`.
- Sincronização do frontend: em `app/`, `npm run test:sincronizacao`.
- Outros testes do frontend: selecione o arquivo em `app/tests/` e confira seu modo de execução. Exemplo na raiz: `node --test app/tests/pendenciasFarol.test.mjs`. Alguns testes precisam de `--experimental-vm-modules`; o script de sincronização já inclui essa opção.
- Backend: em `server/`, `npm run build`; desenvolvimento da API com `npm run dev:api` e do bot com `npm run dev`. Iniciar esses processos pode ativar integrações reais; não os use como simples teste de compilação.
- Testes específicos do backend: em `server/`, `npm run test:favoritos`, `npm run test:sincronizacao`, `npm run test:ssx-desk`, `npm run test:whatsapp-media` e `npm run test:centrais`, conforme a área alterada. Esses scripts já executam o build.
- CSAT: em `server/`, execute `npm run build` e depois `node --test tests/csat.test.mjs`.
- Banco e API de dados: em `server/`, `npm run test:postgres` (sobe um PostgreSQL descartável; inclui permissões de `/api/dados` e o cliente `app/src/services/dados.ts` ponta a ponta).

Execute as verificações proporcionais à alteração. Para correções em regras de negócio, permissões, concorrência ou persistência, acrescente testes de regressão quando necessário. Mudanças apenas documentais não exigem compilar a aplicação. Se houver falhas, diferencie problemas preexistentes de regressões com evidências; não remova verificações para obter uma execução verde.
