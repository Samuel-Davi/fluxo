/**
 * A frase como lista de palavras, e as leituras que o pedido de gasto e a pergunta dividem.
 * Cada parte reconhecida marca as palavras que usou.
 */
import type { Named } from '../../../core/agent/registry.js'
import { isNumberWord, parseCents, parseDate } from './spoken.js'

export type Token = { raw: string; word: string; used: boolean }

export const set = (words: string) => new Set(words.split(' '))

export const EDGES = set(
  'de do da no na em com por para pra pro o a os as um uma e reais valor total favor',
)
export const PREPOSITIONS = set('no na pelo pela')

const SLANG = set('conto contos pila pilas') // o mesmo que "reais"

export const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export const tokenize = (text: string): Token[] =>
  [...text.matchAll(/r\$|\d+(?:[.,]\d+)*|\p{L}+(?:[-']\p{L}+)*|[,.;:!?]/giu)].map(([raw]) => ({
    raw,
    word: SLANG.has(plain(raw)) ? 'reais' : plain(raw),
    used: false,
  }))

export const wordAt = (tokens: Token[], i: number) => tokens[i]?.word ?? ''
export const isNumber = (word: string) => /^\d/.test(word) || isNumberWord(word)
export const isWord = (word: string) => /^\p{L}/u.test(word) && word !== 'r$'
export const textOf = (tokens: Token[]) => tokens.map((t) => t.word).join(' ')
export const spoken = (tokens: Token[]) => tokens.map((t) => t.raw.toLowerCase()).join(' ')

export function use(tokens: Token[], from: number, to: number) {
  for (const token of tokens.slice(from, to)) token.used = true
}

/** A data dita, se houver; null quando há um "dia" que não dá para ler. */
export function readDate(tokens: Token[], today: string): { date?: string } | null {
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
export function knownAt(tokens: Token[], start: number, list: Named[]): Token[] | null {
  const labels = list
    .flatMap((item) => [item.name, ...item.aliases])
    .map((label) => textOf(tokenize(label)))
  for (let end = Math.min(tokens.length, start + 5); end > start; end--) {
    const slice = tokens.slice(start, end)
    if (slice.every((t) => !t.used) && labels.includes(textOf(slice))) return slice
  }
  return null
}

export function readCard(
  tokens: Token[],
  cards: Named[],
  prepositions = PREPOSITIONS,
): string | undefined {
  const at = tokens.findIndex((t) => !t.used && t.word === 'cartao')

  if (at < 0) {
    for (const [i, { word, used }] of tokens.entries()) {
      const name = !used && prepositions.has(word) ? knownAt(tokens, i + 1, cards) : null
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

export const MONEY = set('r$ reais real centavo centavos')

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
export function readAmount(tokens: Token[]): number | undefined {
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
