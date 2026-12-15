import { describe, expect, it } from 'vitest'
import { matchName, resolveCard } from './match.js'

const bb = { name: 'Banco do Brasil', aliases: ['bb'] }
const nubank = { name: 'Nubank', aliases: ['nu', 'roxinho'] }
const ultravioleta = { name: 'Nubank Ultravioleta', aliases: ['ultravioleta'] }
const itau = { name: 'Itaú', aliases: [] }
const cards = [bb, nubank, itau]

describe('matchName', () => {
  it.each([
    ['pelo nome', 'banco do brasil', bb],
    ['pelo apelido', 'roxinho', nubank],
    ['dentro de uma frase', 'uber no cartão do banco do brasil, 10,98', bb],
    ['sem ligar para maiúsculas', 'no BB', bb],
    ['sem ligar para acentos na frase', 'no itau', itau],
    ['com pontuação colada', 'paguei no nubank.', nubank],
  ])('acha %s', (_, text, item) => {
    expect(matchName(text, cards)).toEqual({ kind: 'one', item })
  })

  it.each([
    ['o apelido está dentro de outra palavra', 'almoço no menu do dia'],
    ['só parte do nome foi dita', 'fui ao banco'],
    ['as palavras estão fora de ordem', 'brasil do banco'],
    ['o texto é vazio', ''],
  ])('não acha quando %s', (_, text) => {
    expect(matchName(text, cards)).toEqual({ kind: 'none' })
  })

  it('devolve os dois quando o apelido é o mesmo', () => {
    const outro = { name: 'BB Empresas', aliases: ['bb'] }
    expect(matchName('no bb', [bb, outro])).toEqual({ kind: 'many', items: [bb, outro] })
  })

  it('devolve os dois quando a frase cita dois cartões', () => {
    expect(matchName('nubank ou bb', cards)).toEqual({ kind: 'many', items: [bb, nubank] })
  })

  it('prefere o nome mais longo quando um está dentro do outro', () => {
    const result = matchName('no nubank ultravioleta', [nubank, ultravioleta])
    expect(result).toEqual({ kind: 'one', item: ultravioleta })
  })

  it('não descarta o nome curto dito também sozinho', () => {
    const result = matchName('nubank ou nubank ultravioleta', [nubank, ultravioleta])
    expect(result).toEqual({ kind: 'many', items: [nubank, ultravioleta] })
  })

  it('ignora apelido sem letras nem números', () => {
    expect(matchName('uber', [{ name: 'Bradesco', aliases: ['', ' - '] }])).toEqual({
      kind: 'none',
    })
  })
})

describe('resolveCard', () => {
  it('usa o único cartão quando a frase não cita nenhum', () => {
    expect(resolveCard(undefined, [bb])).toEqual({ kind: 'one', item: bb })
  })

  it('pede para escolher quando há vários e a frase não cita nenhum', () => {
    expect(resolveCard(undefined, cards)).toEqual({ kind: 'many', items: cards })
  })

  it('não acha nada sem cartão cadastrado', () => {
    expect(resolveCard(undefined, [])).toEqual({ kind: 'none' })
  })

  it('não troca um cartão desconhecido pelo único cadastrado', () => {
    expect(resolveCard('picpay', [bb])).toEqual({ kind: 'none' })
  })

  it('usa o cartão citado', () => {
    expect(resolveCard('roxinho', cards)).toEqual({ kind: 'one', item: nubank })
  })
})
