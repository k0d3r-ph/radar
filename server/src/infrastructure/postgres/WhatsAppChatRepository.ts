import type pg from 'pg';
import type {
  AtualizacaoMidiaChat,
  ConversaChatRegistro,
  CursorMensagemChat,
  MensagemChatRegistro,
  MidiaGuardadaChat,
  OpcoesRegistroMensagem,
  ReacaoMensagemChat,
  RegistroReacao,
  RepositorioChatWhatsApp,
  ResultadoRegistroMensagem,
} from '../../domain/interfaces/RepositorioChatWhatsApp.js';
import {
  AUTOR_REACAO_NUMERO,
  PREVIA_MENSAGEM_APAGADA,
  normalizarAck,
  previaMensagem,
  statusInicialMidia,
  type AckMensagemChat,
  type MensagemChatWhatsApp,
  type StatusMidiaChat,
  type TipoMensagemChat,
} from '../../domain/whatsappChat.js';

type LinhaConversa = {
  id: string;
  telefone: string | null;
  nome_contato: string | null;
  nome_personalizado: string | null;
  ultima_mensagem_em: Date | null;
  ultima_mensagem_previa: string | null;
  ultima_mensagem_de_mim: boolean | null;
  ultima_mensagem_ack: number | null;
  ultima_mensagem_por_nome: string | null;
  ultima_mensagem_tipo: string | null;
  ultima_mensagem_texto: string | null;
  ultima_mensagem_apagada_em: Date | null;
  nao_lidas: number;
};

type LinhaMensagem = {
  id: string;
  conversa_id: string;
  de_mim: boolean;
  tipo: string;
  texto: string;
  enviada_em: Date;
  enviado_por_uid: string | null;
  enviado_por_nome: string | null;
  midia_status: string | null;
  midia_arquivo: string | null;
  midia_mime: string | null;
  midia_nome: string | null;
  midia_tamanho: string | number | null;
  ack: number | null;
  citada_id: string | null;
  citada_tipo: string | null;
  citada_texto: string | null;
  citada_de_mim: boolean | null;
  encaminhada: boolean;
  editada_em: Date | null;
  apagada_em: Date | null;
  transcricao: string | null;
};

/** Conversa com o status e o autor da última mensagem (junção pela chave). */
const SELECIONAR_CONVERSA = `select c.id, c.telefone, c.nome_contato, c.nome_personalizado, c.ultima_mensagem_em, c.ultima_mensagem_previa,
    c.ultima_mensagem_de_mim, c.nao_lidas, m.ack as ultima_mensagem_ack, m.enviado_por_nome as ultima_mensagem_por_nome,
    m.tipo as ultima_mensagem_tipo, m.texto as ultima_mensagem_texto, m.apagada_em as ultima_mensagem_apagada_em
  from whatsapp_conversas c
  left join whatsapp_mensagens m on m.id = c.ultima_mensagem_id`;
const COLUNAS_MENSAGEM = `id, conversa_id, de_mim, tipo, texto, enviada_em, enviado_por_uid, enviado_por_nome, midia_status,
  midia_arquivo, midia_mime, midia_nome, midia_tamanho, ack, citada_id, citada_tipo, citada_texto, citada_de_mim, encaminhada,
  editada_em, apagada_em, transcricao`;
/** Texto guardado da mensagem citada (a tela mostra só o começo). */
const TAMANHO_TEXTO_CITADA = 500;

/**
 * Mesma regra de `proximoAck` (domain/whatsappChat.ts) em SQL: o status só avança, e a
 * falha (-1) só vale enquanto a mensagem não tinha saído do aparelho.
 */
const PROXIMO_ACK = (atual: string, novo: string) => `case
    when ${novo}::smallint is null then ${atual}
    when ${atual} is null then ${novo}::smallint
    when ${novo}::smallint = -1 then case when ${atual} <= 0 then -1 else ${atual} end
    else greatest(${atual}, ${novo}::smallint)
  end`;

/** Prévia da lista: a da mensagem atual (editada ou apagada) ou a gravada na conversa. */
function previaConversa(linha: LinhaConversa): string | null {
  if (linha.ultima_mensagem_apagada_em) return PREVIA_MENSAGEM_APAGADA;
  if (linha.ultima_mensagem_tipo !== null && linha.ultima_mensagem_texto !== null) {
    return previaMensagem(linha.ultima_mensagem_tipo as TipoMensagemChat, linha.ultima_mensagem_texto);
  }
  return linha.ultima_mensagem_previa;
}

