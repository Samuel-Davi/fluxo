import { describe, expect, it } from 'vitest'
import { dueReminders, type ReminderInput } from './due-reminder.js'

const today = '2026-12-15'

function invoice(over: Partial<ReminderInput>): ReminderInput {
  return {
    invoiceId: 'i1',
    cardName: 'Cartão A',
    dueDate: '2026-12-18',
    paid: false,
    totalCents: 50_000,
    advancedCents: 0,
    partCents: 0,
    boxName: null,
    ...over,
  }
}

describe('dueReminders', () => {
  it('fatura que vence em 3 dias entra, com o valor a tirar e a pagar', () => {
    expect(
      dueReminders(
        [invoice({ dueDate: '2026-12-18', partCents: 20_000, boxName: 'Caixinha' })],
        today,
      ),
    ).toEqual([
      {
        invoiceId: 'i1',
        cardName: 'Cartão A',
        dueDate: '2026-12-18',
        daysLeft: 3,
        takeOutCents: 20_000,
        boxName: 'Caixinha',
        payCents: 50_000,
      },
    ])
  })

  it('fatura que vence em 4 dias não entra', () => {
    expect(dueReminders([invoice({ dueDate: '2026-12-19' })], today)).toEqual([])
  })

  it('fatura que vence hoje entra com 0 dias', () => {
    expect(dueReminders([invoice({ dueDate: today })], today)[0]?.daysLeft).toBe(0)
  })

  it('fatura vencida há 2 dias e não paga continua no aviso', () => {
    expect(dueReminders([invoice({ dueDate: '2026-12-13' })], today)[0]?.daysLeft).toBe(-2)
  })

  it('fatura paga não entra', () => {
    expect(dueReminders([invoice({ paid: true })], today)).toEqual([])
  })

  it('o valor a pagar desconta os adiantamentos e nunca fica negativo', () => {
    const [partial, over] = dueReminders(
      [
        invoice({ invoiceId: 'a', dueDate: '2026-12-16', advancedCents: 30_000 }),
        invoice({ invoiceId: 'b', dueDate: '2026-12-17', advancedCents: 60_000, partCents: 1 }),
      ],
      today,
    )
    expect(partial?.payCents).toBe(20_000)
    expect(over?.payCents).toBe(0)
  })

  it('ordena por vencimento', () => {
    const ids = dueReminders(
      [
        invoice({ invoiceId: 'c', dueDate: '2026-12-17' }),
        invoice({ invoiceId: 'a', dueDate: '2026-12-10' }),
        invoice({ invoiceId: 'b', dueDate: '2026-12-15' }),
      ],
      today,
    ).map((r) => r.invoiceId)
    expect(ids).toEqual(['a', 'b', 'c'])
  })

  it('vencida há 30 dias ainda avisa; há 31, não (faturas antigas nunca marcadas como pagas)', () => {
    const reminders = dueReminders(
      [
        invoice({ invoiceId: 'a', dueDate: '2026-11-15' }),
        invoice({ invoiceId: 'b', dueDate: '2026-11-14' }),
      ],
      today,
    )
    expect(reminders.map((r) => [r.invoiceId, r.daysLeft])).toEqual([['a', -30]])
  })

  it('aceita outro limite de dias de atraso', () => {
    expect(dueReminders([invoice({ dueDate: '2026-12-10' })], today, 3, 4)).toEqual([])
  })

  it('não avisa quando já não há nada a tirar nem a pagar (tudo adiantado)', () => {
    expect(dueReminders([invoice({ advancedCents: 50_000, partCents: 0 })], today)).toEqual([])
  })

  it('aceita outro limite de dias', () => {
    expect(dueReminders([invoice({ dueDate: '2026-12-22' })], today, 7)).toHaveLength(1)
  })
})
