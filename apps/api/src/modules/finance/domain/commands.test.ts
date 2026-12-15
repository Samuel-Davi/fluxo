import { describe, expect, it } from 'vitest'
import type { Context } from '../../../core/agent/interpreter.js'
import { interpretFinance } from './commands.js'

const context: Context = {
  today: '2026-12-14',
  cards: [
    { name: 'Banco do Brasil', aliases: ['bb'] },
    { name: 'Nubank', aliases: ['roxinho'] },
  ],
  people: [
    { name: 'Eu', aliases: ['eu', 'mim'] },
    { name: 'Papai', aliases: ['pai'] },
    { name: 'Maria Clara', aliases: [] },
  ],
}
const read = (text: string) => interpretFinance(text, context)
const call = (args: object) => ({ kind: 'call', tool: 'create_card_expense', args })

describe('interpretFinance', () => {
  it('entende a frase de referência', () => {
    const phrase =
      'Jarvis, cadastre um gasto no cartão do Banco do Brasil de Uber para casa, 10,98, hoje, responsável eu.'

    expect(read(phrase)).toEqual(
      call({
        card: 'banco do brasil',
        description: 'Uber para casa',
        amountCents: 1098,
        date: '2026-12-14',
        person: 'eu',
      }),
    )
  })

  it.each([
    [
      'lança 50 reais de uber no roxinho',
      { card: 'roxinho', description: 'Uber', amountCents: 5000 },
    ],
    ['gastei 32,50 no mercado', { description: 'Mercado', amountCents: 3250 }],
    [
      'comprei um lanche por vinte e cinco reais no bb',
      { card: 'bb', description: 'Lanche', amountCents: 2500 },
    ],
    [
      'quero cadastrar uma compra de padaria, dez e noventa e oito, ontem',
      { description: 'Padaria', amountCents: 1098, date: '2026-12-13' },
    ],
    [
      'anota um gasto de farmácia de R$ 1.234,56 no cartão de crédito Nubank dia 5',
      { card: 'nubank', description: 'Farmácia', amountCents: 123456, date: '2026-12-05' },
    ],
    [
      'registre a compra de 2 pizzas, 80 reais, responsável é o pai',
      { description: '2 pizzas', amountCents: 8000, person: 'pai' },
    ],
    [
      'lance 40 de cinema responsável Maria Clara no bb',
      { card: 'bb', description: 'Cinema', amountCents: 4000, person: 'maria clara' },
    ],
    [
      'gasto de 15 no cartão picpay de café',
      { card: 'picpay', description: 'Café', amountCents: 1500 },
    ],
  ])('%s', (text, args) => {
    expect(read(text)).toEqual(call(args))
  })

  it('lê "conto" como reais', () => {
    expect(read('gastei cem conto no uber')).toEqual(
      call({ description: 'Uber', amountCents: 10000 }),
    )
  })

  it.each([
    ['cadastre uma compra de fone, 100 em 3 vezes', 10000, 3],
    ['cadastre uma compra de fone, 100 em três vezes', 10000, 3],
    ['cadastre uma compra de fone parcelada em 3x de valor total 100', 10000, 3],
    ['comprei um fone de 300 reais em 10 parcelas', 30000, 10],
    ['comprei um fone de 300 reais à vista', 30000, undefined],
  ])('separa parcelas do valor: %s', (text, amountCents, installments) => {
    expect(read(text)).toEqual(
      call({ description: 'Fone', amountCents, ...(installments && { installments }) }),
    )
  })

  it.each([
    'não cadastre um gasto de 10 no uber',
    'não quero lançar 10 de uber',
    'cadastre um gasto de uber 10, não, cancela',
    'apague o gasto de 10 do uber',
    'cadastre um gasto de fone, 3 vezes de 100',
    'cadastre um gasto de fone, 100 em 60 vezes',
    'lance 500 na fatura do bb',
    'cadastre uma entrada de 100 do salário',
    'cadastre um cartão XP que fecha dia 3',
    'cadastre um gasto de uber 10 amanhã',
    'cadastre um gasto de 10 e depois 20 de uber, 30',
    'bom dia',
    'gasto de uber, 10 e meio',
    'gastei 100 no mercado, metade do papai',
    'gastei 100 no mercado dividido com o pai',
    'cadastre um gasto de 30 de uber no débito',
    'gastei 25 no pix',
    'comprei pão de 8 em dinheiro',
  ])('não propõe nada: %s', (text) => {
    expect(read(text).kind).toBe('not_understood')
  })

  it.each([
    [
      'cadastre um gasto de uber no bb ontem',
      { card: 'bb', description: 'Uber', date: '2026-12-13' },
    ],
    ['lance 10,98 no bb', { card: 'bb', amountCents: 1098 }],
    ['cadastre um gasto do iphone 15 por 5000', { description: 'Iphone 15 por 5000' }],
    ['não cadastre um gasto de 10', {}],
  ])('devolve o que reconheceu: %s', (text, fields) => {
    expect(read(text)).toEqual({ kind: 'not_understood', fields })
  })
})