function paraConversa(linha: LinhaConversa): ConversaChatRegistro {
  return {
    id: linha.id,
    telefone: linha.telefone,
    nomeContato: linha.nome_contato,
    nomePersonalizado: linha.nome_personalizado ?? null,
    ultimaMensagemEm: linha.ultima_mensagem_em ? linha.ultima_mensagem_em.getTime() : null,
    ultimaMensagemPrevia: previaConversa(linha),
    ultimaMensagemDeMim: linha.ultima_mensagem_de_mim,
    ultimaMensagemAck: normalizarAck(linha.ultima_mensagem_ack),
    ultimaMensagemPorNome: linha.ultima_mensagem_por_nome,
    naoLidas: Number(linha.nao_lidas) || 0,
  };
}

function paraMensagem(linha: LinhaMensagem): MensagemChatRegistro {
  return {
    id: linha.id,
    conversaId: linha.conversa_id,
    deMim: linha.de_mim,
    tipo: linha.tipo as TipoMensagemChat,
    texto: linha.texto,
    enviadaEm: linha.enviada_em.getTime(),
    enviadoPorUid: linha.enviado_por_uid,
    enviadoPorNome: linha.enviado_por_nome,
    midia: linha.midia_status
      ? {
        status: linha.midia_status as StatusMidiaChat,
        mime: linha.midia_mime,
        nome: linha.midia_nome,
        tamanho: linha.midia_tamanho === null ? null : Number(linha.midia_tamanho),
      }
      : null,
    ack: normalizarAck(linha.ack),
    citada: linha.citada_tipo
      ? {
        id: linha.citada_id,
        tipo: linha.citada_tipo as TipoMensagemChat,
        texto: linha.citada_texto ?? '',
        deMim: linha.citada_de_mim,
      }
      : null,
    encaminhada: !!linha.encaminhada,
    editadaEm: linha.editada_em ? linha.editada_em.getTime() : null,
    apagadaEm: linha.apagada_em ? linha.apagada_em.getTime() : null,
    transcricao: linha.transcricao ?? null,
  };
}

function paraMidiaGuardada(linha: LinhaMensagem): MidiaGuardadaChat {
  return {
    mensagemId: linha.id,
    conversaId: linha.conversa_id,
    status: linha.midia_status as StatusMidiaChat,
    arquivo: linha.midia_arquivo,
    mime: linha.midia_mime,
    nome: linha.midia_nome,
    tamanho: linha.midia_tamanho === null ? null : Number(linha.midia_tamanho),
  };
}

/** Conversas e mensagens do chat de WhatsApp no PostgreSQL (tabelas da migração 2). */
export class WhatsAppChatRepository implements RepositorioChatWhatsApp {
  constructor(private readonly pool: pg.Pool) {}

