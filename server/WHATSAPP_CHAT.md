# Chat do WhatsApp (tela Conversas)

A tela **Conversas** (`/conversas`) permite que master e treinadores leiam e respondam, dentro do Radar, as conversas do número conectado na tela **WhatsApp**. É a mesma sessão (QR Code) usada pelos avisos automáticos; nenhum aparelho novo é conectado.

## Como funciona

- O processo do **bot** (`index.ts`, container `bot`) escuta toda mensagem criada no número (evento `message_create`): as recebidas e as enviadas de qualquer aparelho, inclusive celular e WhatsCRM. Grupos, status, canais e avisos de sistema são ignorados.
- As mensagens ficam nas tabelas `whatsapp_conversas` e `whatsapp_mensagens` (migração 2). Elas **não** fazem parte de `/api/dados`: só as rotas abaixo as leem.
- Cada mensagem é gravada uma única vez, pelo id do WhatsApp. Quando o envio pelo Radar e o evento do WhatsApp chegam em ordem trocada, o registro de quem enviou é completado sem duplicar.
- A conversa é ligada ao cliente comparando o telefone com `telefone` e `contatos[].telefones` do cadastro (DDD + 8 últimos dígitos, então números com e sem o 9 ou o 55 casam). O vínculo é calculado na leitura, com o cadastro em cache por 60 s; corrigir um telefone no cliente corrige a conversa. Cliente em Ongoing (`isOngoing`) vem com `ongoing: true` no vínculo, e a tela mostra "(Ongoing)" ao lado do nome da empresa (lista, cabeçalho, encaminhar e notificações).
- "Vincular a um cliente" grava o telefone num contato do cadastro (novo ou existente) e recarrega o índice na hora.
- Se a página do WhatsApp Web morrer (ela recarrega sozinha, o Chromium fecha ou o computador hiberna; erro "Attempted to use detached Frame"), o bot percebe em até 1 minuto, ou na hora em que um envio falhar, e reabre o WhatsApp Web com a sessão salva, sem QR Code. O envio que falhou **não** é repetido sozinho, para não duplicar: a tela mostra "A conexão com o WhatsApp Web caiu e está sendo refeita. Aguarde alguns segundos e envie de novo."
- Ao conectar ou reconectar, o bot busca as últimas 30 mensagens das 30 conversas mais recentes para cobrir o período em que ficou fora. Só quando essa recuperação traz mensagem recebida nova as não lidas passam a seguir o contador do WhatsApp.
- Conversas `@lid` (identificador novo do WhatsApp) têm o telefone resolvido pelo próprio WhatsApp; se ele não informar, a conversa aparece sem telefone e não pode ser vinculada.
- O WhatsApp Web pode manter, para o mesmo contato, uma conversa antiga pelo telefone (`@c.us`) e outra pelo `@lid`. Quando o WhatsApp informa o `@lid` de um número, o Radar usa sempre o `@lid` como id da conversa: as duas viram uma só, e a recuperação lê o histórico de ambas.
- Toda mensagem enviada pelo Radar sai assinada, com o nome em negrito numa linha e o texto na linha de baixo: `*Pedro Henrique:*` + quebra de linha + `Olá!` (nome do cadastro em `usuarios`; sem nome, sai sem assinatura). Nos anexos, a assinatura vai na legenda. No Radar a assinatura é escondida na bolha, porque o rodapé já mostra "por Pedro Henrique". Mensagens antigas no formato `*Nome:* texto` (mesma linha) continuam sendo reconhecidas.
- Na lista de conversas, a prévia de uma mensagem enviada mostra quem a enviou: o autor registrado pelo Radar; se ela saiu de outro sistema com a mesma assinatura (WhatsCRM), o nome da assinatura; senão, "Você" (celular).
- **Entrega e leitura (tiques):** o bot escuta o evento `message_ack` e guarda o status em `whatsapp_mensagens.ack` (migração 4): `-1` não enviada, `0` enviando (relógio), `1` enviada (✓), `2` entregue (✓✓), `3` lida (✓✓ azul), `4` áudio/vídeo reproduzido. O status só avança, nunca volta (a falha só vale antes de a mensagem sair do aparelho). A tela recebe a mudança pelo socket e mostra os tiques na bolha e na prévia da lista, com o texto do status para leitores de tela e na dica do mouse. A conversa guarda o id da última mensagem (`whatsapp_conversas.ultima_mensagem_id`) para a lista mostrar o autor e o status dela. Se o contato desligou a confirmação de leitura, o WhatsApp não informa "lida", e o Radar fica em "entregue", como no celular. Mensagens gravadas antes da migração 4 ficam sem tiques até receberem uma nova confirmação.
- O chat mostra a formatação do WhatsApp (*negrito*, _itálico_, ~riscado~) e transforma endereços (`https://…`, `http://…` e `www.…`) em links que abrem em outra aba. A pontuação que fecha a frase não entra no link, e nada é interpretado como HTML.

## Arquivos (imagem, áudio, vídeo, documento, figurinha)

