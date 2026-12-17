/**
 * Histórico de atualizações do Radar, exibido no pop-up de Novidades (ao entrar) e na tela
 * /novidades. Para publicar uma mudança, acrescente uma entrada NO TOPO da lista:
 *
 * - `id`: `AAAA-MM-DD-NN`, com NN crescente no mesmo dia (a mais nova tem o maior número).
 *   É a chave do "já vi": nunca reaproveite nem altere o id de uma entrada publicada.
 * - `perfis`: quem vê a novidade (omitido = todos). Use os mesmos perfis que acessam a tela.
 * - Texto para quem usa o sistema: o que mudou e como usar, sem termos técnicos.
 * - `tour` (opcional): passos do "Ver onde mudou". Cada passo destaca o elemento marcado na tela
 *   com `data-tour="<alvo>"` (acrescente o atributo no componente) e pode contar como era `antes`.
 *   Prefira alvos que sempre aparecem para os perfis da novidade, sem depender de dados.
 *   Para mostrar a tela antiga, capture a área com `npm run tour:captura` (ver o script) e
 *   preencha `imagemAntes`, `imagemAntesClaro` e `alvoAntes`.
 */

export type TipoNovidade = "novidade" | "melhoria" | "correcao";

export type PerfilNovidade = "master" | "treinador" | "cs" | "suporte" | "painel";

export interface Novidade {
  id: string;
  /** Dia da publicação, `AAAA-MM-DD`. */
  data: string;
  area: string;
  tipo: TipoNovidade;
  titulo: string;
  descricao: string;
  perfis?: PerfilNovidade[];
  /** Passos do tour guiado ("Ver onde mudou"), na ordem. */
  tour?: PassoTour[];
}

export interface PassoTour {
  /**
   * Tela do passo, como no menu (ex.: "/conversas" ou "/relatorios?aba=score"). Omitida, vale a do
   * passo anterior ou, no primeiro passo, a tela onde o tour começou.
   */
  rota?: string;
  /** Valor de `data-tour` do elemento a destacar. Omitido: só o balão, no centro da tela. */
  alvo?: string;
  titulo: string;
  texto: string;
  /** Como era antes da mudança, mostrado em "Antes". */
  antes?: string;
  /**
   * Captura da tela antiga (tema escuro), servida de `public/`. Em "Antes" ela aparece sobre a área
   * `alvoAntes` da tela atual, com uma barra para comparar. Gere com `npm run tour:captura`.
   */
  imagemAntes?: string;
  /** A mesma captura no tema claro; sem ela, o tema claro usa `imagemAntes`. */
  imagemAntesClaro?: string;
  /** `data-tour` da área que a captura cobre (ex.: o cabeçalho inteiro). Omitido: o próprio `alvo`. */
  alvoAntes?: string;
  /** Se o alvo não aparecer (ex.: menu recolhido no celular), o passo é pulado em vez de avisar. */
  opcional?: boolean;
}

const GESTORES: PerfilNovidade[] = ["master", "treinador"];
const EQUIPE: PerfilNovidade[] = ["master", "treinador", "cs", "suporte"];

