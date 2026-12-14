// Cópia da regra da API (classification.ts), como em lib/date.ts: a chave das sugestões vem pronta.
export function descriptionKey(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}