- **Receber:** ao gravar uma mensagem nova com arquivo, o bot baixa o arquivo do WhatsApp (um por vez, em fila, com tempo limite de 45 s por arquivo) e guarda em `WHATSAPP_MIDIA_DIR` (volume `whatsapp-midia` no Docker). O nome em disco é o hash do id da mensagem; nada do contato aparece no caminho. A situação fica em `whatsapp_mensagens.midia_status` (migração 3):
  - `pendente`: ainda não guardado (a tela mostra "O arquivo ainda não está no Radar." e um botão para carregar na hora);
  - `disponivel`: guardado;
  - `indisponivel`: o WhatsApp não entregou (a tela oferece "Tentar de novo", que busca de novo no WhatsApp);
  - `grande`: acima de 25 MB, fica só no celular;
  - `expirada`: apagado depois de 90 dias.
- **Recuperação:** a mídia trazida pela recuperação após conectar só é baixada sozinha se tiver até 3 dias. A mais antiga costuma não estar mais nos servidores do WhatsApp e cada tentativa prendia a fila até o tempo limite (log "Tempo limite ao baixar o arquivo do WhatsApp"); ela fica `pendente` até alguém abrir na conversa. Dois pedidos do mesmo arquivo ao mesmo tempo (fila e tela) fazem um único download.
- **Ver:** imagem, figurinha e áudio carregam sozinhos; vídeo e documento só quando a pessoa pede. A tela baixa o arquivo com o token do usuário (`GET /api/whatsapp/midias/:mensagemId`) e mostra como blob.
- **Enviar:** botão de anexo ou print colado (Ctrl+V) no campo da mensagem, até 16 MB, com legenda opcional. JPEG, PNG, WEBP e MP4 vão como mídia; o resto (PDF, planilhas, áudio etc.) vai como documento. A cópia enviada é guardada na hora, sem baixar de novo. Antes de enviar, a tela mostra a prévia do anexo: imagem (inclusive o print colado), vídeo e áudio tocam ali mesmo; outros arquivos mostram nome e tamanho.
- **Gravar áudio:** o botão de microfone grava pelo navegador (pede permissão de microfone na primeira vez; exige HTTPS ou `localhost`). "Parar e ouvir" mostra a gravação para conferir; Enter ou o botão Enviar manda, o X descarta. A gravação para sozinha em 15 minutos e é descartada se a pessoa trocar de conversa. O navegador grava em WebM, OGG ou MP4 (Safari); o bot converte para OGG/Opus mono com o **ffmpeg** e envia como **mensagem de voz** (`sendAudioAsVoice`), que toca no celular como as gravadas no WhatsApp. Mensagem de voz não tem legenda: o texto digitado fica no campo e a autoria é registrada só no Radar. Sem ffmpeg no servidor, a rota responde 503 com aviso e o resto do chat funciona.
- **Guarda:** a cada 12 horas (e ao iniciar) o bot apaga os arquivos de mensagens com mais de 90 dias. A mensagem e a legenda continuam no histórico.
- Mensagens gravadas antes da migração 3 continuam só com o rótulo ("abra no celular para ver").

## Responder, encaminhar, copiar, editar e apagar

As ações ficam no menu de cada bolha: a setinha que aparece ao passar o mouse (sempre visível em telas de toque), o teclado (Tab até a setinha e Enter) ou o **botão direito** sobre a bolha, que abre o mesmo menu na posição do cursor. Com texto selecionado ou sobre um link, o botão direito mantém o menu do navegador, para copiar o trecho ou o endereço. Os dados ficam em `whatsapp_mensagens` (migração 5).

- **Responder citando:** a resposta sai citando a mensagem no WhatsApp do cliente. A citação aparece no topo da bolha (autor e começo do texto); clicar nela rola até a mensagem respondida e a destaca. Respostas do contato são ligadas à mensagem gravada pelo final do id que o WhatsApp informa (`quotedStanzaID`); se a citada não estiver no Radar, aparece o que o WhatsApp mandou, sem o link. Em mensagens com arquivo, o texto citado é a legenda (o `body` do WhatsApp é a miniatura).
- **Encaminhar:** para até 5 conversas do Radar por vez (só as que aparecem na lista; no modo "só clientes", só clientes). Cada destino é tentado mesmo que outro falhe, e a tela diz quais não foram. Como o WhatsApp não devolve a mensagem criada, quem encaminhou fica guardado por 60 s e é ligado à mensagem encaminhada quando ela chega pelo evento. A bolha mostra "Encaminhada".
- **Copiar texto:** copia o texto sem a assinatura.
- **Editar:** só quem enviou a mensagem pelo Radar (`enviado_por_uid`), nem o master edita a de outra pessoa, e até 15 minutos depois do envio (prazo do WhatsApp). Textos e legendas; áudio e figurinha não. O campo de mensagem passa a mostrar o texto ("Editando sua mensagem"; Enter salva, Esc cancela) e o novo texto sai com a mesma assinatura. A bolha mostra "Editada". Edições do contato (evento `message_edit`) também atualizam a bolha e a prévia; a recuperação traz edições feitas com o bot fora.
- **Apagar para todos:** mesma regra de autor, até cerca de 2 dias e meio (60 h) depois do envio, com confirmação. O cliente passa a ver "Mensagem apagada". **No Radar o texto continua visível para a equipe**, com a marca "Apagada para todos" ou, quando foi o contato que apagou (evento `message_revoke_everyone`), "Apagada pelo contato"; a prévia da lista mostra "🚫 Mensagem apagada". O bot não usa `Message.delete(true)` da biblioteca: fora do prazo ela apaga só no aparelho do Radar sem avisar. Aqui a recusa do WhatsApp vira erro e nada é marcado.
- Mensagens enviadas pelo celular ou por outro sistema não têm autor no Radar e não podem ser editadas nem apagadas por ele. Responder, encaminhar e copiar valem para todas.
- **Selecionar mensagens:** entra no modo de seleção com a mensagem já marcada. Clicar nas bolhas marca ou desmarca; uma barra no lugar do campo de envio mostra quantas estão marcadas e oferece **Encaminhar** (até 30, sem as apagadas) e **Resumir com IA** (até 300). Esc ou o X saem do modo; trocar de conversa também. As várias mensagens são encaminhadas uma a uma, na ordem da conversa (a rota de encaminhar é chamada para cada uma). Um destino que falha numa mensagem não recebe as seguintes, para não ficar com buracos, e a tela diz quais destinos ficaram sem.

