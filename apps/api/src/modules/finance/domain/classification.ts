// Chave de comparação: sem acento, minúscula, espaços simples.
export function descriptionKey(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export type Classifiable = {
  id: string
  description: string
  purchaseDate: string // YYYY-MM-DD
  createdAt: Date
  totalCents: number
  categoryId: string | null
}

// Positivo quando `a` é mais recente que `b`: data da compra e, no empate, a criação.
const recency = (a: Classifiable, b: Classifiable) =>
  a.purchaseDate.localeCompare(b.purchaseDate) || a.createdAt.getTime() - b.createdAt.getTime()

/** A categoria da compra mais recente de cada descrição. Compra sem categoria não conta. */
export function latestCategories(rows: Classifiable[]): { key: string; categoryId: string }[] {
  const latest = new Map<string, Classifiable>()
  for (const row of rows) {
    if (!row.categoryId) continue
    const key = descriptionKey(row.description)
    const current = latest.get(key)
    if (!current || recency(row, current) > 0) latest.set(key, row)
  }
  return [...latest].map(([key, row]) => ({ key, categoryId: row.categoryId! }))
}

/** Agrupa pela descrição: mais gastos primeiro; empate, maior total; depois, nome. */
export function groupByDescription(rows: Classifiable[]) {
  const groups = new Map<
    string,
    { last: Classifiable; count: number; totalCents: number; ids: string[] }
  >()
  for (const row of rows) {
    const key = descriptionKey(row.description)
    const group = groups.get(key) ?? { last: row, count: 0, totalCents: 0, ids: [] }
    if (recency(row, group.last) > 0) group.last = row
    group.count += 1
    group.totalCents += row.totalCents
    group.ids.push(row.id)
    groups.set(key, group)
  }
  return [...groups]
    .map(([key, g]) => ({
      key,
      description: g.last.description,
      count: g.count,
      totalCents: g.totalCents,
      lastDate: g.last.purchaseDate,
      ids: g.ids,
    }))
    .sort((a, b) => b.count - a.count || b.totalCents - a.totalCents || a.key.localeCompare(b.key))
}
