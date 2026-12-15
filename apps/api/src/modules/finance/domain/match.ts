/**
 * Acha na frase o cartão ou a pessoa citada, pelo nome ou pelo apelido. Quando há mais de uma
 * resposta possível, devolve todas: quem chama pergunta, nunca escolhe sozinho.
 */
export type Named = { name: string; aliases: string[] }

export type Match<T> = { kind: 'one'; item: T } | { kind: 'many'; items: T[] } | { kind: 'none' }

/** Onde um nome ou apelido aparece na frase, em posições de palavra. */
type Span<T> = { item: T; start: number; end: number }

// Comparar palavras inteiras é o que impede "nu" de casar dentro de "menu".
const words = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

function findSpans<T extends Named>(sentence: string[], item: T): Span<T>[] {
  return [item.name, ...item.aliases].flatMap((label) => {
    const wanted = words(label)
    // Sem este teste, um apelido vazio casaria com qualquer frase.
    if (wanted.length === 0) return []
    return sentence.flatMap((_, start) =>
      wanted.every((word, i) => sentence[start + i] === word)
        ? [{ item, start, end: start + wanted.length }]
        : [],
    )
  })
}

/** "nubank" dentro de "nubank ultravioleta" é parte de outro nome, não uma citação. */
const isInside = <T>(inner: Span<T>, outer: Span<T>) =>
  outer.start <= inner.start &&
  inner.end <= outer.end &&
  outer.end - outer.start > inner.end - inner.start

function toMatch<T>(items: T[]): Match<T> {
  const [first, ...rest] = items
  if (first === undefined) return { kind: 'none' }
  return rest.length === 0 ? { kind: 'one', item: first } : { kind: 'many', items }
}

export function matchName<T extends Named>(text: string, list: T[]): Match<T> {
  const sentence = words(text)
  const spans = list.flatMap((item) => findSpans(sentence, item))
  const cited = spans.filter((span) => !spans.some((other) => isInside(span, other)))
  return toMatch(list.filter((item) => cited.some((span) => span.item === item)))
}

/** Sem cartão na frase, o único cadastrado serve; um cartão desconhecido não vira outro. */
export function resolveCard<T extends Named>(text: string | undefined, cards: T[]): Match<T> {
  return text === undefined ? toMatch(cards) : matchName(text, cards)
}
