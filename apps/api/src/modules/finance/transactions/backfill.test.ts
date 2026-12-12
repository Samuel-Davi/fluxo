import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'
import { backfill } from './backfill.js'

describe('backfill dos gastos sem parcela (passo 2.5b)', () => {
  const ctx = useFinanceApp()
  // Como a tela da Fase 2 gravava: só a Transaction.
  const old = (purchaseDate: string) =>
    ctx.app.prisma.transaction.create({
      data: {
        userId: ctx.me.user.id,
        cardId: ctx.me.cardId,
        kind: 'CARD_EXPENSE',
        description: 'Gasto antigo',
        totalCents: 1098,
        purchaseDate: new Date(purchaseDate),
      },
    })

  it('gera parcela, share "eu" e fatura, e rodar de novo não faz nada', async () => {
    await old('2026-12-02')
    await old('2026-12-11')
    expect(await backfill(ctx.app.prisma)).toBe(2)
    expect(await backfill(ctx.app.prisma)).toBe(0)

    const installments = await ctx.app.prisma.installment.findMany({
      orderBy: { dueDate: 'asc' },
      include: { invoice: true, shares: { include: { person: true } } },
    })
    expect(installments).toMatchObject([
      {
        number: 1,
        amountCents: 1098,
        invoice: { dueDate: new Date('2026-12-10') },
        shares: [{ amountCents: 1098, person: { isSelf: true } }],
      },
      { number: 1, invoice: { dueDate: new Date('2027-01-10') } },
    ])
  })

  it('duas execuções simultâneas não duplicam', async () => {
    await old('2026-12-11')
    const done = await Promise.all([backfill(ctx.app.prisma), backfill(ctx.app.prisma)])
    expect(done[0] + done[1]).toBe(1)
    expect(await ctx.app.prisma.installment.count()).toBe(1)
  })
})