## Áudios: tocar em segundo plano e transcrever

- **Tocador único:** só um áudio toca por vez, e ele continua ao trocar de conversa. Uma barra no canto inferior mostra o contato e o tempo, com pausar, velocidade, fechar e um clique para voltar à conversa do áudio. Sair da tela Conversas para o áudio.
- **Áudios em sequência (como no WhatsApp):** ao terminar um áudio, se a mensagem seguinte da mesma conversa também é áudio (de qualquer remetente), ela toca sozinha, baixando o arquivo se preciso. Um bipe curto marca a passagem e outro, mais grave, o fim de uma sequência (sons gerados com Web Audio, sem arquivo). Continua mesmo depois de trocar de conversa; pausar, fechar ou tocar outro áudio interrompe. Ver `tocadorAudio.ts` e `arquivosChat.ts` (cache dos arquivos baixados).
- **Transcrição sob demanda:** o botão **Transcrever** abaixo do áudio manda o arquivo ao Gemini (mesma chave `GEMINI_API_KEY` dos outros recursos de IA, lida pelo bot no `server/.env`). O texto fica em `whatsapp_mensagens.transcricao` (migração 10) e aparece para toda a equipe pelo socket. Pedidos repetidos do mesmo áudio, inclusive de duas pessoas ao mesmo tempo, viram uma única chamada à IA. Áudios acima de 15 MB não são transcritos. Sem a chave configurada, a rota responde 503 com o aviso para falar com o administrador.

## Resumo do atendimento com a IA

- No modo de seleção, **Resumir com IA** manda as mensagens marcadas para o bot, que monta a conversa no formato do resumo do SSX Desk (`[DD/MM HH:mm] Nome: texto`, com o horário de Brasília, a assinatura tirada do texto, o atendente como "Atendente Nome", e `[áudio] transcrição` ou `[anexo: arquivo]`). Áudios ainda sem transcrição são transcritos antes, até 15 por resumo; os demais entram como "áudio sem transcrição" e a janela avisa quantos ficaram de fora.
- A tela manda junto as listas de tabulação que o usuário pode usar: tipos do cadastro liberados ao perfil, sem Treinamento, Gol, Follow up final, Mudança de score e Checkpoint, que pedem campos próprios e continuam no Histórico, e os assuntos de Dúvida e Solicitação. A IA devolve o resumo em texto corrido (3 a 6 frases: motivo, o que foi feito e como terminou), o tipo sugerido e até 5 assuntos. O servidor só aceita tipo e assuntos que existam nas listas (comparando sem acento e caixa); se a IA não devolver JSON, o texto vira o resumo, sem sugestão.
- **Tabulação:** a janela mostra o cliente vinculado ao número (fixo; sem vínculo, **Resumir com IA** fica desabilitado até vincular), o tipo e os assuntos sugeridos (marcados como "sugerido"), o departamento, sempre Treinamento (o WhatsApp das Conversas é o do Treinamento), a data e a hora da última mensagem escolhida e a descrição editável. Dúvida exige ao menos um assunto; em Solicitação os assuntos são opcionais. **Gerar de novo** pede outro resumo. **Salvar no Histórico** grava a ocorrência pelo `/api/dados`, com as mesmas regras do Histórico: autorização, a redução temporária de score por dúvida com o Suporte ou o Treinamento, o intervalo entre agendas e o desconto de gamificação por contato com o Suporte. Essas regras ficam em `app/src/services/efeitosNovaOcorrencia.ts`, usado pelas duas telas.

## Reações e emojis

- **Reagir:** o menu da mensagem traz as reações rápidas (👍 ❤️ 😂 😮 😢 🙏) e o "+" com todos os emojis. Pelo WhatsApp, o número tem **uma reação por mensagem**; como ela é compartilhada pela equipe, qualquer pessoa troca ou tira (clicar na reação atual, marcada no menu, ou no selo dela abaixo da bolha). O Radar guarda quem reagiu por último.
- **Onde ficam:** tabela `whatsapp_reacoes` (migração 6), uma linha por mensagem e autor (`eu` para o número, o id do contato para ele). Reação tirada fica com emoji vazio, para descartar eventos atrasados: um evento mais antigo que o gravado não traz a reação de volta. O evento `message_reaction` do WhatsApp grava as do contato e as feitas pelo celular (essas ficam sem autor do Radar). Reações feitas com o bot desligado **não** são recuperadas depois.
- **Na tela:** selos abaixo da bolha com o emoji e quem reagiu (nome de quem reagiu pelo Radar, "Equipe" quando foi pelo celular, nome do contato). As reações vêm nas listagens de mensagens e na resposta de reagir; eventos do socket sem o campo `reacoes` (ex.: mudança de tiques) mantêm as que a tela já tem.
- **Emojis no campo de mensagem:** o botão 🙂 ao lado do clipe abre o seletor (lista própria de cerca de 290 emojis em grupos, busca em português sem acento, setas para navegar, Esc fecha). O emoji entra onde está o cursor.