  async registrarMensagem(mensagem: MensagemChatWhatsApp, opcoes: OpcoesRegistroMensagem): Promise<ResultadoRegistroMensagem | null> {
    const cliente = await this.pool.connect();
    try {
      await cliente.query('begin');
      // Garante a conversa e a trava: mensagens simultâneas da mesma conversa são gravadas em fila.
      await cliente.query(
        `insert into whatsapp_conversas (id, telefone, nome_contato) values ($1, $2, $3)
         on conflict (id) do update set
           telefone = coalesce(whatsapp_conversas.telefone, excluded.telefone),
           nome_contato = coalesce(excluded.nome_contato, whatsapp_conversas.nome_contato)`,
        [mensagem.conversaId, mensagem.telefone, mensagem.nomeContato],
      );
      const trava = await cliente.query<{ excluida_em: Date | null }>(
        'select excluida_em from whatsapp_conversas where id = $1 for update',
        [mensagem.conversaId],
      );
      const excluidaEm = trava.rows[0]?.excluida_em ?? null;
      if (excluidaEm) {
        // Excluída do Radar: o que veio antes da exclusão (recuperação, reenvio) não volta;
        // uma mensagem nova faz a conversa reaparecer.
        if (mensagem.enviadaEm <= excluidaEm.getTime()) {
          await cliente.query('rollback');
          return null;
        }
        await cliente.query('update whatsapp_conversas set excluida_em = null where id = $1', [mensagem.conversaId]);
      }

      const ack = normalizarAck(mensagem.ack);
      // A citada é procurada entre as gravadas da conversa: pelo id completo ou pelo final dele.
      const citacao = mensagem.citacao ?? null;
      let citada: { id: string; de_mim: boolean } | undefined;
      if (citacao && (citacao.id || citacao.idCurto)) {
        const encontrada = await cliente.query<{ id: string; de_mim: boolean }>(
          `select id, de_mim from whatsapp_mensagens
           where conversa_id = $1
             and (id = $2::text or ($3::text is not null and right(id, length($3::text) + 1) = '_' || $3::text))
           limit 1`,
          [mensagem.conversaId, citacao.id, citacao.idCurto],
        );
        citada = encontrada.rows[0];
      }
      const inserida = await cliente.query<LinhaMensagem>(
        `insert into whatsapp_mensagens (id, conversa_id, de_mim, tipo, texto, enviada_em, enviado_por_uid, enviado_por_nome,
           midia_status, midia_mime, midia_nome, midia_tamanho, ack, citada_id, citada_tipo, citada_texto, citada_de_mim,
           encaminhada, editada_em)
         values ($1, $2, $3, $4, $5, to_timestamp($6::double precision / 1000), $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
           $17, $18, to_timestamp($19::double precision / 1000))
         on conflict (id) do nothing
         returning ${COLUNAS_MENSAGEM}`,
        [
          mensagem.id, mensagem.conversaId, mensagem.deMim, mensagem.tipo, mensagem.texto,
          mensagem.enviadaEm, opcoes.autor?.uid ?? null, opcoes.autor?.nome ?? null,
          statusInicialMidia(mensagem.midia), mensagem.midia?.mime ?? null, mensagem.midia?.nome ?? null,
          mensagem.midia?.tamanho ?? null, ack,
          citada?.id ?? null, citacao?.tipo ?? null, citacao ? citacao.texto.slice(0, TAMANHO_TEXTO_CITADA) : null,
          citada ? citada.de_mim : citacao?.deMim ?? null,
          !!mensagem.encaminhada, mensagem.editadaEm ?? null,
        ],
      );
      const nova = inserida.rowCount === 1;

      let linhaMensagem: LinhaMensagem;
      if (nova) {
        linhaMensagem = inserida.rows[0];
        // Só a mensagem mais recente atualiza a prévia (a recuperação pode trazer antigas depois).
        await cliente.query(
          `update whatsapp_conversas set
             ultima_mensagem_id = case when ultima_mensagem_em is null or $2 >= ultima_mensagem_em then $6 else ultima_mensagem_id end,
             ultima_mensagem_previa = case when ultima_mensagem_em is null or $2 >= ultima_mensagem_em then $3 else ultima_mensagem_previa end,
             ultima_mensagem_de_mim = case when ultima_mensagem_em is null or $2 >= ultima_mensagem_em then $4 else ultima_mensagem_de_mim end,
             ultima_mensagem_em = case when ultima_mensagem_em is null or $2 >= ultima_mensagem_em then $2 else ultima_mensagem_em end,
             nao_lidas = case when $5 then nao_lidas + 1 when $4 then 0 else nao_lidas end,
             atualizado_em = now()
           where id = $1`,
          [mensagem.conversaId, linhaMensagem.enviada_em, previaMensagem(mensagem.tipo, mensagem.texto), mensagem.deMim,
            opcoes.contarNaoLida && !mensagem.deMim, mensagem.id],
        );
      } else {
        // O evento do WhatsApp pode chegar antes da resposta do envio: completa o autor sem
        // sobrescrever. A recuperação traz o status de entrega atual, que só avança, e o
        // texto de uma edição feita enquanto o processo estava fora.
        const existente = await cliente.query<LinhaMensagem>(
          `update whatsapp_mensagens set
             enviado_por_uid = coalesce(enviado_por_uid, $2),
             enviado_por_nome = coalesce(enviado_por_nome, $3),
             ack = ${PROXIMO_ACK('ack', '$4')},
             texto = case when $5::double precision is not null
               and (editada_em is null or to_timestamp($5::double precision / 1000) > editada_em) then $6 else texto end,
             editada_em = case when $5::double precision is not null
               and (editada_em is null or to_timestamp($5::double precision / 1000) > editada_em)
               then to_timestamp($5::double precision / 1000) else editada_em end
           where id = $1
           returning ${COLUNAS_MENSAGEM}`,
          [mensagem.id, opcoes.autor?.uid ?? null, opcoes.autor?.nome ?? null, ack, mensagem.editadaEm ?? null, mensagem.texto],
        );
        linhaMensagem = existente.rows[0];
      }

      const conversa = await cliente.query<LinhaConversa>(`${SELECIONAR_CONVERSA} where c.id = $1`, [mensagem.conversaId]);
      await cliente.query('commit');
      return { nova, conversa: paraConversa(conversa.rows[0]), mensagem: paraMensagem(linhaMensagem) };
    } catch (erro) {
      await cliente.query('rollback').catch(() => undefined);
      throw erro;
    } finally {
      cliente.release();
    }
  }