describe('frases do dia a dia', () => {
  it.each([
    ['uber casa 12,50 no nubank', { card: 'nubank', description: 'Uber casa', amountCents: 1250 }],
    [
      'uber centro, nove e noventa, cartão nubank',
      { card: 'nubank', description: 'Uber centro', amountCents: 990 },
    ],
    [
      'pizza 54 reais no roxinho ontem',
      { card: 'roxinho', description: 'Pizza', amountCents: 5400, date: '2026-12-13' },
    ],
    [
      'paguei 40 reais de barbearia no nubank',
      { card: 'nubank', description: 'Barbearia', amountCents: 4000 },
    ],
    [
      'bota aí 7 conto de açaí no roxinho',
      { card: 'roxinho', description: 'Açaí', amountCents: 700 },
    ],
  ])('lança: %s', (text, args) => {
    expect(read(text)).toEqual(call(args))
  })

  // Sem um verbo de gasto, só vale com valor e um cartão cadastrado, e sem sinal de outra coisa.
  it.each([
    'uber casa 12,50',
    'uber casa 12,50 cartão itaú',
    '12,50 no nubank',
    'recebi 50 no nubank',
    'transferi 100 pro pai no nubank',
    'limite de 5000 no nubank',
    'apaga o uber de 12 no nubank',
    'vou gastar 50 de uber no nubank',
    'pizza 54 reais no nubank, quem paga é o pai',
    'cadastra pizza 54 no nubank, quem paga é o pai',
    'paguei 30 pro pai no nubank',
    'paguei 1500 no nubank',
    'paguei 1500 do nubank',
  ])('não lança: %s', (text) => {
    expect(read(text).kind).toBe('not_understood')
  })

  it.each([
    [
      'quanto foi de ifood esse mês?',
      'list_expenses',
      { merchant: 'ifood', from: '2026-12-01', to: '2026-12-31' },
    ],
    [
      'quanto deu com uber ontem',
      'list_expenses',
      { merchant: 'uber', from: '2026-12-13', to: '2026-12-13' },
    ],
    ['me mostra a fatura do mês que vem', 'get_invoice_summary', { month: '2027-01' }],
    ['quero ver a fatura do nubank', 'get_invoice_summary', { card: 'nubank' }],
    ['dá baixa no que a Maria Clara me devia', 'settle_share', { person: 'maria clara' }],
    ['dar baixa em 20 do pai', 'settle_share', { person: 'pai', amountCents: 2000 }],
  ])('entende: %s', (text, tool, args) => {
    expect(read(text)).toEqual({ kind: 'call', tool, args })
  })

  it.each(['quanto foi de salário esse mês?', 'dá baixa no que a Maria Clara me devia do uber'])(
    'não adivinha: %s',
    (text) => {
      expect(read(text).kind).toBe('not_understood')
    },
  )
})

describe('desfazer', () => {
  it.each([
    'desfaz',
    'Jarvis, desfaz isso',
    'desfazer a última ação',
    'desfaça o último lançamento, por favor',
    'volta atrás',
    'desfaz o que eu fiz',
  ])('%s', (text) => {
    expect(read(text)).toEqual({ kind: 'call', tool: 'undo_last', args: {} })
  })

  // Só a última ação pode ser desfeita: pedir outra coisa não vira "desfaz a última".
  it.each([
    'não desfaz',
    'desfaz o uber',
    'desfaz o gasto de ontem',
    'desfaz as duas últimas',
    'como desfaz?',
    'volta',
  ])('não entende: %s', (text) => {
    expect(read(text).kind).toBe('not_understood')
  })
})