export const NOVIDADES: Novidade[] = [
  {
    id: "2026-12-17-01",
    data: "2026-12-17",
    area: "Score",
    tipo: "novidade",
    titulo: "Cálculo de score com a percepção do aprendizado",
    descricao:
      "\"Calcular Score do Cliente\" agora tem duas etapas. Na primeira, dê de 0 a 2 pontos para Participação, Atenção, Compreensão, Aplicação e Evolução; o preenchimento é opcional, critério em branco conta como 0 e o total vale até 6 pontos no score. Na segunda, responda se o cliente entra pelo computador, compartilha a tela, faltou 2 dias seguidos e reclama do sistema, que somam até 4 pontos (não reclamar do sistema passou de 2 para 1 ponto). O score continua indo até 10, com Fast a partir de 6. As outras quatro perguntas e o \"± Ajustar pontos\" deixaram de existir. Os scores já calculados não mudam até um novo cálculo.",
    perfis: EQUIPE,
  },
  {
    id: "2026-12-16-02",
    data: "2026-12-16",
    area: "Gamificação",
    tipo: "novidade",
    titulo: "Calibre os pesos do Próximo cliente",
    descricao:
      "Em Gamificação, abra \"Próximo cliente\" e use \"Calibrar pesos\" para ajustar quanto cada treinamento recente pesa conforme a idade (por exemplo, até 10 dias, de 11 a 15 dias, de 16 a 30 dias) e quanto cada cliente na esteira pesa conforme o progresso. Dá para mudar os dias de cada faixa, os pesos, incluir ou remover faixas e voltar ao padrão. A fila é recalculada assim que você salva (para o restante da equipe, em até 5 minutos). O fator de capacidade de cada treinador continua no cadastro, em Usuários.",
    perfis: ["master"],
  },
  {
    id: "2026-12-16-01",
    data: "2026-12-16",
    area: "Histórico",
    tipo: "correcao",
    titulo: "Score acompanha a troca de tipo da Dúvida",
    descricao:
      "Uma ocorrência de Dúvida com o Suporte ou com o Treinamento reduz o score do cliente por 15 dias. Agora, ao editar essa ocorrência e trocar o tipo (por exemplo, para Solicitação), a redução é retirada e o score do cliente volta ao valor anterior, inclusive a classificação Fast ou Safety. O contrário também vale: ao trocar outro tipo por Dúvida, o score é reduzido em 1 ponto, por 15 dias contados da data do contato (se o contato tiver mais de 15 dias, nada muda).",
    perfis: EQUIPE,
  },
  {
    id: "2026-12-15-05",
    data: "2026-12-15",
    area: "Home",
    tipo: "melhoria",
    titulo: "Filtro de clientes com cadastro incompleto",
    descricao:
      "Em Filtros, na Home, o novo campo de cadastro mostra só os clientes com o \"!\" de cadastro incompleto, ou só os que não têm uma informação específica (por exemplo, sem CS responsável ou sem valor do contrato). Como a lista Ongoing não tem o aviso de cadastro, ela fica vazia enquanto o filtro estiver ligado.",
    perfis: EQUIPE,
  },
  {
    id: "2026-12-15-04",
    data: "2026-12-15",
    area: "Menu",
    tipo: "correcao",
    titulo: "Menu lateral certo com a tela ampliada",
    descricao:
      "Com zoom alto no navegador, o botão de abrir e recolher o menu lateral ficava por cima do botão Home. Agora cada item mantém o seu lugar e, quando a tela não comporta o menu inteiro, ele rola.",
  },
  {
    id: "2026-12-15-03",
    data: "2026-12-15",
    area: "Home",
    tipo: "novidade",
    titulo: "Aviso de cadastro incompleto ao lado do cliente",
    descricao:
      "Nas listas da Home (menos Ongoing), um \"!\" amarelo ao lado do nome indica que faltam dados no cadastro do cliente. Clique nele para ver o que falta, como CS responsável, comercial responsável, ID Central, produto, valor do contrato, contato com telefone ou persona. Treinadores e Masters têm o botão \"Completar cadastro\", que abre a edição do cliente; quando tudo estiver preenchido, o \"!\" some.",
    perfis: EQUIPE,
  },
  {
    id: "2026-12-15-02",
    data: "2026-12-15",
    area: "Conversas",
    tipo: "correcao",
    titulo: "Barra do áudio não fica mais escondida atrás do menu",
    descricao:
      "A barra que aparece quando um áudio continua tocando depois de trocar de conversa (com o nome do contato, o tempo e a velocidade) ficava parcialmente coberta pelo menu lateral, principalmente com o menu aberto. Agora ela aparece sempre ao lado do menu, aberto ou recolhido.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-15-01",
    data: "2026-12-15",
    area: "Integrações",
    tipo: "melhoria",
    titulo: "Sino com as últimas atualizações do sistema do CS",
    descricao:
      "Perdeu o aviso no canto da tela? O menu ganhou o sino de Notificações, com as atualizações que o sistema do CS registrou nas ocorrências nos últimos 30 dias. O número vermelho mostra quantas chegaram desde a última vez que você abriu a lista. Em cada item, \"Abrir\" leva à ocorrência e \"Estou ciente\" tira o item da lista sem abrir nada (o aviso do canto da tela também tem esse botão). Para não misturar o trabalho de todos, cada pessoa agora recebe os avisos e vê no sino só as ocorrências sob sua responsabilidade; o Master continua vendo todas.",
    perfis: EQUIPE,
    tour: [
      {
        alvo: "sino-avisos",
        opcional: true,
        titulo: "Notificações de ocorrências",
        texto: "Clique no sino para ver as últimas atualizações que o sistema do CS registrou nas suas ocorrências. Abra cada uma ou marque \"Estou ciente\" para tirá-la da lista.",
        antes: "Não havia lista: a atualização aparecia só no aviso do canto da tela, por alguns segundos.",
      },
    ],
  },
  {
    id: "2026-12-14-04",
    data: "2026-12-14",
    area: "Conversas",
    tipo: "melhoria",
    titulo: "Áudios seguidos tocam em sequência",
    descricao:
      "Como no WhatsApp: ao terminar um áudio, o próximo toca sozinho se a mensagem seguinte da conversa também for um áudio. Um bipe curto marca a passagem para o próximo e outro avisa quando a sequência termina. Para interromper, pause ou feche o áudio a qualquer momento.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-14-03",
    data: "2026-12-14",
    area: "Validação do conhecimento",
    tipo: "melhoria",
    titulo: "Pontos da validação aprovada na hora e aviso de conclusão com os 80%",
    descricao:
      "Ao concluir uma validação aprovada, os pontos de \"Validação do conhecimento aprovada\" entram na Gamificação em poucos segundos, sem a espera de alguns minutos que havia antes. E a mensagem de WhatsApp que avisa os supervisores sobre a conclusão da esteira agora informa que o cliente atingiu o mínimo de 80% na validação e está apto a receber o certificado.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-14-02",
    data: "2026-12-14",
    area: "Integrações",
    tipo: "novidade",
    titulo: "Chaves de acesso para sistemas parceiros",
    descricao:
      "Na tela Integrações, o Master cria uma chave para cada sistema que vai se conectar ao Radar (por exemplo, o sistema do CS), escolhe o que ele pode fazer e, se quiser, o endereço que recebe os avisos da esteira. A chave aparece uma única vez, para copiar e entregar ao responsável pelo sistema. Na mesma lista dá para editar as permissões e o endereço dos avisos de uma chave sem trocá-la, testar o envio, ver o que foi entregue e revogar uma chave quando o acesso não for mais necessário.",
    perfis: ["master"],
    tour: [
      {
        rota: "/integracoes",
        alvo: "integracoes-chaves",
        titulo: "Chaves de API",
        texto: "Crie, edite, teste e revogue aqui as chaves dos sistemas parceiros. Só o Master vê esta parte.",
      },
    ],
  },
  {
    id: "2026-12-14-01",
    data: "2026-12-14",
    area: "Integrações",
    tipo: "novidade",
    titulo: "Radar conectado ao sistema do CS",
    descricao:
      "O menu ganhou a tela Integrações, com tudo o que o sistema do CS precisa para se conectar ao Radar: consultar as ocorrências de um cliente pelo IdCentral, receber avisos quando um cliente é suspenso, entra em risco de churn ou é cancelado, e registrar atualizações nas ocorrências. Quando o sistema do CS registrar uma atualização, aparece um aviso no canto da tela com o resumo e o botão \"Abrir ocorrência\"; no Histórico, essas atualizações aparecem marcadas com o nome do sistema.",
    tour: [
      {
        alvo: "menu-integracoes",
        opcional: true,
        titulo: "Nova tela Integrações",
        texto: "Por aqui você vê como o sistema do CS se conecta ao Radar e quais avisos ele recebe.",
      },
    ],
  },
  {
    id: "2026-12-11-01",
    data: "2026-12-11",
    area: "Validação do conhecimento",
    tipo: "melhoria",
    titulo: "Novo visual do certificado de treinamento",
    descricao:
      "Os certificados ganharam a nova arte Systemsat · Infinity, com o nome do participante em destaque e os campos Ênfase, Carga horária, Período e Data de emissão. O tipo \"Roubo e Furto\" passou a se chamar \"Segurança\".",
    perfis: GESTORES,
  },
  {
    id: "2026-12-10-02",
    data: "2026-12-10",
    area: "Histórico",
    tipo: "novidade",
    titulo: "Transferir ocorrência para outra pessoa",
    descricao:
      "Quando alguém registra uma ocorrência no lugar de outra pessoa (por exemplo, gerou o CSAT de um treinamento porque o treinador estava sem acesso), agora dá para corrigir o responsável. Abra a ocorrência no Histórico e toque em \"Transferir\", ao lado do nome do responsável. Os pontos de gamificação daquela ocorrência vão junto para o novo responsável, com o mesmo valor, e a troca fica registrada nas atualizações.",
    perfis: ["master"],
  },
  {
    id: "2026-12-09-05",
    data: "2026-12-09",
    area: "Novidades",
    tipo: "novidade",
    titulo: "Tour guiado: veja onde cada mudança aconteceu",
    descricao:
      "As novidades com o botão \"Ver onde mudou\" agora levam você até a tela certa e destacam o ponto exato da mudança, passo a passo. Quando houver, toque em \"Antes\": em algumas novidades a tela antiga aparece por cima da atual, com uma barra para arrastar e comparar como era e como ficou. Durante o tour o restante da tela fica bloqueado, para você não clicar em nada sem querer; use as setas do teclado para avançar e voltar, e Esc ou \"Encerrar\" para sair. No fim, você volta para onde estava.",
    tour: [
      {
        alvo: "menu-novidades",
        opcional: true,
        titulo: "Novidades sempre à mão",
        texto: "Por aqui você abre a lista completa do que mudou no Radar, filtrando por área e por tipo.",
      },
      {
        rota: "/novidades",
        alvo: "novidades-ver-tour",
        titulo: "Botão \"Ver onde mudou\"",
        texto: "Aparece nas novidades que têm tour. Clique para o Radar abrir a tela e mostrar a mudança no lugar em que ela está.",
        antes: "A novidade era só um texto: era preciso procurar sozinho em que tela e em que botão a mudança tinha acontecido.",
      },
    ],
  },
  {
    id: "2026-12-09-04",
    data: "2026-12-09",
    area: "Validação do conhecimento",
    tipo: "melhoria",
    titulo: "Perguntas de qualquer tema na validação",
    descricao:
      "Ao substituir ou adicionar perguntas numa avaliação, agora dá para escolher perguntas de qualquer tema, não só dos temas usados para montar o formulário. Isso ajuda quando o cliente troca de módulo, por exemplo deixando Gestão de Multas para aprender Videotelemetria. As perguntas dos temas que já estão na avaliação aparecem primeiro, e as \"Seções da avaliação\" mostram os temas das perguntas que ficaram no formulário.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-09-03",
    data: "2026-12-09",
    area: "Conversas",
    tipo: "melhoria",
    titulo: "Clientes em Ongoing identificados nas conversas",
    descricao:
      "Quando o contato é de um cliente em Ongoing, o nome da empresa nas Conversas aparece com \"(Ongoing)\" ao lado, na lista, no topo da conversa aberta e nos avisos de mensagem nova.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-09-02",
    data: "2026-12-09",
    area: "Histórico",
    tipo: "melhoria",
    titulo: "Treinador também pode concluir a capacitação unilateralmente",
    descricao:
      "Ao registrar uma ocorrência Informativa no Histórico, o Treinador agora também vê a opção \"Concluir capacitação unilateralmente\". Ao marcar e salvar, o cliente sai da esteira como concluído. Para desfazer, edite a mesma ocorrência e desmarque a opção.",
    perfis: ["treinador"],
  },
  {
    id: "2026-12-09-01",
    data: "2026-12-09",
    area: "Histórico",
    tipo: "melhoria",
    titulo: "CS também pode marcar cliente cancelado",
    descricao:
      "Ao registrar uma ocorrência Informativa no Histórico, o CS agora também vê a opção \"Cliente cancelado\". Ao marcar e salvar, o cliente vai para os Cancelados e a gestão é avisada, como já acontecia. O cancelamento é definitivo e não pode ser desfeito, então confira o cliente antes de salvar.",
    perfis: ["cs"],
  },
  {
    id: "2026-12-08-04",
    data: "2026-12-08",
    area: "Conversas",
    tipo: "melhoria",
    titulo: "Rascunho guardado nas conversas",
    descricao:
      "O texto que você começa a escrever numa conversa fica guardado: dá para ir a outro menu, recarregar a página ou fechar o navegador e continuar depois de onde parou. Na lista, as conversas com texto não enviado mostram \"Rascunho:\". O rascunho some ao enviar a mensagem ou depois de 14 dias sem mexer. Arquivos anexados e áudios gravados não ficam guardados. Com o WhatsApp desconectado, o campo continua liberado para escrever; o envio volta quando a conexão voltar.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-08-03",
    data: "2026-12-08",
    area: "Usuários",
    tipo: "correcao",
    titulo: "Perfil e status da lista de usuários mais fáceis de ler",
    descricao:
      "Na lista de usuários, os selos de Perfil (como \"+ Treinador\") e de Status (como \"Fora da fila\") ficam lado a lado quando há espaço e, nas telas mais estreitas, um embaixo do outro, alinhados e sem quebrar o texto.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-08-02",
    data: "2026-12-08",
    area: "Tarefas",
    tipo: "melhoria",
    titulo: "Botão das tarefas no lugar que você quiser",
    descricao:
      "Se o botão das tarefas estiver cobrindo algo, clique nele, segure e arraste para onde preferir. O Radar guarda esse lugar para as próximas vezes, e o painel abre para o lado em que houver espaço. Para voltar ao canto de sempre, abra as tarefas e use o botão de seta ao lado do X.",
    tour: [
      {
        alvo: "tarefas-botao",
        titulo: "Arraste o botão das tarefas",
        texto: "Clique, segure e arraste este botão para onde ele não atrapalhe. O Radar guarda o lugar escolhido e o painel abre para o lado em que houver espaço.",
        antes: "O botão ficava sempre fixo no canto inferior direito e podia cobrir botões ou informações que estavam atrás dele.",
      },
    ],
  },
  {
    id: "2026-12-08-01",
    data: "2026-12-08",
    area: "Conversas",
    tipo: "novidade",
    titulo: "Drops do Conhecimento nos Materiais",
    descricao:
      "Os Drops do Conhecimento chegaram aos Materiais: em cada seção, eles aparecem num bloco próprio, abaixo das imagens. Ao escolher um Drop, o link vai para o campo de mensagem, para você conferir e enviar; as imagens comuns continuam sendo enviadas como antes. Em Organizar, use \"Adicionar Drop\" para incluir um vídeo novo com título e link; se não tiver uma capa, o Radar usa a imagem do próprio vídeo do YouTube. O botão de corrente adiciona, troca ou remove o link de um material.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-07-06",
    data: "2026-12-07",
    area: "Histórico",
    tipo: "melhoria",
    titulo: "Busca no assunto da Solicitação e da Dúvida",
    descricao:
      "Ao registrar uma Solicitação ou Dúvida, digite parte do assunto para filtrar a lista; acentos não atrapalham a busca. Se o assunto não existir, o Master cria um novo ali mesmo, pelo botão \"Novo assunto\", e ele já fica marcado na ocorrência.",
    perfis: ["master", "treinador", "suporte"],
  },
  {
    id: "2026-12-07-05",
    data: "2026-12-07",
    area: "Conversas",
    tipo: "novidade",
    titulo: "Mensagens automáticas",
    descricao:
      "O botão Automáticas, em Conversas, cadastra respostas que saem sozinhas quando o cliente escreve: fora do expediente ou em datas específicas. Cada contato recebe a mesma mensagem no máximo uma vez a cada 12 horas (dá para mudar), e nada é enviado se alguém da equipe respondeu nos últimos 30 minutos.",
    perfis: GESTORES,
    tour: [
      {
        rota: "/conversas",
        alvo: "menu-conversas",
        opcional: true,
        titulo: "Abra as Conversas",
        texto: "As mensagens automáticas ficam na tela de Conversas.",
      },
      {
        alvo: "conversas-automaticas",
        titulo: "Botão Automáticas",
        texto: "Aqui você cadastra respostas que saem sozinhas quando o cliente escreve fora do expediente ou em datas específicas.",
        antes: "Não havia resposta automática: quem escrevia fora do expediente ficava sem retorno até alguém da equipe ver a mensagem.",
        alvoAntes: "conversas-cabecalho",
        imagemAntes: "/novidades/2026-12-07-05-antes.png",
        imagemAntesClaro: "/novidades/2026-12-07-05-antes-claro.png",
      },
    ],
  },
  {
    id: "2026-12-07-04",
    data: "2026-12-07",
    area: "Conversas",
    tipo: "novidade",
    titulo: "Calendário de feriados",
    descricao:
      "Na mensagem de fora do expediente, marque \"Feriados contam como dia sem atendimento\" para ela sair o dia todo nos feriados. Os feriados nacionais já vêm no calendário, inclusive Carnaval e Corpus Christi. Em Automáticas > Feriados, dá para incluir feriados próprios (estaduais, municipais, recessos), mudar a data de um nacional ou excluí-lo e restaurá-lo depois.",
    perfis: GESTORES,
    tour: [
      {
        rota: "/conversas",
        alvo: "conversas-automaticas",
        titulo: "Feriados ficam em Automáticas",
        texto: "Abra Automáticas e use a parte de Feriados para conferir os nacionais e incluir feriados próprios, como estaduais, municipais e recessos.",
        antes: "Os feriados não eram considerados: a mensagem de fora do expediente seguia só os dias da semana e os horários.",
      },
    ],
  },
  {
    id: "2026-12-07-03",
    data: "2026-12-07",
    area: "Validação do conhecimento",
    tipo: "melhoria",
    titulo: "Certificado Systemsat ao final da trilha",
    descricao:
      "As trilhas terminam em \"Certificado Systemsat\". Quando o cliente é aprovado na validação (80% ou mais), a validação e o certificado são marcados juntos com a data da aprovação.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-07-02",
    data: "2026-12-07",
    area: "Esteira",
    tipo: "correcao",
    titulo: "Esteira só conclui com a validação aprovada",
    descricao:
      "Uma data prevista na linha da Validação do conhecimento fazia o cliente parecer ter concluído a esteira sem ter feito a validação. Agora a esteira só conclui quando o cliente é aprovado, e o planejamento não agenda mais a validação nem o certificado.",
    perfis: EQUIPE,
  },
  {
    id: "2026-12-07-01",
    data: "2026-12-07",
    area: "Conversas",
    tipo: "melhoria",
    titulo: "Escrever pelo celular",
    descricao:
      "No celular, o campo de mensagem ocupa a largura toda; os botões ficam numa linha abaixo, com Enviar à direita. A tela não passa mais da altura da janela, então o campo fica sempre à vista.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-04-08",
    data: "2026-12-04",
    area: "Treinamentos",
    tipo: "melhoria",
    titulo: "Treinamento como solicitante",
    descricao:
      "No registro de treinamento, o campo \"Quem solicitou\" agora tem a opção Treinamento, para agendas pedidas pela própria equipe de treinamento. Vale no Histórico, na Gamificação e na Validação de Conhecimento.",
    perfis: ["master", "treinador"],
  },
  {
    id: "2026-12-04-07",
    data: "2026-12-04",
    area: "Sistema",
    tipo: "novidade",
    titulo: "Novidades do Radar",
    descricao:
      "Ao entrar, este aviso mostra o que mudou desde o seu último acesso. O histórico completo fica em Novidades, no menu lateral, com filtros por área e tipo.",
    tour: [
      {
        alvo: "menu-novidades",
        opcional: true,
        titulo: "Novidades no menu",
        texto: "O histórico completo do que mudou no Radar fica aqui, no menu lateral.",
      },
      {
        rota: "/novidades",
        alvo: "novidades-filtros",
        titulo: "Filtre por área e tipo",
        texto: "Use os filtros para ver só o que mudou numa área, como Conversas ou Histórico, ou só as novidades, melhorias ou correções.",
      },
    ],
  },
  {
    id: "2026-12-04-06",
    data: "2026-12-04",
    area: "Conversas",
    tipo: "novidade",
    titulo: "Materiais para enviar ao cliente",
    descricao:
      "O botão Materiais, ao lado do clipe, abre imagens de apoio organizadas por seção (Cadastro, Relatórios, Performance, SSX Mobile e outras). Marque até 10 imagens; elas saem na ordem numerada, e a legenda vai com a primeira. Em Organizar, dá para criar seções, adicionar imagens (ou colar um print), renomear, reordenar, mover e excluir.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-04-05",
    data: "2026-12-04",
    area: "Conversas",
    tipo: "novidade",
    titulo: "Mensagem de voz e prévia do anexo",
    descricao:
      "O botão do microfone grava um áudio que chega ao cliente como mensagem de voz. Antes de enviar, dá para ouvir a gravação. Imagens, vídeos e áudios anexados também mostram uma prévia antes do envio.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-04-04",
    data: "2026-12-04",
    area: "Histórico",
    tipo: "melhoria",
    titulo: "Nota CSAT em estrelas",
    descricao:
      "A Nota CSAT do Suporte e os resultados do Treinamento agora são registrados em estrelas, de 1 a 5, como o cliente respondeu. Nos indicadores, 4 ou 5 estrelas contam como Bom. Os registros antigos de Bom e Ruim continuam aparecendo.",
    perfis: EQUIPE,
  },
  {
    id: "2026-12-04-03",
    data: "2026-12-04",
    area: "Home",
    tipo: "melhoria",
    titulo: "Nome e telefone de quem falou com o Suporte",
    descricao:
      "O aviso de cliente que contatou o Suporte mostra o nome e o telefone da pessoa que falou no SSX Desk, também no detalhe da ocorrência. Em Conversas, \"Abrir conversa\" já usa o número dessa pessoa.",
    perfis: EQUIPE,
  },
  {
    id: "2026-12-04-02",
    data: "2026-12-04",
    area: "Conversas",
    tipo: "correcao",
    titulo: "Filtro \"Sem vínculo\" sem a equipe Systemsat",
    descricao: "O filtro \"Sem vínculo\" mostrava usuários do Radar. Agora lista só contatos que ainda não têm cliente vinculado.",
    perfis: GESTORES,
    tour: [
      {
        rota: "/conversas",
        alvo: "conversas-filtro-sem-vinculo",
        titulo: "Filtro \"Sem vínculo\"",
        texto: "Mostra só os contatos que ainda não têm cliente vinculado, para você vincular ou dar nome a eles.",
        antes: "O filtro também mostrava usuários do Radar, misturando a equipe Systemsat com os contatos de clientes.",
      },
    ],
  },
  {
    id: "2026-12-03-02",
    data: "2026-12-03",
    area: "Conversas",
    tipo: "melhoria",
    titulo: "Atendimento pelo celular",
    descricao:
      "A tela Conversas ficou mais confortável no celular: botões maiores para o toque, campos que não dão zoom ao tocar, filtros que rolam para o lado e janelas quase em tela cheia.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-03-01",
    data: "2026-12-03",
    area: "Conversas",
    tipo: "novidade",
    titulo: "Resumo do atendimento com IA",
    descricao:
      "Selecione as mensagens (ou o dia inteiro) e peça o resumo: a IA escreve o atendimento e sugere o tipo e os assuntos, e você confere e salva a ocorrência do cliente. Áudios podem ser transcritos, e o áudio continua tocando ao trocar de conversa.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-02-04",
    data: "2026-12-02",
    area: "Conversas",
    tipo: "novidade",
    titulo: "Plantão com aviso e som",
    descricao:
      "Em Plantão, escolha quem recebe o aviso de mensagem nova. Quem está de plantão vê um pop-up com som em qualquer tela do Radar. Também dá para excluir uma conversa só do Radar e dar nome a contatos sem cliente vinculado.",
    perfis: GESTORES,
    tour: [
      {
        rota: "/conversas",
        alvo: "conversas-plantao",
        titulo: "Plantão",
        texto: "Escolha aqui quem recebe o aviso de mensagem nova. Quem está de plantão vê um pop-up com som em qualquer tela do Radar.",
        antes: "Não havia Plantão: ninguém era escolhido para receber o aviso de mensagem nova.",
        alvoAntes: "conversas-cabecalho",
        imagemAntes: "/novidades/2026-12-02-04-antes.png",
        imagemAntesClaro: "/novidades/2026-12-02-04-antes-claro.png",
      },
    ],
  },
  {
    id: "2026-12-02-03",
    data: "2026-12-02",
    area: "Conversas",
    tipo: "novidade",
    titulo: "Reações, emojis e nova conversa",
    descricao:
      "Reaja às mensagens como no WhatsApp e use o seletor de emojis com busca em português. O botão Nova conversa inicia um atendimento pelo número ou pelo contato de um cliente. A foto do contato aparece na lista.",
    perfis: GESTORES,
    tour: [
      {
        rota: "/conversas",
        alvo: "conversas-nova-conversa",
        titulo: "Nova conversa",
        texto: "Inicie um atendimento pelo número de telefone ou pelo contato de um cliente.",
        antes: "Não havia como iniciar uma conversa pelo Radar: o cabeçalho tinha só o botão de atualizar.",
        alvoAntes: "conversas-cabecalho",
        imagemAntes: "/novidades/2026-12-02-03-antes.png",
        imagemAntesClaro: "/novidades/2026-12-02-03-antes-claro.png",
      },
    ],
  },
  {
    id: "2026-12-02-02",
    data: "2026-12-02",
    area: "Conversas",
    tipo: "novidade",
    titulo: "Responder, encaminhar, editar e apagar",
    descricao:
      "Pela setinha da mensagem (ou pelo botão direito): responder citando, encaminhar para até 5 conversas, copiar, editar em até 15 minutos e apagar para todos. A lista mostra quem enviou a última mensagem e os tiques de entrega e leitura.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-02-01",
    data: "2026-12-02",
    area: "Esteira",
    tipo: "melhoria",
    titulo: "PDF da aplicação só com clientes em implantação",
    descricao: "A escolha de clientes do PDF da aplicação dos temas deixou de listar clientes Ongoing e cancelados.",
    perfis: EQUIPE,
    tour: [
      {
        rota: "/esteira",
        alvo: "esteira-pdf-aplicacao",
        titulo: "Só clientes em implantação",
        texto: "Ao abrir o PDF da aplicação, a lista de clientes mostra apenas quem está em implantação.",
        antes: "A lista também trazia clientes Ongoing e cancelados.",
      },
    ],
  },
  {
    id: "2026-12-01-02",
    data: "2026-12-01",
    area: "Conversas",
    tipo: "novidade",
    titulo: "Arquivos e prints no chat",
    descricao:
      "Receba e envie imagens, áudios, vídeos e documentos (até 16 MB), inclusive colando um print com Ctrl+V. As mensagens enviadas pelo Radar saem com o seu nome.",
    perfis: GESTORES,
  },
  {
    id: "2026-12-01-01",
    data: "2026-12-01",
    area: "Home",
    tipo: "novidade",
    titulo: "Coluna ID Central",
    descricao: "As esteiras da Home ganharam a coluna ID Central. Ela vem oculta: ative em Colunas. Ela também sai na exportação para Excel.",
    perfis: EQUIPE,
    tour: [
      {
        rota: "/home",
        alvo: "home-colunas",
        titulo: "Ative a coluna ID Central",
        texto: "A coluna vem oculta. Clique em Colunas e marque ID Central; ela também sai na exportação para Excel.",
      },
    ],
  },
  {
    id: "2026-11-30-03",
    data: "2026-11-30",
    area: "Gamificação",
    tipo: "novidade",
    titulo: "Pontuações configuráveis e pontos automáticos",
    descricao:
      "O Master define quantos pontos vale cada ação e os pontos de Gol no prazo, Gol fora do prazo e Validação aprovada. Esses pontos passam a ser lançados sozinhos, uma vez por cliente. Valores novos valem só para os próximos lançamentos.",
    perfis: GESTORES,
  },
  {
    id: "2026-11-30-02",
    data: "2026-11-30",
    area: "Esteira",
    tipo: "novidade",
    titulo: "PDF da aplicação dos temas",
    descricao:
      "Gere um PDF da aplicação dos temas para um ou vários clientes, com o resumo, a tabela D-0 a D-30 e o gráfico. Com vários clientes, o PDF traz também um quadro comparativo.",
    perfis: EQUIPE,
    tour: [
      {
        rota: "/esteira",
        alvo: "esteira-pdf-aplicacao",
        titulo: "PDF da aplicação",
        texto: "Escolha um ou vários clientes para gerar o PDF com o resumo, a tabela D-0 a D-30 e o gráfico. Com vários clientes, vem também um quadro comparativo.",
        antes: "Na Esteira, só dava para salvar a empresa e baixar a imagem; o PDF da aplicação dos temas não existia.",
        alvoAntes: "esteira-download",
        imagemAntes: "/novidades/2026-11-30-02-antes.png",
        imagemAntesClaro: "/novidades/2026-11-30-02-antes-claro.png",
      },
    ],
  },
  {
    id: "2026-11-30-01",
    data: "2026-11-30",
    area: "Tarefas",
    tipo: "melhoria",
    titulo: "Editar o nome de uma tarefa",
    descricao: "Em tarefas criadas à mão, \"Editar tarefa\" permite mudar também o nome, além do prazo e da prioridade.",
    perfis: EQUIPE,
  },
  {
    id: "2026-11-27-02",
    data: "2026-11-27",
    area: "Conversas",
    tipo: "novidade",
    titulo: "Conversas do WhatsApp no Radar",
    descricao:
      "A tela Conversas mostra as conversas do número do WhatsApp conectado, ligadas ao cliente pelo telefone do cadastro. Dá para ler e responder pelo Radar, em tempo real.",
    perfis: GESTORES,
    tour: [
      {
        rota: "/conversas",
        alvo: "menu-conversas",
        opcional: true,
        titulo: "Conversas no menu",
        texto: "As conversas do WhatsApp conectado ficam nesta tela.",
      },
      {
        alvo: "conversas-lista",
        titulo: "Lista de conversas",
        texto: "Cada conversa aparece ligada ao cliente pelo telefone do cadastro. Abra uma para ler e responder pelo Radar, em tempo real.",
      },
    ],
  },
  {
    id: "2026-11-27-01",
    data: "2026-11-27",
    area: "Score",
    tipo: "novidade",
    titulo: "Ajuste de pontos pela percepção do treinador",
    descricao:
      "Ao calcular o score, \"± Ajustar pontos\" soma ou desconta até 2 pontos, em passos de 0,5, com justificativa obrigatória. O ajuste fica registrado e pode ser retirado antes de confirmar.",
    perfis: EQUIPE,
  },
  {
    id: "2026-11-25-01",
    data: "2026-11-25",
    area: "Indicadores",
    tipo: "melhoria",
    titulo: "Gol no prazo conta no mês em que foi batido",
    descricao:
      "O Gol batido dentro dos 30 dias conta no mês em que aconteceu, sem esperar o fim do prazo. O painel de Indicadores de Treinamento atualiza a cada 3 minutos.",
  },
  {
    id: "2026-11-24-02",
    data: "2026-11-24",
    area: "Esteira",
    tipo: "melhoria",
    titulo: "Aplicação dos temas: um tema por linha e coluna D-0",
    descricao:
      "Cada tema tem a própria linha e marcação, e a coluna D-0 indica aplicação antes do treinamento. Tema sem aplicação marcada fica em vermelho e entra no gráfico. Dá para renomear, retirar e incluir temas na tabela do cliente.",
    perfis: EQUIPE,
  },
  {
    id: "2026-11-24-01",
    data: "2026-11-24",
    area: "Validação do conhecimento",
    tipo: "melhoria",
    titulo: "Validação parcial no resumo",
    descricao: "Os cards do resumo mostram também a pontuação e o aproveitamento da validação parcial, com a mesma conta do painel.",
    perfis: GESTORES,
  },
  {
    id: "2026-11-23-01",
    data: "2026-11-23",
    area: "Validação do conhecimento",
    tipo: "novidade",
    titulo: "Certificados de treinamento",
    descricao:
      "Com a validação aprovada (80% ou mais), o botão \"Gerar certificados\" cria um certificado por participante, com carga horária e período do treinamento. Baixe em JPG ou envie pelo WhatsApp aos contatos do cliente.",
    perfis: GESTORES,
  },
];