  async listarConversas(limite: number): Promise<ConversaChatRegistro[]> {
    const { rows } = await this.pool.query<LinhaConversa>(
      `${SELECIONAR_CONVERSA}
       where c.excluida_em is null
       order by c.ultima_mensagem_em desc nulls last, c.id limit $1`,
      [limite],
    );
    return rows.map(paraConversa);
  }

  async obterConversa(id: string): Promise<ConversaChatRegistro | null> {
    const { rows } = await this.pool.query<LinhaConversa>(
      `${SELECIONAR_CONVERSA} where c.id = $1 and c.excluida_em is null`,
      [id],
    );
    return rows[0] ? paraConversa(rows[0]) : null;
  }

  async listarPlantonistas(): Promise<string[]> {
    const { rows } = await this.pool.query<{ uid: string }>('select uid from whatsapp_plantonistas order by definido_em, uid');
    return rows.map((r) => r.uid);
  }

  async definirPlantonista(uid: string, ativo: boolean, porNome: string | null): Promise<void> {
    if (ativo) {
      await this.pool.query(
        'insert into whatsapp_plantonistas (uid, definido_por_nome) values ($1, $2) on conflict (uid) do nothing',
        [uid, porNome],
      );
    } else {
      await this.pool.query('delete from whatsapp_plantonistas where uid = $1', [uid]);
    }
  }

  async excluirConversa(id: string): Promise<{ arquivos: string[] } | null> {
    const cliente = await this.pool.connect();
    try {
      await cliente.query('begin');
      // Mesma trava do registro de mensagens: nada é gravado na conversa durante a exclusão.
      const trava = await cliente.query(
        'select 1 from whatsapp_conversas where id = $1 and excluida_em is null for update',
        [id],
      );
      if (trava.rowCount === 0) {
        await cliente.query('rollback');
        return null;
      }
      const arquivos = await cliente.query<{ midia_arquivo: string }>(
        'select midia_arquivo from whatsapp_mensagens where conversa_id = $1 and midia_arquivo is not null',
        [id],
      );
      // As reações saem junto (on delete cascade).
      await cliente.query('delete from whatsapp_mensagens where conversa_id = $1', [id]);
      await cliente.query(
        `update whatsapp_conversas set excluida_em = now(), ultima_mensagem_id = null, ultima_mensagem_em = null,
           ultima_mensagem_previa = null, ultima_mensagem_de_mim = null, nao_lidas = 0, atualizado_em = now()
         where id = $1`,
        [id],
      );
      await cliente.query('commit');
      return { arquivos: arquivos.rows.map((r) => r.midia_arquivo) };
    } catch (erro) {
      await cliente.query('rollback').catch(() => undefined);
      throw erro;
    } finally {
      cliente.release();
    }
  }

  async listarMensagens(conversaId: string, limite: number, antes?: CursorMensagemChat): Promise<MensagemChatRegistro[]> {
    const { rows } = await this.pool.query<LinhaMensagem>(
      `select ${COLUNAS_MENSAGEM} from whatsapp_mensagens
       where conversa_id = $1
         and ($3::double precision is null or (enviada_em, id) < (to_timestamp($3::double precision / 1000), $4::text))
       order by enviada_em desc, id desc limit $2`,
      [conversaId, limite, antes?.enviadaEm ?? null, antes?.id ?? ''],
    );
    return this.comReacoes(rows.map(paraMensagem).reverse());
  }

