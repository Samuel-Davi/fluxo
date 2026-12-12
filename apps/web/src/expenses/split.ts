import type { SplitInput } from '@fluxo/shared'
import { parseCents } from '../lib/money.js'
import type { Person } from '../lib/types.js'

export type SplitMode = 'self' | SplitInput['mode']

// Campos preenchidos -> [pessoa, centavos]; vazio ou zero fica de fora.
function typed(data: FormData, people: Person[]) {
  return people.flatMap((person) => {
    const text = ((data.get(`part:${person.id}`) as string | null) ?? '').trim()
    if (!text || /^0+([.,]0{1,2})?$/.test(text)) return [] // zero = fora da divisão
    // "33,33" % são 3333 centésimos de ponto: a mesma leitura do dinheiro.
    const value = parseCents(text)
    if (value === null) throw new Error(`Valor inválido para ${person.name}.`)
    return [{ personId: person.id, value }]
  })
}

// Só monta o pedido; quem confere as somas e calcula as partes é a API.
export function readSplit(mode: SplitMode, data: FormData, people: Person[]): SplitInput | null {
  if (mode === 'self') return null
  if (mode === 'equal') {
    const personIds = data.getAll('personIds') as string[]
    if (personIds.length === 0) throw new Error('Escolha quem divide o gasto.')
    return { mode, personIds }
  }
  const restPersonId = data.get('restPersonId') as string
  const parts = typed(
    data,
    people.filter((person) => mode !== 'rest' || person.id !== restPersonId),
  )
  if (mode === 'percent') {
    if (parts.length === 0) throw new Error('Informe os percentuais.')
    return {
      mode,
      entries: parts.map(({ personId, value }) => ({ personId, basisPoints: value })),
    }
  }
  const entries = parts.map(({ personId, value }) => ({ personId, amountCents: value }))
  if (mode === 'rest') return { mode, restPersonId, entries }
  if (entries.length === 0) throw new Error('Informe os valores.')
  return { mode, entries }
}
