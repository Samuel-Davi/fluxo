/**
 * Regras que leem uma pergunta sobre gastos ("quanto eu gastei de uber esse mês?") ou sobre a
 * fatura ("quanto está a fatura do nubank?"). Sobrou algo que as regras não sabem filtrar, não
 * entende: responder outra coisa enganaria.
 */
import type { Context, Interpretation } from '../../../core/agent/interpreter.js'
import { dayInMonth } from './calendar.js'
import { PREPOSITIONS, readCard, readDate, set, use, wordAt, type Token } from './phrase.js'

type Period = { from: string; to: string }

const LEAD = set('jarvis ei ok por favor me diz diga fala mostra mostre quero ver , e o qual foi')
const BEFORE_VERB = set('que foi eu ja')
const SPENT = set('gastei gastamos')
const CARD_PREPOSITIONS = new Set([...PREPOSITIONS, 'do', 'da', 'com'])
// Não filtram nada.
const NOISE = set('ja ate agora no total ao todo com de do da em na o os a as meu minha meus favor')
// Filtros ou contas que a pergunta pede e a ferramenta não faz.
const UNKNOWN = set(
  'e ou fatura falta pix debito dinheiro boleto por media cada categoria pessoa ano semana ' +
    'passado passada proximo proxima vem ultimo ultima desde entre vezes parcela parcelas quanto ' +
    'entrada entradas receita salario',
)
const MONTHS =
  'janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split(
    ' ',
  )

/** "quanto foi de…", "quanto deu com…". */
function asksTotal(tokens: Token[], i: number): boolean {
  const verb = wordAt(tokens, i) === 'deu' ? i : i - 1
  return (
    ['foi', 'deu'].includes(wordAt(tokens, verb)) &&
    ['de', 'com', 'em', 'no', 'na'].includes(wordAt(tokens, verb + 1))
  )
}

function readHead(tokens: Token[]): boolean {
  let i = 0
  while (LEAD.has(wordAt(tokens, i))) i++

  if (wordAt(tokens, i) === 'quanto') {
    i++
    while (BEFORE_VERB.has(wordAt(tokens, i))) i++
    if (SPENT.has(wordAt(tokens, i))) i++
    // "quanto foi de ifood": sem o verbo, a preposição diz que é sobre uma loja ou tipo de gasto.
    else if (!asksTotal(tokens, i)) return false
    else if (wordAt(tokens, i) === 'deu') i++
  } else if (wordAt(tokens, i) === 'total') {
    i++
    if (['de', 'dos'].includes(wordAt(tokens, i))) i++
    if (!['gasto', 'gastos'].includes(wordAt(tokens, i))) return false
    i++
  } else {
    return false
  }
  use(tokens, 0, i)
  return true
}

// O que pode vir antes de "fatura" numa pergunta. "paga" e "lance" ficam de fora: são escritas.
const INVOICE_STARTS = set('quanto quando como valor resumo total fatura faturas')
const BEFORE_INVOICE = set(
  'e esta ta deu ficou falta vence vai foi ser o a os as da das de do na no em que eu tenho devo ' +
    'pagar minha minhas meu valor resumo total',
)
// Depois de tirar cartão e mês, só pode sobrar isto.
const INVOICE_NOISE = set(
  'esta ta agora aberta atual ficou deu vence quando do da de no na o a meu minha cartao',
)

function readInvoiceHead(tokens: Token[]): boolean {
  let i = 0
  while (LEAD.has(wordAt(tokens, i)) || ['a', 'as'].includes(wordAt(tokens, i))) i++
  if (!INVOICE_STARTS.has(wordAt(tokens, i))) return false
  while (!['fatura', 'faturas'].includes(wordAt(tokens, i))) {
    i++
    if (!BEFORE_INVOICE.has(wordAt(tokens, i)) && !wordAt(tokens, i).startsWith('fatura')) {
      return false
    }
  }
  use(tokens, 0, i + 1)
  return true
}

/**
 * O mês de vencimento pedido. Diferente do gasto, a fatura pode ser a que ainda vai vencer: "abril",
 * dito em março, é o abril que vem.
 */
function readInvoiceMonth(tokens: Token[], today: string): string | undefined {
  const year = Number(today.slice(0, 4))
  const current = Number(today.slice(5, 7))
  const of = (y: number, m: number) => month(y, m).from.slice(0, 7)

  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i]!.used) continue
    const word = wordAt(tokens, i)
    const next = `${wordAt(tokens, i + 1)} ${wordAt(tokens, i + 2)}`
    if (word === 'mes' && next === 'que vem') {
      use(tokens, i, i + 3)
      return of(year, current + 1)
    }
    if (word === 'proximo' && wordAt(tokens, i + 1) === 'mes') {
      use(tokens, i, i + 2)
      return of(year, current + 1)
    }
    if (word === 'mes') {
      const passed = wordAt(tokens, i + 1) === 'passado'
      const demonstrative = ['esse', 'este', 'desse', 'deste', 'nesse', 'neste'].includes(
        wordAt(tokens, i - 1),
      )
      use(tokens, demonstrative ? i - 1 : i, passed ? i + 2 : i + 1)
      return of(year, passed ? current - 1 : current)
    }
    const number = MONTHS.indexOf(word) + 1
    if (number > 0) {
      const said = wordAt(tokens, i + 1) === 'de' && /^20\d\d$/.test(wordAt(tokens, i + 2))
      use(tokens, i, said ? i + 3 : i + 1)
      if (said) return of(Number(wordAt(tokens, i + 2)), number)
      // Até dois meses à frente é o que vem; mais que isso, o que já passou.
      const ahead = number - current
      return of(ahead > 2 ? year - 1 : ahead < -9 ? year + 1 : year, number)
    }
  }
  return undefined
}

