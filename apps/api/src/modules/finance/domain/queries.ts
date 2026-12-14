/**
 * Regras que leem uma pergunta sobre gastos: "quanto eu gastei de uber esse mês?". Tira o período e
 * o cartão; o que sobra é a loja ou descrição. Sobrou algo que as regras não sabem filtrar, não
 * entende: responder outra coisa enganaria.
 */
import type { Context, Interpretation } from '../../../core/agent/interpreter.js'
import { dayInMonth } from './calendar.js'
import { PREPOSITIONS, readCard, readDate, set, use, wordAt, type Token } from './phrase.js'

type Period = { from: string; to: string }

const LEAD = set('jarvis ei ok por favor me diz diga fala , e o qual foi')
const BEFORE_VERB = set('que foi eu ja')
const SPENT = set('gastei gastamos')
const CARD_PREPOSITIONS = new Set([...PREPOSITIONS, 'do', 'da', 'com'])
// Não filtram nada.
const NOISE = set('ja ate agora no total ao todo com de do da em na o os a as meu minha meus favor')
// Filtros ou contas que a pergunta pede e a ferramenta não faz.
const UNKNOWN = set(
  'e ou fatura falta pix debito dinheiro boleto por media cada categoria pessoa ano semana ' +
    'passado passada proximo proxima vem ultimo ultima desde entre vezes parcela parcelas quanto',
)
const MONTHS =
  'janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split(
    ' ',
  )

function readHead(tokens: Token[]): boolean {
  let i = 0
  while (LEAD.has(wordAt(tokens, i))) i++

  if (wordAt(tokens, i) === 'quanto') {
    i++
    while (BEFORE_VERB.has(wordAt(tokens, i))) i++
    if (!SPENT.has(wordAt(tokens, i))) return false
    i++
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

/** A chamada da consulta, "não entendi", ou null quando a frase não é uma pergunta sobre gastos. */
export function interpretQuery(tokens: Token[], context: Context): Interpretation | null {
  const words = tokens.map((t) => ({ ...t }))
  if (!readHead(words)) return null
  const refused: Interpretation = { kind: 'not_understood', fields: {} }

  let period = readPeriod(words, context.today)
  if (!period) {
    const day = readDate(words, context.today)
    if (!day) return refused
    if (day.date) period = { from: day.date, to: day.date }
  }
  const card = readCard(words, context.cards, CARD_PREPOSITIONS)

  const left = words.filter((t) => !t.used && !/^[,.;:!?]$/.test(t.raw))
  while (left.length > 0 && NOISE.has(left[0]!.word)) left.shift()
  while (left.length > 0 && NOISE.has(left.at(-1)!.word)) left.pop()
  if (left.length > 4 || left.some((t) => UNKNOWN.has(t.word))) return refused
  const merchant = left.map((t) => t.raw.toLowerCase()).join(' ')

  return {
    kind: 'call',
    tool: 'list_expenses',
    args: { ...(card && { card }), ...(merchant && { merchant }), ...period },
  }
}
