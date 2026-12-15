/**
 * Regras que leem um pagamento recebido: "a Ana me pagou 30 reais". Mexe em dinheiro, então não pode
 * sobrar nada sem entender: "me pagou o uber" viraria a quitação de tudo.
 */
import type { Context, Interpretation } from '../../../core/agent/interpreter.js'
import { knownAt, readAmount, readCard, set, spoken, use, wordAt, type Token } from './phrase.js'

const LEAD = set('jarvis ei ok , o a')
const PAID = set('pagou devolveu passou mandou transferiu')
const SETTLE = set('quita quite quitar quitei')
const PUNCTUATION = /^[,.;:!]$/
// Palavras que não mudam o que foi pedido.
const NOISE = set(
  'o a os as de da do das dos no na em por pix dinheiro tudo divida dividas parte reais hoje favor',
)
const NOT_A_NAME = set('quanto quando quem que nao vai me ja e o a um uma ou')
const CARD_PREPOSITIONS = set('no na pelo pela do da')

const refused: Interpretation = { kind: 'not_understood', fields: {} }

/** A pessoa citada: conhecida em qualquer ponto, ou o nome que sobrou (a ferramenta pergunta). */
function readName(tokens: Token[], people: Context['people'], allowUnknown: boolean) {
  for (let i = 0; i < tokens.length; i++) {
    const name = tokens[i]!.used ? null : knownAt(tokens, i, people)
    if (!name) continue
    use(tokens, i, i + name.length)
    return spoken(name)
  }
  if (!allowUnknown) return null
  const left = tokens.filter((t) => !t.used && !PUNCTUATION.test(t.raw) && !NOISE.has(t.word))
  if (left.length === 0 || left.length > 2) return null
  if (left.some((t) => NOT_A_NAME.has(t.word) || !/^\p{L}/u.test(t.raw))) return null
  for (const token of left) token.used = true
  return spoken(left)
}

function useDebt(tokens: Token[]) {
  for (let i = 0; i < tokens.length; i++) {
    if (wordAt(tokens, i) === 'me' && ['deve', 'devia'].includes(wordAt(tokens, i + 1))) {
      use(tokens, i, i + 2)
    }
    if (wordAt(tokens, i) === 'que') use(tokens, i, i + 1)
  }
}

/** O pedido de quitação, "não entendi", ou null quando a frase não fala de um pagamento. */
export function interpretPayment(
  text: string,
  original: Token[],
  context: Context,
): Interpretation | null {
  const tokens = original.map((t) => ({ ...t }))
  let first = 0
  while (LEAD.has(wordAt(tokens, first))) first++

  const paid = tokens.findIndex((t, i) => PAID.has(t.word) && wordAt(tokens, i - 1) === 'me')
  const received = wordAt(tokens, first) === 'recebi'
  const writeOff =
    ['da', 'dar', 'de'].includes(wordAt(tokens, first)) && wordAt(tokens, first + 1) === 'baixa'
  const settling = writeOff || SETTLE.has(wordAt(tokens, first))
  if (paid < 0 && !received && !settling) return null
  // "quitei a fatura" é outra coisa, e não há regra para ela.
  if (tokens.some((t) => t.word === 'fatura')) return refused
  if (text.includes('?') || /\d\s+e\s+mei[oa](?!\p{L})/iu.test(text)) return refused

  let person: string | null
  if (paid >= 0) {
    // Em "a Ana me pagou", o nome é o que vem antes.
    const before = tokens.slice(0, paid - 1)
    use(tokens, paid - 1, paid + 1)
    const lead = before.filter((t) => !LEAD.has(t.word))
    const known = lead.length > 0 ? knownAt(lead, 0, context.people) : null
    const unknown = lead.length > 0 && lead.length <= 2 && !lead.some((t) => NOT_A_NAME.has(t.word))
    if (known ? known.length !== lead.length : !unknown) return refused
    person = spoken(lead)
    for (const token of before) token.used = true
  } else {
    use(tokens, 0, first + (writeOff ? 2 : 1))
    person = null
  }
  // "o que a Ana me devia": é a própria dívida, não um filtro.
  if (settling) useDebt(tokens)

  const card = readCard(tokens, context.cards, CARD_PREPOSITIONS)
  const amountCents = readAmount(tokens)
  // Recebi de um desconhecido pode ser salário ou venda: só vale para quem está cadastrado.
  person ??= readName(tokens, context.people, settling)
  if (!person) return refused

  const left = tokens.filter((t) => !t.used && !PUNCTUATION.test(t.raw) && !NOISE.has(t.word))
  if (left.length > 0) return refused

  return {
    kind: 'call',
    tool: 'settle_share',
    args: { person, ...(amountCents !== undefined && { amountCents }), ...(card && { card }) },
  }
}
