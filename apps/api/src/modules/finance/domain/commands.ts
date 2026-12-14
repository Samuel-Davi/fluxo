/**
 * Regras que leem um pedido de gasto. Cada parte reconhecida (data, responsável, cartão, parcelas,
 * valor) marca as palavras que usou; o que sobra é a descrição. Na dúvida, não entende: deixar o
 * usuário repetir é melhor que propor um gasto errado.
 */
import type { Context, Fields, Interpretation } from '../../../core/agent/interpreter.js'
import type { Named } from '../../../core/agent/registry.js'
import { isNumberWord, parseCents, parseDate } from './spoken.js'

type Token = { raw: string; word: string; used: boolean }

const set = (words: string) => new Set(words.split(' '))

const NEGATION = set('nao nem nunca cancela cancele')
// Pedidos que estas regras não sabem atender e não podem virar um gasto por engano.
const UNSUPPORTED = set(
  'amanha fatura quitar quitei cada passada passado janeiro fevereiro marco abril maio junho ' +
    'julho agosto setembro outubro novembro dezembro ' +
    // Não é cartão, ou pede divisão: estas regras ainda não fazem.
    'debito pix boleto dinheiro metade dividir dividido dividida rachei rachado',
)
const FILLERS = set('jarvis ei ok por favor eu quero queria pode um uma o a novo nova')
const VERBS = set(
  'cadastre cadastra cadastrar lance lanca lancar registre registra registrar adicione adiciona ' +
    'adicionar anote anota anotar coloque coloca bota gastei comprei',
)
const NOUNS = set('gasto compra despesa')
const ARTICLES = set('um uma o a novo nova')
const OTHER_OBJECTS = set('entrada receita cartao pessoa tarefa categoria projeto lembrete')
const EDGES = set(
  'de do da no na em com por para pra pro o a os as um uma e reais valor total favor',
)
const MONEY = set('r$ reais real centavo centavos')
const INSTALLMENT = set('vezes vez x parcelas parcela')
const PREPOSITIONS = set('no na pelo pela')
const SLANG = set('conto contos pila pilas') // o mesmo que "reais"

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

