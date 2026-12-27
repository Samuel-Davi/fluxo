import { describe, expect, it } from 'vitest'
import { buildSystemPrompt } from './prompt.js'

describe('buildSystemPrompt', () => {
  it('inclui a data de hoje, cartões, pessoas e apelidos do contexto', () => {
    const prompt = buildSystemPrompt({
      today: '2026-03-15',
      cards: [
        { name: 'Nubank', aliases: ['roxinho', 'nu'] },
        { name: 'PicPay', aliases: [] },
      ],
      people: [
        { name: 'Eu', aliases: ['eu', 'mim'] },
        { name: 'Bruno', aliases: [] },
      ],
    })

    expect(prompt).toContain('2026-03-15')
    expect(prompt).toContain('Nubank (apelidos: roxinho, nu)')
    expect(prompt).toContain('PicPay')
    expect(prompt).toContain('Eu (apelidos: eu, mim)')
    expect(prompt).toContain('Bruno')
  })

  it('traz as regras de ferramenta, centavos totais, datas, recusa e simulação vs gasto', () => {
    const prompt = buildSystemPrompt({
      today: '2026-03-15',
      cards: [],
      people: [],
    })

    expect(prompt).toMatch(/ferramenta/i)
    expect(prompt).toMatch(/sem redigir resposta|não escreva resposta/i)
    expect(prompt).toMatch(/centavos inteiros/i)
    expect(prompt).toMatch(/TOTAL/)
    expect(prompt).toMatch(/YYYY-MM-DD/)
    expect(prompt).toMatch(/negaç[ãa]o|ambiguidade|fora de escopo/i)
    expect(prompt).toContain('simulate_purchase')
    expect(prompt).toContain('create_card_expense')
    expect(prompt).toContain('who_owes')
    expect(prompt).toContain('settle_share')
    expect(prompt).toMatch(/se eu comprar/i)
    expect(prompt).toMatch(/comprei|gastei/i)
    expect(prompt).toMatch(/pagou/i)
    expect(prompt).toMatch(/deve/i)
  })
})