## Foto do contato

- A lista, o cabeçalho da conversa e o modal de encaminhar mostram a foto de perfil do WhatsApp. No cabeçalho, clicar na foto a amplia (com opção de baixar). Sem foto (ou se o contato a esconde pela privacidade), aparecem as iniciais numa cor fixa da conversa; com nome que é só telefone, um ícone de pessoa.
- **Guarda:** o bot consulta o WhatsApp (`getProfilePicUrl`), baixa a imagem e guarda em `WHATSAPP_MIDIA_DIR/fotos/` (`<hash>.foto`, ou `<hash>.sem` quando não há foto). O link do WhatsApp expira e nunca vai para a tela. A foto vale por **24 h**; depois disso, a próxima vez que alguém vê a conversa faz uma nova consulta. Só imagens JPEG, PNG ou WebP de até 2 MB são servidas.
- **Carga:** a tela só pede a foto das conversas que aparecem na tela, no máximo 2 por vez, e uma vez por abertura da página; o navegador guarda a resposta por 6 h. O bot consulta o WhatsApp uma conversa por vez, com 300 ms entre consultas, e junta pedidos simultâneos da mesma conversa. Cerca de 300 conversas ocupam poucos MB no disco. Nada vai para o banco.
- Desconectado ou com falha na consulta, o bot serve a foto guardada (mesmo vencida) sem permitir cache no navegador e tenta de novo no próximo pedido. No modo "só clientes", conversas particulares não têm foto consultada.

## Clientes que contataram o Suporte

O mesmo aviso da Home ("Clientes em treinamento que contataram o Suporte") aparece na tela Conversas, com a mesma regra (`app/src/utils/avisosSuporte.ts`): dúvida de Suporte nas últimas 24 h, cliente na esteira (inclusive suspenso), aviso ligado no cadastro e ainda não marcado como contatado.

- **Painel no topo da lista:** cada aviso tem "Abrir conversa" (abre a conversa já vinculada ao cliente ou inicia uma com o primeiro telefone do cadastro), "Contato realizado", "Marcar como contatado" e "Ver ocorrência". As ações gravam na ocorrência pelas mesmas funções da Home (`app/src/services/avisosSuporte.ts`), então o aviso some ou muda nas duas telas.
- **Na lista:** conversas do cliente ganham o selo "Contatou o Suporte". **Na conversa aberta:** uma faixa com a dúvida e as ações, entre o cabeçalho e as mensagens.
- Os dados vêm das listas sincronizadas de empresas e ocorrências, atualizadas a cada minuto (sincronização incremental, como na Home).

## Excluir conversa

Botão direito numa conversa da lista (ou a tecla de menu do teclado) → "Excluir conversa", ou o ícone de lixeira no cabeçalho da conversa aberta. Master e treinador podem excluir, sempre com confirmação.

- A exclusão é **só do Radar**: apaga mensagens, reações e arquivos guardados no disco. No WhatsApp do celular a conversa continua.
- A linha da conversa fica com `excluida_em` (migração 7) e sai da lista. Mensagens com horário anterior à exclusão são ignoradas, então a recuperação após queda não traz o histórico de volta. Uma mensagem nova do contato (ou "Nova conversa" com o número) faz a conversa reaparecer, só com o que vier depois.
- As outras telas abertas recebem o evento `conversa-excluida` pelo socket; quem estava com ela aberta volta para a lista com um aviso.

## Plantão (aviso de mensagem nova)

Botão **Plantão** no cabeçalho da lista: caixas de seleção com os masters e treinadores. Quem estiver marcado recebe um pop-up a cada mensagem nova de contato, em qualquer tela do Radar, com o nome, a empresa, uma prévia e o botão "Abrir". Dá para marcar várias pessoas (ou todas). Qualquer master ou treinador pode mudar o plantão; cada caixa grava na hora e as outras telas atualizam pelo socket.

- Lista guardada em `whatsapp_plantonistas` (migração 8) e mantida em memória no bot; a rota só aceita pôr no plantão quem tem perfil `master` ou `treinador`.
- Só avisa mensagem **nova do contato, em tempo real**: as enviadas pelo número (Radar ou celular), reenvios, edições e a recuperação após queda não geram aviso.
- O socket põe cada pessoa na sala `usuario:<uid>` e o aviso `whatsapp-notificacao` (`{ conversa, mensagem }`) vai só para as salas de quem está de plantão.
- O pop-up é um cartão próprio (foto, nome, empresa, prévia de 2 linhas, "Abrir conversa") e toca um som curto gerado pelo navegador (Web Audio, sem arquivo). Mensagens seguidas da mesma conversa atualizam o mesmo cartão com a contagem, e o som toca no máximo uma vez a cada 1,5 s. O navegador só libera o som depois do primeiro clique ou tecla na página. Cada pessoa liga, desliga ou testa o som no painel do plantão; a preferência fica no navegador (`localStorage`).
- Não aparece pop-up da conversa que já está aberta e visível. Com o Radar em outra aba, se a pessoa ativou as notificações do navegador no painel, aparece também a notificação do sistema (uma por conversa; o clique abre a conversa).

## Nome de contato sem vínculo

