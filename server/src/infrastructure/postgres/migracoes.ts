/**
 * Migrações do esquema PostgreSQL do Radar, aplicadas em ordem na inicialização dos processos
 * (ver migrador.ts). Uma migração publicada nunca é editada: mudanças entram como nova versão.
 */
export interface Migracao {
  versao: number;
  nome: string;
  sql: string;
}

// Lista congelada da versão 1; coleções novas entram em migrações futuras.
const TABELAS_V1 = [
  'usuarios', 'empresas', 'ocorrencias', 'gamificacao_pontos', 'checklist_tarefas', 'configuracoes',
  'temas_ocorrencia', 'integracoes', 'favoritos_ocorrencias', 'csat_reservas', 'csat_links', 'csat_controle',
  'validacao_perguntas', 'validacao_tentativas', 'validacao_clientes', 'validacao_controle',
  'ssx_desk_importacoes', 'ssx_desk_sessoes',
];

const colunasComuns = `
  dados jsonb not null check (jsonb_typeof(dados) = 'object'),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  versao bigint not null default 0,
  transacao xid8 not null default pg_current_xact_id()`;

const tabelaRaiz = (t: string) => `
create table ${t} (
  id text primary key check (id <> '' and strpos(id, '/') = 0),${colunasComuns}
);
create trigger ${t}_versionar before insert or update on ${t} for each row execute function radar_versionar();
create trigger ${t}_exclusao after delete on ${t} for each row execute function radar_registrar_exclusao();
create index ${t}_dados on ${t} using gin (dados jsonb_path_ops);
create index ${t}_transacao on ${t} (transacao);`;

const tabelaSubcolecao = (t: string) => `
create table ${t} (
  pai_id text not null check (pai_id <> '' and strpos(pai_id, '/') = 0),
  id text not null check (id <> '' and strpos(id, '/') = 0),${colunasComuns},
  primary key (pai_id, id)
);
create trigger ${t}_versionar before insert or update on ${t} for each row execute function radar_versionar();
create trigger ${t}_exclusao after delete on ${t} for each row execute function radar_registrar_exclusao_subcolecao();
create index ${t}_transacao on ${t} (transacao);`;

