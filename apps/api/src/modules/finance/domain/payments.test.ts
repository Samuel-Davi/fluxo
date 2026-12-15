import { describe, expect, it } from 'vitest'
import type { Context } from '../../../core/agent/interpreter.js'
import { interpretFinance } from './commands.js'

const context: Context = {
  today: '2026-03-15',
  cards: [{ name: 'Nubank', aliases: ['roxinho'] }],
  people: [
    { name: 'Eu', aliases: ['eu', 'mim'] },
    { name: 'Ana', aliases: ['aninha'] },
    { name: 'Maria Clara', aliases: [] },
  ],
}
const read = (text: string) => interpretFinance(text, context)
const settle = (args: object) => ({ kind: 'call', tool: 'settle_share', args })

describe('interpretFinance: quitação', () => {
  it.each([
    ['a Ana me pagou 30 reais', { person: 'ana', amountCents: 3000 }],
    ['Jarvis, a aninha me devolveu trinta', { person: 'aninha', amountCents: 3000 }],
    ['Maria Clara me mandou 12,50 no pix', { person: 'maria clara', amountCents: 1250 }],
    ['a Ana me pagou', { person: 'ana' }],
    ['a Ana me pagou tudo do nubank', { person: 'ana', card: 'nubank' }],
    ['o Carlos me pagou 10', { person: 'carlos', amountCents: 1000 }],
    ['quita 20 da Ana', { person: 'ana', amountCents: 2000 }],
    ['quitar a dívida da Ana no roxinho', { person: 'ana', card: 'roxinho' }],
    ['recebi 45 reais da Ana', { person: 'ana', amountCents: 4500 }],
    ['quita o carlos', { person: 'carlos' }],
  ])('%s', (text, args) => {
    expect(read(text)).toEqual(settle(args))
  })

  // Sobrou algo sem entender: registrar o pagamento errado, ou tudo, seria pior.
  it.each([
    'a Ana não me pagou',
    'a Ana me pagou?',
    'quanto a Ana me pagou',
    'a Ana me pagou o uber',
    'a Ana me pagou metade',
    'a Ana me pagou 30 e meio',
    'a Ana me pagou 10 ou 20',
    'a Ana me pagou uma parte',
    'a Ana vai me pagar 30',
    'me pagou 30',
    'recebi 500 do salário',
    'quitei a fatura do nubank',
    'paguei a Ana 30',
  ])('não entende: %s', (text) => {
    expect(read(text).kind).toBe('not_understood')
  })
})