Contatos que não são de clientes (ex.: colaboradores da Systemsat que falam pelo número do Treinamento) podem ganhar um nome no Radar: lápis ao lado do nome no cabeçalho da conversa, ou botão direito na lista → "Dar nome ao contato". O nome vale para toda a equipe e entra na busca; no WhatsApp nada muda.

- Guardado em `whatsapp_conversas.nome_personalizado` (migração 9), separado de `nome_contato`, que vem do WhatsApp e é atualizado a cada mensagem.
- **Reconhecimento automático:** se o telefone estiver no cadastro de um usuário do Radar (campo `telefone`, conta não inativada), a conversa já aparece com o nome dele e o selo azul "Systemsat", sem precisar nomear. O índice de telefones (clientes e usuários) é relido a cada minuto. Conversas vinculadas só ao cliente interno Systemsat ganham o mesmo selo.
- Ordem do título: contato do cadastro do cliente, nome dado pela equipe, usuário do Radar com esse telefone, nome no WhatsApp, telefone. Se a conversa for vinculada depois, vale o nome do cadastro.
- Até 60 caracteres; vazio volta ao nome do WhatsApp.

## Rascunhos

O texto digitado e ainda não enviado fica guardado no navegador, por usuário e por conversa (`localStorage`, chave `radar:conversas:rascunhos:<uid>`, ver `app/src/pages/Conversas/rascunhosChat.ts`). Ele volta ao campo quando a pessoa retorna à conversa, mesmo depois de trocar de menu, recarregar a página ou fechar o navegador. Na lista, a conversa com rascunho mostra "Rascunho:" na prévia, exceto a que está aberta. O rascunho sai ao enviar a mensagem, quando o campo é esvaziado ou depois de 14 dias sem alteração. São guardados no máximo os 200 mais recentes. Anexos e áudios gravados não ficam guardados, e nada vai para o servidor, então o rascunho não aparece em outro computador. Com o WhatsApp desconectado, o campo continua liberado para escrever (o rascunho é guardado do mesmo jeito). Enviar, editar e anexar ficam bloqueados, e o Enter mostra um aviso.

## Nova conversa

O botão **Nova conversa** na lista abre um formulário para digitar o número (com DDD) ou buscar um contato de cliente cadastrado, e um nome opcional para a lista. Números de 10 dígitos, ou de 11 com o 9 do celular, ganham o 55; com `+` na frente o número vale como digitado (outros países). O bot confere o número no WhatsApp (`getNumberId`): sem WhatsApp, a tela avisa e mantém o que foi digitado. Se a conversa já existe (mesmo contato com ou sem o nono dígito), abre a mesma. No modo "só clientes", só números cadastrados em clientes são aceitos.

## Materiais (imagens de apoio)

O botão **Materiais** (ícone de imagens, ao lado do clipe) abre as imagens de apoio organizadas em seções. O treinador escolhe até 10 imagens, numeradas na ordem do clique, e envia à conversa aberta. A legenda opcional vai com a primeira imagem. Cada imagem sai como um arquivo comum do chat, assinada e gravada como as demais. Se o WhatsApp falhar no meio do envio, a tela informa quais imagens não saíram e as mantém selecionadas para tentar de novo.

Em **Organizar**, master e treinador (os mesmos perfis do chat) podem:

- criar, renomear, reordenar e excluir seções;
- adicionar várias imagens de uma vez (o título vem do nome do arquivo, sem a numeração do início) ou colar um print;
- renomear, reordenar, mover de seção, trocar a imagem e excluir;
- dar um **link** a um material (botão de corrente), como os vídeos dos Drops do Conhecimento;
- **Adicionar Drop**: título, link do vídeo e capa opcional (escolhida ou colada com Ctrl+V). Sem capa, um link do YouTube (watch, youtu.be, shorts, embed ou live) usa a thumbnail do vídeo, buscada pelo bot no momento do cadastro e guardada como a imagem do material. O bot só acessa `i.ytimg.com`, com o endereço montado a partir do código do vídeo, nunca o link digitado. Primeiro tenta a `maxresdefault` e, se ela não existir, a `hqdefault`. Para links de outros sites, a capa é obrigatória. Se o formulário falhar, ele continua aberto com o que foi digitado e mostra o erro.

**Material com link:** a imagem é só a capa. Na seção, esses materiais aparecem num bloco próprio, "Drops", abaixo das imagens e separado por um divisor; as setas de ordenação movem cada material dentro do próprio bloco. Ao ser escolhido, o material não envia imagem: o link entra no fim do campo de mensagem da conversa, um por linha e na ordem escolhida, para a pessoa conferir e enviar. Numa seleção mista, as imagens são enviadas na hora e os links vão para o campo. Se o envio das imagens falhar, os links já estão no campo e saem da seleção, para não entrarem duas vezes. Se não couberem no campo (4096 caracteres), nada é inserido e a tela avisa. Link vazio remove o link, e o material volta a ser enviado como imagem. Só são aceitos endereços http(s) completos, de até 500 caracteres. O link fica em `materiais_itens.link` (migração 14), e registros antigos ficam sem link.

Excluir uma seção apaga as imagens dela. Mensagens já enviadas aos clientes não mudam. São aceitas imagens JPG, PNG ou WEBP de até 8 MB, e o tipo é conferido pelos bytes do arquivo.