const tokenize = (text: string): Token[] =>
  [...text.matchAll(/r\$|\d+(?:[.,]\d+)*|\p{L}+(?:[-']\p{L}+)*|[,.;:!?]/giu)].map(([raw]) => ({
    raw,
    word: SLANG.has(plain(raw)) ? 'reais' : plain(raw),
    used: false,
  }))

const wordAt = (tokens: Token[], i: number) => tokens[i]?.word ?? ''
const isNumber = (word: string) => /^\d/.test(word) || isNumberWord(word)
const isWord = (word: string) => /^\p{L}/u.test(word) && word !== 'r$'
const textOf = (tokens: Token[]) => tokens.map((t) => t.word).join(' ')
const spoken = (tokens: Token[]) => tokens.map((t) => t.raw.toLowerCase()).join(' ')

function use(tokens: Token[], from: number, to: number) {
  for (const token of tokens.slice(from, to)) token.used = true
}

/** Onde começa o pedido; null quando a frase não pede para lançar um gasto. */
function readHead(tokens: Token[]): boolean {
  let i = 0
  while (FILLERS.has(wordAt(tokens, i)) || wordAt(tokens, i) === ',') i++

  if (VERBS.has(wordAt(tokens, i))) {
    i++
    while (ARTICLES.has(wordAt(tokens, i))) i++
    if (OTHER_OBJECTS.has(wordAt(tokens, i))) return false
    if (NOUNS.has(wordAt(tokens, i))) i++
  } else if (NOUNS.has(wordAt(tokens, i))) {
    i++
  } else {
    return false
  }
  use(tokens, 0, i)
  return true
}

/** A data dita, se houver; null quando há um "dia" que não dá para ler. */
function readDate(tokens: Token[], today: string): { date?: string } | null {
  for (const [i, { word, used }] of tokens.entries()) {
    if (used) continue
    if (word === 'dia' && isNumber(wordAt(tokens, i + 1))) {
      // "dia vinte e cinco" tem três palavras depois de "dia": tenta a maior primeiro.
      for (let size = 3; size >= 1; size--) {
        const date = parseDate(textOf(tokens.slice(i, i + 1 + size)), today)
        if (!date) continue
        use(tokens, i, i + 1 + size)
        return { date }
      }
      return null
    }
    const date = parseDate(word, today)
    if (date) {
      use(tokens, i, i + 1)
      return { date }
    }
  }
  return {}
}

/** O nome ou apelido conhecido que começa em `start`, do mais longo para o mais curto. */
function knownAt(tokens: Token[], start: number, list: Named[]): Token[] | null {
  const labels = list
    .flatMap((item) => [item.name, ...item.aliases])
    .map((label) => textOf(tokenize(label)))
  for (let end = Math.min(tokens.length, start + 5); end > start; end--) {
    const slice = tokens.slice(start, end)
    if (slice.every((t) => !t.used) && labels.includes(textOf(slice))) return slice
  }
  return null
}

function readPerson(tokens: Token[], people: Named[]): string | undefined {
  const at = tokens.findIndex((t) => !t.used && t.word === 'responsavel')
  if (at < 0) return undefined
  let start = at + 1
  while (['e', 'o', 'a'].includes(wordAt(tokens, start))) start++

  const next = tokens[start]
  const name = knownAt(tokens, start, people) ?? (next && isWord(next.word) ? [next] : [])
  use(tokens, at, start + name.length)
  return name.length > 0 ? spoken(name) : undefined
}

function readCard(tokens: Token[], cards: Named[]): string | undefined {
  const at = tokens.findIndex((t) => !t.used && t.word === 'cartao')

  if (at < 0) {
    for (const [i, { word, used }] of tokens.entries()) {
      const name = !used && PREPOSITIONS.has(word) ? knownAt(tokens, i + 1, cards) : null
      if (!name) continue
      use(tokens, i, i + 1 + name.length)
      return spoken(name)
    }
    return undefined
  }

  let from = at
  while (['no', 'do', 'pelo', 'o', 'meu', 'com'].includes(wordAt(tokens, from - 1))) from--
  let start = at + 1
  if (wordAt(tokens, start) === 'de' && wordAt(tokens, start + 1) === 'credito') start += 2
  else if (wordAt(tokens, start) === 'credito') start++
  if (['do', 'da', 'de'].includes(wordAt(tokens, start))) start++

  let name = knownAt(tokens, start, cards)
  if (!name) {
    // Cartão desconhecido vai como foi dito, e a ferramenta pergunta qual é.
    let end = start
    while (end < start + 3 && isWord(wordAt(tokens, end))) {
      const token = tokens[end]!
      if (token.used || EDGES.has(token.word)) break
      end++
    }
    name = tokens.slice(start, end)
  }
  use(tokens, from, start + name.length)
  return name.length > 0 ? spoken(name) : undefined
}

/** Parcelas ditas; null quando o total fica ambíguo ou o número não serve. */
function readInstallments(tokens: Token[]): { installments?: number } | null {
  const cash = tokens.findIndex((t, i) => t.word === 'a' && wordAt(tokens, i + 1) === 'vista')
  if (cash >= 0) use(tokens, cash, cash + 2)

  const at = tokens.findIndex((t) => !t.used && INSTALLMENT.has(t.word))
  const said = tokens.some((t) => t.word.startsWith('parcel'))
  if (at < 0) return said ? null : {}

  let from = at - 1
  if (!/^\d/.test(wordAt(tokens, from))) {
    while (isNumberWord(wordAt(tokens, from - 1)) || wordAt(tokens, from - 1) === 'e') from--
  }
  if (!isNumber(wordAt(tokens, from))) return null
  const cents = parseCents(textOf(tokens.slice(from, at)))
  const count = cents === null ? 0 : cents / 100
  if (!Number.isInteger(count) || count < 1 || count > 48) return null

  // "3 vezes de 100": 100 é a parcela ou o total?
  const after = wordAt(tokens, at + 1) === 'de' ? wordAt(tokens, at + 2) : ''
  if (after === 'r$' || isNumber(after)) return null

  while (['em', 'parcelado', 'parcelada', 'parcelei'].includes(wordAt(tokens, from - 1))) from--
  use(tokens, from, at + 1)
  return { installments: count }
}

/** Trechos seguidos de números e palavras de dinheiro, como "dez e noventa" ou "R$ 10,98". */
function numberRuns(tokens: Token[]): [number, number][] {
  const fits = (i: number) => {
    const token = tokens[i]
    return !!token && !token.used && (isNumber(token.word) || MONEY.has(token.word))
  }
  const runs: [number, number][] = []
  for (let start = 0; start < tokens.length; start++) {
    if (!fits(start)) continue
    let end = start + 1
    for (;;) {
      if (fits(end)) end++
      else if (['e', 'com'].includes(wordAt(tokens, end)) && fits(end + 1)) end += 2
      else break
    }
    runs.push([start, end])
    start = end - 1
  }
  return runs
}

/** O valor, quando só um número da frase pode ser ele. */
function readAmount(tokens: Token[]): number | undefined {
  const marked = (run: Token[]) => run.some((t) => MONEY.has(t.word) || /\d[.,]\d/.test(t.word))
  // "um lanche": artigo, não o número um.
  const runs = numberRuns(tokens).filter(([from, to]) => {
    return to - from > 1 || !['um', 'uma'].includes(wordAt(tokens, from))
  })
  const withMoney = runs.filter(([from, to]) => marked(tokens.slice(from, to)))
  const candidates = withMoney.length > 0 ? withMoney : runs
  if (candidates.length !== 1) return undefined

  const [from, to] = candidates[0]!
  const cents = parseCents(textOf(tokens.slice(from, to)))
  if (cents === null) return undefined
  use(tokens, from, to)
  return cents
}

/** O que ninguém usou, trecho a trecho, sem as palavras de ligação nas pontas. */
function readDescription(tokens: Token[]): string | undefined {
  const segments: Token[][] = [[]]
  for (const token of tokens) {
    if (token.used || /^[,.;:!?]$/.test(token.raw)) segments.push([])
    else segments.at(-1)!.push(token)
  }

  const text = segments
    .map((segment) => {
      let from = 0
      let to = segment.length
      while (from < to && EDGES.has(segment[from]!.word)) from++
      while (to > from && EDGES.has(segment[to - 1]!.word)) to--
      return segment
        .slice(from, to)
        .map((t) => t.raw)
        .join(' ')
    })
    .filter(Boolean)
    .join(' ')
  return text ? text[0]!.toUpperCase() + text.slice(1) : undefined
}

export function interpretFinance(text: string, context: Context): Interpretation {
  const refused: Interpretation = { kind: 'not_understood', fields: {} }
  const tokens = tokenize(text)

  // Pergunta, negação ou data com barra: nada vira proposta.
  if (text.includes('?') || /\d\s*\/\s*\d/.test(text)) return refused
  if (tokens.some((t) => NEGATION.has(t.word) || UNSUPPORTED.has(t.word))) return refused
  if (!readHead(tokens)) return refused
  // "10 e meio" é R$ 10,50: sem saber ler, propor R$ 10 seria pior que não entender.
  if (/\d\s+e\s+mei[oa](?!\p{L})/u.test(plain(text))) return refused

  // A ordem importa: cada leitura tira da frase os números e nomes que são dela.
  const date = readDate(tokens, context.today)
  const person = readPerson(tokens, context.people)
  const card = readCard(tokens, context.cards)
  const installments = readInstallments(tokens)
  if (!date || !installments) return refused
  const amountCents = readAmount(tokens)
  const description = readDescription(tokens)

  if (amountCents === undefined || !description || description.length > 120) {
    const fields: Fields = {
      ...(card && { card }),
      ...(description && { description }),
      ...(amountCents !== undefined && { amountCents }),
      ...date,
    }
    return { kind: 'not_understood', fields }
  }

  return {
    kind: 'call',
    tool: 'create_card_expense',
    args: {
      ...(card && { card }),
      description,
      amountCents,
      ...date,
      ...(person && { person }),
      ...(installments.installments && { installments: installments.installments }),
    },
  }
}