function month(year: number, number: number): Period {
  return { from: dayInMonth(year, number, 1), to: dayInMonth(year, number, 31) }
}

/** "esse mês", "mês passado", "essa semana" ou o nome de um mês. */
function readPeriod(tokens: Token[], today: string): Period | undefined {
  const year = Number(today.slice(0, 4))
  const current = Number(today.slice(5, 7))
  const free = (i: number, ...words: string[]) =>
    !tokens[i]?.used && words.includes(wordAt(tokens, i))
  const take = (from: number, to: number, period: Period) => {
    // Leva junto o "no", "em", "nesse" que vinha antes.
    while (from > 0 && free(from - 1, 'no', 'na', 'em', 'do', 'da', 'de', 'o', 'a')) from--
    use(tokens, from, to)
    return period
  }
  const these = ['esse', 'este', 'nesse', 'neste', 'essa', 'esta', 'nessa', 'nesta']

  for (let i = 0; i < tokens.length; i++) {
    if (free(i, 'mes') && free(i + 1, 'passado')) return take(i, i + 2, month(year, current - 1))
    if (free(i, 'mes')) {
      const from = free(i - 1, ...these) ? i - 1 : i
      return take(from, i + 1, month(year, current))
    }
    if (free(i, 'semana') && free(i - 1, ...these)) {
      const day = new Date(`${today}T00:00:00Z`)
      day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7)) // volta até a segunda
      return take(i - 1, i + 1, { from: day.toISOString().slice(0, 10), to: today })
    }
    const number = MONTHS.indexOf(wordAt(tokens, i)) + 1
    if (number > 0 && !tokens[i]!.used) {
      const said = free(i + 1, 'de') && /^20\d\d$/.test(wordAt(tokens, i + 2))
      // Sem o ano, é o último mês com esse nome que já começou.
      const of = said ? Number(wordAt(tokens, i + 2)) : number > current ? year - 1 : year
      return take(i, said ? i + 3 : i + 1, month(of, number))
    }
  }
  return undefined
}

const PUNCTUATION = /^[,.;:!?]$/
const leftOver = (tokens: Token[], noise: Set<string>) => {
  const left = tokens.filter((t) => !t.used && !PUNCTUATION.test(t.raw))
  while (left.length > 0 && noise.has(left[0]!.word)) left.shift()
  while (left.length > 0 && noise.has(left.at(-1)!.word)) left.pop()
  return left
}
const refused: Interpretation = { kind: 'not_understood', fields: {} }

function interpretInvoice(tokens: Token[], context: Context): Interpretation | null {
  if (!readInvoiceHead(tokens)) return null
  const month = readInvoiceMonth(tokens, context.today)
  let card = readCard(tokens, context.cards, CARD_PREPOSITIONS)

  // "do itaú": um cartão que não conheço vai como foi dito, e a ferramenta avisa que não achou.
  const rest = tokens.filter((t) => !t.used && !PUNCTUATION.test(t.raw))
  if (!card && ['do', 'da', 'no'].includes(rest[0]?.word ?? '') && rest.length <= 3) {
    const name = rest.slice(1)
    if (name.length > 0 && !name.some((t) => UNKNOWN.has(t.word) || INVOICE_NOISE.has(t.word))) {
      card = name.map((t) => t.raw.toLowerCase()).join(' ')
      use(rest, 0, rest.length)
    }
  }
  if (leftOver(tokens, INVOICE_NOISE).length > 0) return refused

  return {
    kind: 'call',
    tool: 'get_invoice_summary',
    args: { ...(card && { card }), ...(month && { month }) },
  }
}

/** A chamada da consulta, "não entendi", ou null quando a frase não é uma consulta. */
export function interpretQuery(tokens: Token[], context: Context): Interpretation | null {
  const invoice = interpretInvoice(
    tokens.map((t) => ({ ...t })),
    context,
  )
  if (invoice) return invoice

  const words = tokens.map((t) => ({ ...t }))
  if (!readHead(words)) return null

  let period = readPeriod(words, context.today)
  if (!period) {
    const day = readDate(words, context.today)
    if (!day) return refused
    if (day.date) period = { from: day.date, to: day.date }
  }
  const card = readCard(words, context.cards, CARD_PREPOSITIONS)

  const left = leftOver(words, NOISE)
  if (left.length > 4 || left.some((t) => UNKNOWN.has(t.word))) return refused
  const merchant = left.map((t) => t.raw.toLowerCase()).join(' ')

  return {
    kind: 'call',
    tool: 'list_expenses',
    args: { ...(card && { card }), ...(merchant && { merchant }), ...period },
  }
}