As imagens ficam no PostgreSQL (migração 11: `materiais_secoes` e `materiais_itens`, com o conteúdo em `bytea`) e entram no backup do banco. A lista não traz o conteúdo das imagens: cada miniatura é baixada à parte, com cache por versão. A tela recarrega a lista ao abrir, e um conflito de edição (409) também recarrega.

**Carga inicial:** `scripts/importarMateriais.ts` cria as 13 seções com os títulos definidos a partir da pasta das imagens numeradas. Pode rodar de novo: reaproveita a seção de mesmo nome e pula a imagem que já tem o mesmo título. Na VPS, com o bot já atualizado:

```
docker cp ./materiais <container-do-bot>:/tmp/materiais
docker exec <container-do-bot> npx tsx scripts/importarMateriais.ts /tmp/materiais --dry-run
docker exec <container-do-bot> npx tsx scripts/importarMateriais.ts /tmp/materiais
docker exec <container-do-bot> rm -r /tmp/materiais
```

**Drops do Conhecimento:** `scripts/importarDrops.ts` cria os 18 Drops da página da Universidade (`/wiki/drops`), cada um com a capa e o link do vídeo no YouTube. Cada Drop entra na seção de imagens do mesmo assunto (Cadastro de veículo e rastreador, Comunicação do rastreador, Áreas, Regras e Relatórios), procurada pelo nome exato. Os Drops sem seção equivalente ficam em duas seções novas, Abastecimento e Cadastro de pessoas. A simulação mostra com "+ seção" toda seção que seria criada; um nome que não bate com o de produção aparece ali. As capas são baixadas da própria Universidade e conferidas antes da primeira gravação. Pode rodar de novo: o Drop que já tem o mesmo título na seção é pulado. Na VPS, com o bot já atualizado:

```
docker compose exec bot npx tsx scripts/importarDrops.ts --dry-run
docker compose exec bot npx tsx scripts/importarDrops.ts
```

## Mensagens automáticas

O botão **Automáticas** (ícone de robô, no cabeçalho da lista) abre as respostas automáticas: o Radar responde sozinho quando um contato escreve no momento escolhido. Só `master` e `treinador` veem e editam (as mesmas pessoas que acessam Conversas). Cada mensagem tem nome (só a equipe vê), texto (até 1000 caracteres, sai sem assinatura), situação (ativa ou desativada), intervalo por contato (1 a 168 horas, padrão 12) e **quando enviar**:

- **Fora do expediente:** horário de atendimento por dia da semana; fora dele a mensagem sai. Dia sem atendimento conta o dia todo. Com **Feriados contam como dia sem atendimento** (marcada por padrão nas novas; regras antigas ficam sem), a mensagem também sai o dia todo nos feriados do calendário.
- **Dias da semana:** dias escolhidos, o dia todo ou numa faixa de horário.
- **Datas específicas (feriados):** até 60 datas ou períodos, com opção de repetir todo ano (um período pode virar o ano, como 24/12 a 02/01). O dia todo ou numa faixa de horário.

Regras do envio (`application/use-cases/MensagensAutomaticasChat.ts`, regras puras em `domain/mensagensAutomaticas.ts`):

- Os horários são de Brasília. Início da faixa incluído, fim excluído.
- Se mais de uma valer ao mesmo tempo, sai só uma: datas específicas, depois dias da semana, depois fora do expediente.
- Não sai se alguém da equipe respondeu a conversa nos últimos 30 minutos.
- Cada contato recebe a mesma mensagem no máximo uma vez por intervalo. A reserva é um upsert condicional em `whatsapp_envios_automaticos`: chamadas simultâneas não enviam em dobro. Se o WhatsApp falhar, a reserva é desfeita.
- Só reage a mensagens recebidas em tempo real. Mensagens trazidas pela recuperação após queda não disparam envio.
- A mensagem enviada aparece no chat com o autor `Mensagem automática · <nome>`.
- Com `WHATSAPP_ENVIO_AUTOMATICO_BLOQUEADO=true` as mensagens ficam salvas, mas nada é enviado; a tela avisa.

As mensagens ficam no PostgreSQL (migração 12: `whatsapp_mensagens_automaticas` e `whatsapp_envios_automaticos`). A lista fica em cache no bot e é recarregada a cada gravação.

**Calendário de feriados** (botão **Feriados** na lista de mensagens; `domain/feriados.ts` e `application/use-cases/CalendarioFeriadosChat.ts`):

- Os nacionais são calculados pelo Radar, sem serviço externo: fixos e móveis pela Páscoa (Carnaval segunda e terça, Sexta-feira Santa, Corpus Christi); Consciência Negra a partir de 2024. É a mesma lista que o "Gerar planejamento" da Esteira usa (`app/src/utils/feriados.ts`), que não vê os ajustes da equipe.
- A equipe inclui feriados próprios (estaduais, municipais, recessos), de um ano só ou **todo ano**. Um 29/02 "todo ano" só cai nos anos bissextos.
- Um nacional pode ter nome e data trocados num ano (a data fica no mesmo ano; voltar ao original desfaz o ajuste) ou ser excluído só naquele ano ou em todos. **Restaurar** volta o original no ano e desfaz também a exclusão de todos os anos.
- O calendário fica em cache no bot e é relido a cada gravação. O dia é o de Brasília. O envio só consulta o calendário se alguma mensagem ativa usa os feriados; se a consulta falhar, o dia segue como comum (vale o expediente).
- Fica no PostgreSQL (migração 13: `whatsapp_feriados`, com ids `proprio:<uuid>` e `ajuste:<codigo>:<ano|todos>`).