export const MIGRACOES: Migracao[] = [
  {
    versao: 1,
    nome: 'documentos iniciais (coleções vindas do Firestore)',
    sql: `
-- Versão de cada gravação: muda a cada insert/update e substitui o updateTime do Firestore.
create sequence radar_versao as bigint;

-- Leitura tipada de campos JSON, usada em filtros de intervalo (>, >=, <, <=) e índices.
create function radar_numero(v jsonb) returns numeric language sql immutable parallel safe
  as $$ select case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric end $$;
create function radar_texto(v jsonb) returns text language sql immutable parallel safe
  as $$ select case when jsonb_typeof(v) = 'string' then v #>> '{}' end $$;

-- A importação do Firestore (radar.importacao = 'on' na transação) preserva as datas originais.
create function radar_versionar() returns trigger language plpgsql as $$
begin
  new.versao := nextval('radar_versao');
  new.transacao := pg_current_xact_id();
  if coalesce(current_setting('radar.importacao', true), '') <> 'on' then
    new.atualizado_em := now();
    if tg_op = 'UPDATE' then new.criado_em := old.criado_em; end if;
  end if;
  return new;
end $$;

-- Exclusões ficam registradas para que índices em memória e navegadores descartem o documento.
create table radar_exclusoes (
  tabela text not null,
  chave text not null,
  versao bigint not null default nextval('radar_versao'),
  transacao xid8 not null default pg_current_xact_id(),
  excluido_em timestamptz not null default now()
);
create index radar_exclusoes_tabela_transacao on radar_exclusoes (tabela, transacao);
create index radar_exclusoes_excluido_em on radar_exclusoes (excluido_em);

create function radar_registrar_exclusao() returns trigger language plpgsql as $$
begin
  insert into radar_exclusoes (tabela, chave) values (tg_table_name, old.id);
  return old;
end $$;
create function radar_registrar_exclusao_subcolecao() returns trigger language plpgsql as $$
begin
  insert into radar_exclusoes (tabela, chave) values (tg_table_name, old.pai_id || '/' || old.id);
  return old;
end $$;
${TABELAS_V1.map(tabelaRaiz).join('\n')}
${tabelaSubcolecao('csat_reservas_respostas')}

-- Filtros de intervalo usados pelo backend.
create index empresas_updated_at on empresas (radar_numero(dados -> 'updatedAt'));
create index validacao_tentativas_concluida_em on validacao_tentativas (radar_numero(dados -> 'concluidaEm'));
`,
  },
  {
    versao: 2,
    nome: 'chat do WhatsApp (conversas e mensagens)',
    // Tabelas relacionais, fora de /api/dados: só o processo do bot as lê e grava (ver server/WHATSAPP_CHAT.md).
    sql: `
create table whatsapp_conversas (
  id text primary key check (id <> ''),
  telefone text,
  nome_contato text,
  ultima_mensagem_em timestamptz,
  ultima_mensagem_previa text,
  ultima_mensagem_de_mim boolean,
  nao_lidas integer not null default 0 check (nao_lidas >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index whatsapp_conversas_ultima on whatsapp_conversas (ultima_mensagem_em desc nulls last);

create table whatsapp_mensagens (
  id text primary key check (id <> ''),
  conversa_id text not null references whatsapp_conversas (id) on delete cascade,
  de_mim boolean not null,
  tipo text not null,
  texto text not null default '',
  enviada_em timestamptz not null,
  enviado_por_uid text,
  enviado_por_nome text,
  criado_em timestamptz not null default now()
);
create index whatsapp_mensagens_conversa on whatsapp_mensagens (conversa_id, enviada_em desc, id desc);
`,
  },
  {
    versao: 3,
    nome: 'arquivos do chat do WhatsApp (imagem, áudio, vídeo, documento)',
    // O arquivo fica no disco do bot (WHATSAPP_MIDIA_DIR); aqui só os dados e a situação.
    sql: `
alter table whatsapp_mensagens
  add column midia_status text check (midia_status in ('pendente', 'disponivel', 'indisponivel', 'grande', 'expirada')),
  add column midia_arquivo text,
  add column midia_mime text,
  add column midia_nome text,
  add column midia_tamanho bigint check (midia_tamanho is null or midia_tamanho >= 0);
create index whatsapp_mensagens_midia_guardada on whatsapp_mensagens (enviada_em) where midia_status = 'disponivel';
`,
  },
  {
    versao: 4,
    nome: 'entrega e leitura das mensagens do chat do WhatsApp',
    // ack do WhatsApp: -1 falhou, 0 enviando, 1 enviada, 2 entregue, 3 lida, 4 reproduzida.
    // ultima_mensagem_id liga a conversa à mensagem da prévia (autor e status na lista).
    sql: `
alter table whatsapp_mensagens
  add column ack smallint check (ack is null or ack between -1 and 4);
alter table whatsapp_conversas
  add column ultima_mensagem_id text;
update whatsapp_conversas c set ultima_mensagem_id = (
  select m.id from whatsapp_mensagens m
  where m.conversa_id = c.id
  order by m.enviada_em desc, m.id desc
  limit 1
);
`,
  },
  {
    versao: 5,
    nome: 'responder citando, encaminhar, editar e apagar mensagens do chat do WhatsApp',
    // citada_*: a mensagem respondida. O id fica nulo quando ela não está gravada no Radar;
    // tipo, texto e autor vêm do próprio WhatsApp para mostrar a citação mesmo assim.
    // apagada_em: apagada para todos. O texto original continua guardado para a equipe.
    sql: `
alter table whatsapp_mensagens
  add column citada_id text,
  add column citada_tipo text,
  add column citada_texto text,
  add column citada_de_mim boolean,
  add column encaminhada boolean not null default false,
  add column editada_em timestamptz,
  add column apagada_em timestamptz;
`,
  },
  {
    versao: 6,
    nome: 'reações nas mensagens do chat do WhatsApp',
    // Uma reação por pessoa e mensagem (regra do WhatsApp). autor: 'eu' para o número do
    // Radar ou o id do contato. emoji vazio = reação tirada (fica para descartar eventos
    // atrasados). por_*: quem reagiu pelo Radar.
    sql: `
create table whatsapp_reacoes (
  mensagem_id text not null references whatsapp_mensagens (id) on delete cascade,
  autor text not null,
  emoji text not null,
  reagida_em timestamptz not null,
  por_uid text,
  por_nome text,
  primary key (mensagem_id, autor)
);
`,
  },
  {
    versao: 7,
    nome: 'conversas do chat do WhatsApp excluídas do Radar',
    // excluida_em: a conversa some da lista e as mensagens são apagadas, mas a linha fica
    // para a recuperação após queda não trazer de volta o que veio antes da exclusão. Uma
    // mensagem posterior faz a conversa reaparecer, só com o que chegar depois.
    sql: `
alter table whatsapp_conversas
  add column excluida_em timestamptz;
`,
  },
  {
    versao: 8,
    nome: 'plantão do chat do WhatsApp (quem recebe o aviso de mensagem nova)',
    sql: `
create table whatsapp_plantonistas (
  uid text primary key check (uid <> ''),
  definido_em timestamptz not null default now(),
  definido_por_nome text
);
`,
  },
  {
    versao: 9,
    nome: 'nome dado pela equipe a contatos do chat do WhatsApp',
    // Separado de nome_contato (que vem do WhatsApp e é atualizado a cada mensagem), para o
    // nome escolhido no Radar não ser sobrescrito.
    sql: `
alter table whatsapp_conversas
  add column nome_personalizado text;
`,
  },
  {
    versao: 10,
    nome: 'transcrição de áudios do chat do WhatsApp',
    // Feita sob demanda pela IA (botão "Transcrever" ou ao resumir um atendimento) e
    // guardada para não transcrever o mesmo áudio duas vezes.
    sql: `
alter table whatsapp_mensagens
  add column transcricao text,
  add column transcrita_em timestamptz;
`,
  },
  {
    versao: 11,
    nome: 'materiais do chat do WhatsApp (imagens de apoio em seções)',
    // As imagens ficam no banco (poucas e pequenas): entram no backup e mudam junto com
    // título e seção numa transação. A listagem nunca lê a coluna `dados`.
    sql: `
create table materiais_secoes (
  id text primary key,
  nome text not null check (nome <> ''),
  ordem integer not null default 0,
  criada_em timestamptz not null default now()
);

create table materiais_itens (
  id text primary key,
  secao_id text not null references materiais_secoes(id) on delete cascade,
  titulo text not null check (titulo <> ''),
  mime text not null,
  tamanho integer not null,
  dados bytea not null,
  ordem integer not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  atualizado_por_nome text
);

create index materiais_itens_secao on materiais_itens (secao_id, ordem);
`,
  },
  {
    versao: 12,
    nome: 'mensagens automáticas do chat do WhatsApp (fora do expediente, feriados...)',
    // `regra` guarda nome, texto, situação e quando enviar (domain/mensagensAutomaticas.ts).
    // `whatsapp_envios_automaticos` limita cada mensagem a uma vez por intervalo e por contato:
    // a reserva é um upsert condicional, então dois processos não enviam em dobro.
    sql: `
create table whatsapp_mensagens_automaticas (
  id text primary key check (id <> ''),
  regra jsonb not null check (jsonb_typeof(regra) = 'object'),
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now(),
  atualizada_por_nome text
);

create table whatsapp_envios_automaticos (
  conversa_id text not null references whatsapp_conversas (id) on delete cascade,
  mensagem_automatica_id text not null references whatsapp_mensagens_automaticas (id) on delete cascade,
  enviado_em timestamptz not null,
  primary key (conversa_id, mensagem_automatica_id)
);
`,
  },
  {
    versao: 13,
    nome: 'calendário de feriados das mensagens automáticas do chat do WhatsApp',
    // Os nacionais são calculados (domain/feriados.ts); aqui ficam só os feriados próprios da
    // equipe (id `proprio:<uuid>`) e os ajustes nos nacionais (id `ajuste:<codigo>:<ano|todos>`).
    sql: `
create table whatsapp_feriados (
  id text primary key check (id <> ''),
  dados jsonb not null check (jsonb_typeof(dados) = 'object'),
  atualizado_em timestamptz not null default now(),
  atualizado_por_nome text
);
`,
  },
  {
    versao: 14,
    nome: 'link opcional nos materiais do chat (a imagem vira capa e o link vai para o campo de mensagem)',
    sql: `
alter table materiais_itens add column link text check (link is null or link <> '');
`,
  },
  {
    versao: 15,
    nome: 'integrações externas (chaves de API, eventos de webhook e atualizações recebidas)',
    // Tabelas relacionais, fora de /api/dados: só a API de integrações as lê e grava (ver
    // server/INTEGRACOES.md). A chave fica só como hash SHA-256; o segredo do webhook precisa
    // ficar legível para assinar as entregas. integracao_estado_clientes guarda a última
    // situação vista de cada cliente para detectar mudanças (suspensão, churn...).
    sql: `
create table integracao_chaves (
  id text primary key check (id <> ''),
  nome text not null check (nome <> ''),
  prefixo text not null,
  hash text not null unique,
  escopos text[] not null default '{}',
  webhook_url text check (webhook_url is null or webhook_url <> ''),
  webhook_segredo text,
  webhook_eventos text[] not null default '{}',
  criada_em timestamptz not null default now(),
  criada_por_uid text,
  criada_por_nome text,
  revogada_em timestamptz,
  revogada_por_nome text,
  ultimo_uso_em timestamptz
);

create table integracao_eventos (
  id bigserial primary key,
  tipo text not null,
  empresa_id text,
  id_central text,
  dados jsonb not null check (jsonb_typeof(dados) = 'object'),
  criado_em timestamptz not null default now()
);
create index integracao_eventos_criado_em on integracao_eventos (criado_em);

create table integracao_entregas (
  evento_id bigint not null references integracao_eventos (id) on delete cascade,
  chave_id text not null references integracao_chaves (id) on delete cascade,
  status text not null default 'pendente' check (status in ('pendente', 'entregue', 'falhou')),
  tentativas integer not null default 0,
  proxima_tentativa_em timestamptz not null default now(),
  ultimo_status_http integer,
  ultimo_erro text,
  entregue_em timestamptz,
  atualizado_em timestamptz not null default now(),
  primary key (evento_id, chave_id)
);
create index integracao_entregas_pendentes on integracao_entregas (proxima_tentativa_em) where status = 'pendente';
create index integracao_entregas_chave on integracao_entregas (chave_id, evento_id desc);

create table integracao_estado_clientes (
  empresa_id text primary key check (empresa_id <> ''),
  estado jsonb not null check (jsonb_typeof(estado) = 'object'),
  atualizado_em timestamptz not null default now()
);

create table integracao_atualizacoes_recebidas (
  id bigserial primary key,
  ocorrencia_id text not null,
  numero text,
  empresa text,
  id_central text,
  descricao text not null,
  autor text,
  chave_id text,
  sistema text,
  recebida_em timestamptz not null default now()
);
`,
  },
  {
    versao: 16,
    nome: 'responsável da ocorrência nos avisos de integração (cada um vê só os seus; o Master vê todos)',
    // responsavel_chave segue chaveResponsavel() de server/src/domain/integracoes.ts. As linhas
    // já gravadas recebem o responsável atual da ocorrência.
    sql: `
alter table integracao_atualizacoes_recebidas add column responsavel text, add column responsavel_chave text;
update integracao_atualizacoes_recebidas r
   set responsavel = nullif(btrim(radar_texto(o.dados->'responsavel')), ''),
       responsavel_chave = nullif(lower(btrim(regexp_replace(radar_texto(o.dados->'responsavel'), '\\s+', ' ', 'g'))), '')
  from ocorrencias o
 where o.id = r.ocorrencia_id;
create index integracao_atualizacoes_recebidas_responsavel on integracao_atualizacoes_recebidas (responsavel_chave, id);
`,
  },
];