  /** Junta as reações atuais (sem as tiradas) às mensagens, numa consulta só. */
  private async comReacoes(mensagens: MensagemChatRegistro[]): Promise<MensagemChatRegistro[]> {
    if (mensagens.length === 0) return mensagens;
    const { rows } = await this.pool.query<{
      mensagem_id: string; autor: string; emoji: string; reagida_em: Date; por_nome: string | null;
    }>(
      `select mensagem_id, autor, emoji, reagida_em, por_nome from whatsapp_reacoes
       where mensagem_id = any($1::text[]) and emoji <> ''
       order by reagida_em, autor`,
      [mensagens.map((m) => m.id)],
    );
    const porMensagem = new Map<string, ReacaoMensagemChat[]>();
    for (const linha of rows) {
      const lista = porMensagem.get(linha.mensagem_id) ?? [];
      lista.push({
        emoji: linha.emoji,
        deMim: linha.autor === AUTOR_REACAO_NUMERO,
        porNome: linha.por_nome,
        reagidaEm: linha.reagida_em.getTime(),
      });
      porMensagem.set(linha.mensagem_id, lista);
    }
    return mensagens.map((m) => ({ ...m, reacoes: porMensagem.get(m.id) ?? [] }));
  }

  async registrarReacao(reacao: RegistroReacao): Promise<MensagemChatRegistro | null> {
    // Evento atrasado (mais antigo que o gravado) não volta a reação. O mesmo emoji vindo
    // do WhatsApp sem autor mantém quem reagiu pelo Radar; emoji trocado no celular perde.
    const { rowCount } = await this.pool.query(
      `insert into whatsapp_reacoes (mensagem_id, autor, emoji, reagida_em, por_uid, por_nome)
       select $1, $2, $3, to_timestamp($4::double precision / 1000), $5, $6
       where exists (select 1 from whatsapp_mensagens where id = $1)
       on conflict (mensagem_id, autor) do update set
         emoji = excluded.emoji,
         reagida_em = excluded.reagida_em,
         por_uid = case when excluded.por_uid is not null then excluded.por_uid
           when excluded.emoji = whatsapp_reacoes.emoji then whatsapp_reacoes.por_uid end,
         por_nome = case when excluded.por_uid is not null then excluded.por_nome
           when excluded.emoji = whatsapp_reacoes.emoji then whatsapp_reacoes.por_nome end
       where excluded.reagida_em >= whatsapp_reacoes.reagida_em
         and (excluded.emoji is distinct from whatsapp_reacoes.emoji
           or (excluded.por_uid is not null and excluded.por_uid is distinct from whatsapp_reacoes.por_uid))`,
      [reacao.mensagemId, reacao.autor, reacao.emoji, reacao.reagidaEm, reacao.por?.uid ?? null, reacao.por?.nome ?? null],
    );
    if (!rowCount) return null;
    const mensagem = await this.obterMensagem(reacao.mensagemId);
    return mensagem ? (await this.comReacoes([mensagem]))[0] : null;
  }

  async criarConversa(id: string, telefone: string | null, nomeContato: string | null): Promise<ConversaChatRegistro> {
    await this.pool.query(
      `insert into whatsapp_conversas (id, telefone, nome_contato) values ($1, $2, $3)
       on conflict (id) do update set
         telefone = coalesce(whatsapp_conversas.telefone, excluded.telefone),
         nome_contato = case when whatsapp_conversas.excluida_em is not null
           then coalesce(excluded.nome_contato, whatsapp_conversas.nome_contato) else whatsapp_conversas.nome_contato end,
         excluida_em = null`,
      [id, telefone, nomeContato],
    );
    const conversa = await this.obterConversa(id);
    if (!conversa) throw new Error('A conversa não foi criada.');
    return conversa;
  }

  async marcarComoLida(conversaId: string): Promise<ConversaChatRegistro | null> {
    const { rowCount } = await this.pool.query(
      'update whatsapp_conversas set nao_lidas = 0, atualizado_em = now() where id = $1',
      [conversaId],
    );
    return rowCount ? this.obterConversa(conversaId) : null;
  }

  async renomearConversa(conversaId: string, nome: string | null): Promise<ConversaChatRegistro | null> {
    const { rowCount } = await this.pool.query(
      'update whatsapp_conversas set nome_personalizado = $2, atualizado_em = now() where id = $1 and excluida_em is null',
      [conversaId, nome],
    );
    return rowCount ? this.obterConversa(conversaId) : null;
  }

  async atualizarAck(mensagemId: string, ack: AckMensagemChat): Promise<MensagemChatRegistro | null> {
    const { rows } = await this.pool.query<LinhaMensagem>(
      `update whatsapp_mensagens set ack = ${PROXIMO_ACK('ack', '$2')}
       where id = $1 and ack is distinct from ${PROXIMO_ACK('ack', '$2')}
       returning ${COLUNAS_MENSAGEM}`,
      [mensagemId, ack],
    );
    return rows[0] ? paraMensagem(rows[0]) : null;
  }