## Rotas (processo do bot, só `master` e `treinador`)

| Rota | Uso |
|---|---|
| `GET /api/whatsapp/conversas[?recarregar=1]` | Lista (até 300), com `vinculos` do cadastro |
| `GET /api/whatsapp/conversas/:id/mensagens[?antesEm=&antesId=]` | 50 mensagens por página, da mais recente para trás |
| `POST /api/whatsapp/conversas/:id/mensagens` `{ texto, citadaId? }` | Envia texto e registra quem enviou; com `citadaId`, responde citando |
| `GET /api/whatsapp/conversas/:id/foto` | Foto de perfil do contato (imagem); 404 quando ele não tem foto |
| `POST /api/whatsapp/conversas/:id/lida` | Zera as não lidas no Radar (não marca como lida no celular) |
| `POST /api/whatsapp/conversas/:id/midias` `{ arquivo: { base64, mime, nome, voz? }, legenda, citadaId? }` | Envia um arquivo (até 16 MB); `voz: true` converte o áudio e envia como mensagem de voz, sem legenda |
| `PATCH /api/whatsapp/mensagens/:mensagemId` `{ texto }` | Edita (só quem enviou, até 15 min) |
| `DELETE /api/whatsapp/mensagens/:mensagemId` | Apaga para todos (só quem enviou, até 60 h); o texto fica no Radar com a marca |
| `POST /api/whatsapp/mensagens/:mensagemId/encaminhar` `{ conversas: [ids] }` | Encaminha para até 5 conversas; responde `{ encaminhadas, falhas }` |
| `DELETE /api/whatsapp/conversas/:id` | Exclui a conversa só do Radar (mensagens, reações e arquivos) |
| `PUT /api/whatsapp/conversas/:id/nome` `{ nome }` | Nome dado pela equipe ao contato (`""` remove); responde a conversa |
| `GET /api/whatsapp/plantao` | Uids de quem está de plantão: `{ plantonistas }` |
| `PUT /api/whatsapp/plantao/:uid` `{ ativo }` | Põe (`true`) ou tira (`false`) alguém do plantão; responde a lista nova |
| `POST /api/whatsapp/conversas` `{ telefone, nome? }` | Nova conversa: confere o número no WhatsApp e cria (ou devolve) a conversa |
| `POST /api/whatsapp/mensagens/:mensagemId/reacao` `{ emoji }` | Reage pelo número (`""` tira); responde a mensagem com `reacoes` |
| `POST /api/whatsapp/mensagens/:mensagemId/transcricao` | Transcreve um áudio com a IA (ou devolve a transcrição guardada); responde a mensagem com `transcricao` |
| `POST /api/whatsapp/conversas/:id/resumo` `{ mensagemIds, opcoes: { tipos, assuntos } }` | Resume até 300 mensagens da conversa com a IA; responde `{ resumo: { resumo, tipo, assuntos, mensagens, audiosSemTranscricao, inicioEm, fimEm } }` |
| `GET /api/whatsapp/midias/:mensagemId` | Conteúdo do arquivo de uma mensagem (baixa do WhatsApp na hora se ainda não estiver guardado) |
| `GET /api/whatsapp/materiais` | Seções na ordem, cada uma com as imagens (sem o conteúdo): `{ secoes }` |
| `GET /api/whatsapp/materiais/itens/:id/arquivo[?v=]` | Conteúdo da imagem (cache privado de 7 dias; `v` muda quando a imagem é trocada) |
| `POST /api/whatsapp/materiais/secoes` `{ nome }` | Cria uma seção no fim |
| `PATCH /api/whatsapp/materiais/secoes/:id` `{ nome }` | Renomeia |
| `DELETE /api/whatsapp/materiais/secoes/:id` | Exclui com as imagens: `{ imagensExcluidas }` |
| `PUT /api/whatsapp/materiais/secoes/ordem` `{ ids }` | Nova ordem das seções (precisa ter todas; senão 409) |
| `PUT /api/whatsapp/materiais/secoes/:id/ordem` `{ ids }` | Nova ordem das imagens da seção (idem) |
| `POST /api/whatsapp/materiais/itens` `{ secaoId, titulo, imagem, link? }` | Adiciona no fim da seção (`imagem` em base64; com link do YouTube, `imagem` pode ir vazia ou `null` e a capa é a thumbnail do vídeo) |
| `PATCH /api/whatsapp/materiais/itens/:id` `{ titulo?, secaoId?, imagem?, link? }` | Renomeia, move (vai para o fim da seção de destino), troca a imagem ou altera o link (`null` ou vazio remove) |
| `DELETE /api/whatsapp/materiais/itens/:id` | Exclui a imagem |
| `POST /api/whatsapp/conversas/:id/materiais` `{ itens: [ids], legenda }` | Envia até 10, na ordem; responde `{ enviadas, naoEnviadas, erro }` |
| `GET /api/whatsapp/mensagens-automaticas` | Lista: `{ mensagens, envioBloqueado, hojeFeriado }` |
| `POST /api/whatsapp/mensagens-automaticas` `{ nome, texto, ativa, intervaloHoras, quando }` | Cria; dado inválido responde 400 com a primeira mensagem de erro (o formulário já valida campo a campo) |
| `PUT /api/whatsapp/mensagens-automaticas/:id` (mesmo corpo) | Atualiza (404 se não existe) |
| `DELETE /api/whatsapp/mensagens-automaticas/:id` | Exclui, com o controle de envios dela (404 se já foi excluída) |
| `GET /api/whatsapp/feriados?ano=` | Feriados do ano: `{ ano, feriados, ocultos }` (as rotas abaixo respondem o mesmo formato, já atualizado) |
| `POST /api/whatsapp/feriados` `{ nome, data, todoAno }` | Inclui um feriado próprio (até 300) |
| `PUT /api/whatsapp/feriados/:id` (mesmo corpo) | Altera um feriado próprio (404 se foi excluído) |
| `DELETE /api/whatsapp/feriados/:id?ano=` | Exclui um feriado próprio |
| `PUT /api/whatsapp/feriados/nacionais/:codigo/:ano` `{ nome, data }` | Troca nome e data de um nacional naquele ano |
| `DELETE /api/whatsapp/feriados/nacionais/:codigo/:ano[?todosAnos=1]` | Exclui um nacional do calendário (no ano ou em todos) |
| `POST /api/whatsapp/feriados/nacionais/:codigo/:ano/restaurar` | Volta o nacional ao original |

