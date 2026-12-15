import { describe, expect, it } from 'vitest'
import type { Context } from '../../../core/agent/interpreter.js'
import { interpretFinance } from './commands.js'

const context: Context = {
  today: '2026-03-18', // uma quarta-feira
  cards: [
    { name: 'Banco do Brasil', aliases: ['bb'] },
    { name: 'Nubank', aliases: ['roxinho'] },
  ],
  people: [{ name: 'Ana', aliases: [] }],
}
const read = (text: string) => interpretFinance(text, context)
const list = (args: object) => ({ kind: 'call', tool: 'list_expenses', args })
const march = { from: '2026-03-01', to: '2026-03-31' }

describe('interpretFinance: perguntas sobre gastos', () => {
  it.each([
    ['quanto eu gastei de uber esse mês?', { merchant: 'uber', ...march }],
    ['Jarvis, quanto gastei este mês', march],
    ['quanto foi que eu já gastei no nubank neste mês?', { card: 'nubank', ...march }],
    [
      'quanto gastei de ifood mês passado',
      { merchant: 'ifood', from: '2026-02-01', to: '2026-02-28' },
    ],
    [
      'me diz quanto gastei com almoço hoje',
      { merchant: 'almoço', from: '2026-03-18', to: '2026-03-18' },
    ],
    ['quanto eu gastei ontem?', { from: '2026-03-17', to: '2026-03-17' }],
    ['quanto gastei essa semana', { from: '2026-03-16', to: '2026-03-18' }],
    [
      'quanto gastei no mercadinho em janeiro',
      { merchant: 'mercadinho', from: '2026-01-01', to: '2026-01-31' },
    ],
    ['quanto gastei em dezembro', { from: '2025-12-01', to: '2025-12-31' }],
    ['quanto gastei em março de 2025', { from: '2025-03-01', to: '2025-03-31' }],
    [
      'total de gastos do cartão bb no mês passado',
      { card: 'bb', from: '2026-02-01', to: '2026-02-28' },
    ],
    ['quanto gastei do roxinho com 99', { card: 'roxinho', merchant: '99' }],
    ['quanto gastei de uber', { merchant: 'uber' }],
  ])('%s', (text, args) => {
    expect(read(text)).toEqual(list(args))
  })

  // Responder outra coisa que não a perguntada é pior que não entender.
  it.each([
    'quanto eu não gastei?',
    'quanto gastei no pix esse mês?',
    'quanto gastei semana passada?',
    'quanto gastei esse ano?',
    'quanto gastei de uber e ifood?',
    'quanto gastei por categoria?',
    'quanto gastei em média por mês?',
    'quanto a Ana gastou?',
    'quanto vou gastar esse mês?',
  ])('não entende: %s', (text) => {
    expect(read(text).kind).toBe('not_understood')
  })
})

describe('interpretFinance: perguntas sobre a fatura', () => {
  const invoice = (args: object) => ({ kind: 'call', tool: 'get_invoice_summary', args })

  it.each([
    ['quanto está a fatura do nubank?', { card: 'nubank' }],
    ['Jarvis, qual o valor da fatura do cartão bb', { card: 'bb' }],
    ['quanto falta da fatura do roxinho', { card: 'roxinho' }],
    ['como está a fatura', {}],
    ['resumo das faturas', {}],
    ['quando vence a fatura do nubank?', { card: 'nubank' }],
    ['quanto deu a fatura do bb mês passado', { card: 'bb', month: '2026-02' }],
    ['qual a fatura do nubank esse mês', { card: 'nubank', month: '2026-03' }],
    ['fatura do mês que vem', { month: '2026-04' }],
    ['quanto é a fatura de abril', { month: '2026-04' }],
    ['quanto foi a fatura de dezembro do nubank', { card: 'nubank', month: '2025-12' }],
    ['quanto está a fatura do itaú', { card: 'itaú' }],
  ])('%s', (text, args) => {
    expect(read(text)).toEqual(invoice(args))
  })

  // "paga a fatura" é escrita, e nenhuma regra a faz: não pode virar leitura nem gasto.
  it.each([
    'paga a fatura do nubank',
    'quitei a fatura do nubank',
    'não quero ver a fatura',
    'quanto gastei na fatura do nubank?',
    'lance 500 na fatura do bb',
    'quanto está a fatura da Ana em média?',
    'quanto está a fatura do ano passado?',
  ])('não entende: %s', (text) => {
    expect(read(text).kind).toBe('not_understood')
  })
})
