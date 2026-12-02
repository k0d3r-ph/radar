/**
 * Emojis do seletor do chat: uma lista própria, curta e pensada para atendimento, com palavras
 * de busca em português. Cada linha é "emoji palavras-chave".
 */

export interface EmojiChat {
  emoji: string;
  /** Palavras de busca, sem acento e em minúsculas. */
  palavras: string;
}

export interface GrupoEmojis {
  id: string;
  nome: string;
  emojis: EmojiChat[];
}

/** Reações rápidas do menu da mensagem (as mesmas do WhatsApp). */
export const REACOES_RAPIDAS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

function grupo(id: string, nome: string, linhas: string): GrupoEmojis {
  const emojis = linhas
    .trim()
    .split("\n")
    .map((linha) => {
      const texto = linha.trim();
      const espaco = texto.indexOf(" ");
      return { emoji: texto.slice(0, espaco), palavras: texto.slice(espaco + 1) };
    });
  return { id, nome, emojis };
}

export const GRUPOS_EMOJIS: GrupoEmojis[] = [
  grupo("rostos", "Rostos", `
😀 sorriso feliz alegre
😃 sorriso feliz alegria
😄 sorriso olhos felizes
😁 sorriso dentes animado
😆 risada rindo
😅 suor nervoso alivio ufa
😂 chorando de rir risada kkk
🤣 rolando de rir gargalhada kkk
🙂 sorriso leve ok
🙃 de cabeca para baixo ironia
😉 piscadinha piscando
😊 sorriso timido corado feliz
😇 anjo inocente
🥰 apaixonado coracoes carinho
😍 olhos de coracao amei
🤩 estrelas deslumbrado incrivel
😘 beijo
😋 delicia gostoso
😛 lingua brincadeira
😜 piscando lingua brincadeira
🤪 maluco doido
🤗 abraco
🤭 mao na boca ops risadinha
🤫 silencio segredo
🤔 pensando duvida hmm
🤐 boca fechada segredo
🤨 desconfiado sobrancelha
😐 neutro sem expressao
😑 sem expressao
😶 sem palavras mudo
😏 sorriso de canto malicia
😒 entediado desaprovacao
🙄 revirando os olhos
😬 careta constrangido
😌 aliviado tranquilo
😔 pensativo triste
😪 sono cansado
🤤 babando
😴 dormindo sono zzz
😷 mascara doente
🤒 termometro doente febre
🤕 machucado curativo
🤢 enjoado nauseado
🥵 calor quente
🥶 frio congelando
🥴 tonto zonzo
😵 tonto confuso
🤯 cabeca explodindo chocado
🤠 cauboi chapeu
🥳 festa comemoracao aniversario
😎 oculos escuros legal top
🤓 nerd estudioso
🧐 monoculo analisando
😕 confuso
😟 preocupado
🙁 triste
😮 surpreso uau boca aberta
😯 espantado
😲 chocado surpreso
😳 envergonhado corado
🥺 pidao suplicando por favor
😦 assustado
😨 com medo
😰 ansioso suor
😥 decepcionado aliviado
😢 chorando lagrima triste
😭 chorando muito triste
😱 grito medo susto
😖 confuso frustrado
😣 perseverante
😞 desapontado
😓 suor frio
😩 exausto cansado
😫 cansado esgotado
🥱 bocejo sono
😤 bufando irritado triunfo
😡 bravo raiva
😠 zangado
🤬 xingando palavrao
😈 diabinho malicia
💀 caveira morri de rir
💩 coco
🤡 palhaco
👻 fantasma
👽 alienigena
🤖 robo
`),
  grupo("gestos", "Gestos e pessoas", `
👍 joinha positivo ok legal
👎 negativo nao
👌 ok perfeito
✌️ paz vitoria
🤞 dedos cruzados sorte
🤟 te amo
🤘 rock
🤙 me liga
👈 esquerda apontando
👉 direita apontando
👆 cima apontando
👇 baixo apontando
☝️ atencao um
✋ mao levantada pare
🤚 costas da mao
🖐️ mao aberta
🖖 vulcano
👋 tchau oi aceno ola
👏 palmas aplausos parabens
🙌 maos para cima comemoracao
👐 maos abertas
🤲 palmas juntas
🤝 aperto de mao acordo parceria fechado
🙏 por favor obrigado agradecimento oracao
✍️ escrevendo
💪 forca musculo
👀 olhos olhando de olho
👁️ olho
🧠 cerebro inteligente
🗣️ falando
👤 pessoa silhueta
👥 pessoas grupo equipe
🙋 mao levantada eu
🙆 ok gesto
🙅 nao gesto proibido
🤷 nao sei duvida
🤦 facepalm mao na testa
💁 informacao atendente
🙇 desculpas reverencia
🧑‍💻 tecnologo computador suporte
👨‍💼 executivo homem trabalho
👩‍💼 executiva mulher trabalho
🧑‍🏫 professor treinador treinamento
🏃 correndo pressa
🚶 andando
`),
  grupo("coracoes", "Corações e símbolos", `
❤️ coracao vermelho amor
🧡 coracao laranja
💛 coracao amarelo
💚 coracao verde
💙 coracao azul
💜 coracao roxo
🖤 coracao preto
🤍 coracao branco
🤎 coracao marrom
💔 coracao partido
❣️ exclamacao coracao
💕 dois coracoes
💞 coracoes girando
💓 coracao batendo
💗 coracao crescendo
💖 coracao brilhante
💘 coracao flecha
💝 coracao presente
✅ certo feito concluido check ok
☑️ marcado check
✔️ certo check
❌ errado x nao cancelado
❎ x quadrado
❗ exclamacao importante
❓ interrogacao pergunta duvida
‼️ dupla exclamacao
⁉️ exclamacao interrogacao
⚠️ alerta atencao aviso
🚫 proibido
⛔ entrada proibida
🔴 bola vermelha
🟠 bola laranja
🟡 bola amarela
🟢 bola verde
🔵 bola azul
🟣 bola roxa
⚫ bola preta
⚪ bola branca
⭐ estrela
🌟 estrela brilhante
✨ brilhos
💯 cem por cento perfeito
🔥 fogo top incrivel
💥 explosao
💫 tonto estrela
💬 balao fala mensagem
💭 pensamento balao
🆗 ok
🆕 novo
🆘 socorro sos ajuda
➕ mais adicionar
➖ menos
➡️ seta direita
⬅️ seta esquerda
⬆️ seta cima
⬇️ seta baixo
🔄 atualizar recarregar
🔁 repetir
`),
  grupo("trabalho", "Trabalho e objetos", `
📞 telefone ligar ligacao
📱 celular
💻 notebook computador
🖥️ computador desktop
⌨️ teclado
🖱️ mouse
🖨️ impressora
📧 email
✉️ envelope carta
📩 mensagem recebida
📨 envelope chegando
📎 clipe anexo
📌 alfinete fixar
📍 localizacao pino
📝 anotacao nota escrever
📄 documento pagina
📃 pagina enrolada
📑 marcadores
📊 grafico barras relatorio
📈 grafico subindo crescimento
📉 grafico caindo queda
📋 prancheta lista checklist
📅 calendario data
📆 calendario agenda
🗓️ calendario espiral
⏰ despertador alarme
⏱️ cronometro
⏳ ampulheta aguardando espera
⌛ ampulheta tempo esgotado
🕐 relogio hora
🔒 cadeado fechado seguro
🔓 cadeado aberto
🔑 chave senha
🔧 chave inglesa ferramenta ajuste
🔨 martelo
⚙️ engrenagem configuracao
🛠️ ferramentas manutencao
🔍 lupa buscar pesquisar
💡 ideia lampada
🔔 sino notificacao
🔕 sem notificacao silencio
📢 alto falante anuncio
📣 megafone
💰 dinheiro saco
💵 dinheiro nota
💳 cartao credito pagamento
🧾 recibo nota fiscal boleto
🏦 banco
🏢 empresa predio escritorio
🏠 casa
🚗 carro
🚚 caminhao entrega
📦 caixa pacote entrega
🎁 presente
🗂️ pastas arquivos
📁 pasta
📚 livros estudo
🎓 formatura capelo treinamento concluido
🏆 trofeu vencedor campeao
🥇 medalha ouro primeiro
🎯 alvo meta objetivo
🚀 foguete lancamento rapido
`),
  grupo("celebracao", "Celebração, natureza e comida", `
🎉 festa parabens comemoracao confete
🎊 confete celebracao
🎈 balao festa
🎂 bolo aniversario
🍰 bolo fatia
🥂 brinde
🍾 champanhe comemoracao
🍻 cerveja brinde
☕ cafe
🍕 pizza
🍔 hamburguer
🍫 chocolate
🍎 maca
🍓 morango
☀️ sol
🌤️ sol com nuvens
🌧️ chuva
⛈️ tempestade
❄️ neve frio
🌈 arco iris
🌙 lua noite
⚡ raio energia rapido
🌸 flor cerejeira
🌹 rosa flor
🌻 girassol
🌱 broto crescimento
🍀 trevo sorte
🌎 mundo terra
🐶 cachorro
🐱 gato
🦁 leao
🐝 abelha
🦋 borboleta
⚽ futebol bola
🏁 bandeira chegada fim
🇧🇷 brasil bandeira
`),
];