  async registrarEdicao(mensagemId: string, texto: string, editadaEm: number): Promise<MensagemChatRegistro | null> {
    const { rows } = await this.pool.query<LinhaMensagem>(
      `update whatsapp_mensagens set texto = $2, editada_em = to_timestamp($3::double precision / 1000)
       where id = $1 and texto is distinct from $2
       returning ${COLUNAS_MENSAGEM}`,
      [mensagemId, texto, editadaEm],
    );
    return rows[0] ? paraMensagem(rows[0]) : null;
  }

  async marcarApagada(mensagemId: string, apagadaEm: number): Promise<MensagemChatRegistro | null> {
    const { rows } = await this.pool.query<LinhaMensagem>(
      `update whatsapp_mensagens set apagada_em = to_timestamp($2::double precision / 1000)
       where id = $1 and apagada_em is null
       returning ${COLUNAS_MENSAGEM}`,
      [mensagemId, apagadaEm],
    );
    return rows[0] ? paraMensagem(rows[0]) : null;
  }

  async obterMidia(mensagemId: string): Promise<MidiaGuardadaChat | null> {
    const { rows } = await this.pool.query<LinhaMensagem>(
      `select ${COLUNAS_MENSAGEM} from whatsapp_mensagens where id = $1 and midia_status is not null`, [mensagemId],
    );
    return rows[0] ? paraMidiaGuardada(rows[0]) : null;
  }

  async atualizarMidia(mensagemId: string, dados: AtualizacaoMidiaChat): Promise<MensagemChatRegistro | null> {
    // Campos omitidos ficam como estão; `arquivo: null` apaga a referência ao arquivo.
    const { rows } = await this.pool.query<LinhaMensagem>(
      `update whatsapp_mensagens set
         midia_status = $2,
         midia_arquivo = case when $3 then $4 else midia_arquivo end,
         midia_mime = coalesce($5, midia_mime),
         midia_nome = coalesce($6, midia_nome),
         midia_tamanho = coalesce($7, midia_tamanho)
       where id = $1
       returning ${COLUNAS_MENSAGEM}`,
      [
        mensagemId, dados.status, dados.arquivo !== undefined, dados.arquivo ?? null,
        dados.mime ?? null, dados.nome ?? null, dados.tamanho ?? null,
      ],
    );
    return rows[0] ? paraMensagem(rows[0]) : null;
  }

  async obterMensagem(mensagemId: string): Promise<MensagemChatRegistro | null> {
    const { rows } = await this.pool.query<LinhaMensagem>(
      `select ${COLUNAS_MENSAGEM} from whatsapp_mensagens where id = $1`, [mensagemId],
    );
    return rows[0] ? paraMensagem(rows[0]) : null;
  }

  async listarMensagensPorIds(conversaId: string, ids: string[]): Promise<MensagemChatRegistro[]> {
    if (ids.length === 0) return [];
    const { rows } = await this.pool.query<LinhaMensagem>(
      `select ${COLUNAS_MENSAGEM} from whatsapp_mensagens
       where conversa_id = $1 and id = any($2::text[])
       order by enviada_em, id`,
      [conversaId, ids],
    );
    return rows.map(paraMensagem);
  }

  async salvarTranscricao(mensagemId: string, texto: string): Promise<MensagemChatRegistro | null> {
    const { rows } = await this.pool.query<LinhaMensagem>(
      `update whatsapp_mensagens set transcricao = $2, transcrita_em = now() where id = $1
       returning ${COLUNAS_MENSAGEM}`,
      [mensagemId, texto],
    );
    return rows[0] ? paraMensagem(rows[0]) : null;
  }

  async listarMidiasVencidas(antesDe: number, limite: number): Promise<MidiaGuardadaChat[]> {
    const { rows } = await this.pool.query<LinhaMensagem>(
      `select ${COLUNAS_MENSAGEM} from whatsapp_mensagens
       where midia_status = 'disponivel' and enviada_em < to_timestamp($1::double precision / 1000)
       order by enviada_em limit $2`,
      [antesDe, limite],
    );
    return rows.map(paraMidiaGuardada);
  }

  async definirNaoLidas(conversaId: string, quantidade: number): Promise<void> {
    await this.pool.query(
      'update whatsapp_conversas set nao_lidas = $2, atualizado_em = now() where id = $1 and excluida_em is null',
      [conversaId, Math.max(0, Math.floor(quantidade) || 0)],
    );
  }
}