O socket do bot (já restrito a master e treinador) emite `whatsapp-chat` com `{ tipo: 'mensagem', conversa, mensagem }`, `{ tipo: 'conversa', conversa }`, `{ tipo: 'conversa-excluida', conversaId }` ou `{ tipo: 'plantao', plantonistas }`, e `whatsapp-notificacao` só para quem está de plantão (ver Plantão).

## Variáveis do bot

| Variável | Efeito |
|---|---|
| `WHATSAPP_CHAT_SOMENTE_CLIENTES=true` | Grava e mostra só conversas de telefones cadastrados em clientes. Para teste com número pessoal; em produção fica desligada. |
| `WHATSAPP_MIDIA_DIR` | Pasta dos arquivos do chat. No Docker: `/app/data/whatsapp-midia` (volume `whatsapp-midia`). Fora dele: `server/data/whatsapp-midia`. |
| `FFMPEG_PATH` | Caminho do ffmpeg para converter as gravações de voz. Padrão: `ffmpeg` do PATH (no Docker vem instalado pelo `Dockerfile`). |
| `WHATSAPP_ENVIO_AUTOMATICO_BLOQUEADO=true` | A rota `/api/whatsapp/send` (avisos de progresso, gestão, chamados) responde 403. Só o chat envia; as mensagens automáticas também não saem. Para teste local com dados reais. |

## Teste local com dados reais

1. Na VPS, exporte só os dados e copie o arquivo para fora do repositório no seu computador:
   ```
   sudo -u postgres pg_dump --data-only --column-inserts radar > /tmp/radar-dados.sql
   ```
   Depois apague `/tmp/radar-dados.sql` na VPS.
2. Em `server/`, com `npm run db:local` aberto: `npm run db:local:importar -- caminho/radar-dados.sql`. Os dados locais são substituídos; produção não é tocada. Apague o arquivo depois: ele contém dados de clientes.
3. Suba os processos com login real do Firebase (os usuários da cópia têm os ids de produção) e as proteções ligadas:
   - API: `USE_FIREBASE_EMULATOR=false API_PORT=5002 DATABASE_URL=postgres://postgres:radar-local@127.0.0.1:54329/radar SSX_DESK_API_KEY= npm run dev:api`
   - Bot: `USE_FIREBASE_EMULATOR=false PORT=5003 DATABASE_URL=... WWEBJS_AUTH_PATH=./.wwebjs_auth/teste-local WHATSAPP_CHAT_SOMENTE_CLIENTES=true WHATSAPP_ENVIO_AUTOMATICO_BLOQUEADO=true npm run dev`
   - App (em `app/`): `VITE_USE_FIREBASE_EMULATOR=false VITE_RADAR_API_URL=http://localhost:5002 VITE_WHATSAPP_API_URL=http://localhost:5003 npx vite --port 5174`
4. Na tela WhatsApp do app local, leia o QR Code com o número de teste. Ao terminar, desconecte o aparelho em "Aparelhos conectados" no celular.
5. Não use a tela Usuários no ambiente local: ela altera as contas reais do Firebase.

## Validação

`npm run test:whatsapp-chat` (regras de telefone e tipos, gravação sem duplicar, não lidas, autor, paginação, recuperação, modo só clientes, bloqueio de envios, assinatura, arquivos recebidos e enviados, limites e guarda de 90 dias, tiques de entrega e autor na lista, download da recuperação, responder citando, editar, apagar e encaminhar com as regras de autor e prazo, reações, nova conversa, fotos de perfil, exclusão de conversa, transcrição de áudio sem chamadas repetidas e resumo com tabulação validada pelas listas, materiais: validação de imagem e de link, capa automática do YouTube, ordem e envio em sequência) e `npm run test:postgres` (migrações e repositório dos materiais).

## Publicação

- Reconstruir **API e bot** (`docker compose up -d --build`): as migrações 3 a 11 rodam sozinhas e o volume `whatsapp-midia` é criado pelo `docker-compose.yml`.
- Se houver proxy (nginx ou similar) na frente do bot, o limite do corpo da requisição precisa aceitar anexos de 16 MB em base64 (cerca de 22 MB): por exemplo `client_max_body_size 25m;`. Sem isso, o envio de arquivos maiores falha com erro 413.