/** Busca sem acento por palavra ou pelo próprio emoji. */
export function buscarEmojis(termo: string): EmojiChat[] {
  const normalizado = termo.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
  if (!normalizado) return [];
  const partes = normalizado.split(/\s+/);
  return GRUPOS_EMOJIS.flatMap((g) => g.emojis).filter(
    (e) => e.emoji === termo.trim() || partes.every((p) => e.palavras.split(" ").some((palavra) => palavra.startsWith(p))),
  );
}

// ---------------------------------------------------------------- posição do seletor

export const LARGURA_SELETOR_EMOJI = 320;
export const ALTURA_SELETOR_EMOJI = 340;

export interface PosicaoSeletor {
  left: number;
  top: number;
}

/**
 * Posição do seletor junto ao elemento que o abriu: em cima quando há espaço (como no
 * WhatsApp), senão embaixo, sempre dentro da tela. Chamada no evento que abre o seletor.
 */
export function posicaoSeletorEmoji(ancora: Pick<DOMRect, "top" | "bottom" | "left" | "right">, alinharDireita = false): PosicaoSeletor {
  const margem = 8;
  const top = ancora.top - ALTURA_SELETOR_EMOJI - 6 >= margem
    ? ancora.top - ALTURA_SELETOR_EMOJI - 6
    : Math.min(ancora.bottom + 6, window.innerHeight - ALTURA_SELETOR_EMOJI - margem);
  const preferida = alinharDireita ? ancora.right - LARGURA_SELETOR_EMOJI : ancora.left;
  const left = Math.max(margem, Math.min(preferida, window.innerWidth - LARGURA_SELETOR_EMOJI - margem));
  return { left, top: Math.max(margem, top) };
}
