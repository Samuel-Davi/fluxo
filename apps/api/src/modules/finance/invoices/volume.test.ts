import { describe, expect, it } from 'vitest'
import { useFinanceApp } from '../../../test/app.js'

// Acima de 32767 ids o Postgres recusa a consulta (P2029): a lista, o relatório e a análise
// não podem carregar parcelas e partes para somar.
const COUNT = 40_000

describe('lista de faturas, relatório e análise com muitas parcelas', () => {
  const ctx = useFinanceApp()

  it('soma no banco, sem estourar o limite de parâmetros', async () => {
    const { prisma } = ctx.app
    const eu = (await ctx.me.expense({ merchant: 'Loja' })).shares[0]!.personId
    const userId = ctx.me.user.id
    const cardId = ctx.me.cardId
    const invoice = await prisma.invoice.findFirstOrThrow()

    // 40 mil gastos de 1,00 em uma parcela; um em cada cinco com 0,40 quitado.
    await prisma.$executeRaw`
      INSERT INTO "Transaction" (id, "userId", kind, description, merchant, "totalCents",
        "purchaseDate", "cardId", "updatedAt")
      SELECT 'v' || n, ${userId}, 'CARD_EXPENSE', 'volume', 'Loja', 100, '2026-12-11', ${cardId}, now()
      FROM generate_series(1, ${COUNT}::int) n`
    await prisma.$executeRaw`
      INSERT INTO "Installment" (id, "transactionId", number, "amountCents", "dueDate", "invoiceId")
      SELECT 'i' || n, 'v' || n, 1, 100, '2027-01-10', ${invoice.id}
      FROM generate_series(1, ${COUNT}::int) n`
    await prisma.$executeRaw`
      INSERT INTO "Share" (id, "installmentId", "personId", "amountCents")
      SELECT 's' || n, 'i' || n, ${eu}, 100 FROM generate_series(1, ${COUNT}::int) n`
    await prisma.$executeRaw`
      INSERT INTO "Settlement" (id, "shareId", "amountCents", "paidOn")
      SELECT 'p' || n, 's' || n, 40, '2026-12-11' FROM generate_series(5, ${COUNT}::int, 5) n`

    const total = COUNT * 100 + 1000
    const paid = (COUNT / 5) * 40
    const list = await ctx.me.call('GET', '/api/invoices')
    expect(list.status).toBe(200)
    expect(list.body).toMatchObject([
      { totalCents: total, paidCents: paid, missingCents: total - paid },
    ])

    for (const groupBy of ['merchant', 'category', 'person']) {
      const report = await ctx.me.call('GET', `/api/reports/spending?groupBy=${groupBy}`)
      expect(report.status, groupBy).toBe(200)
      expect(report.body).toMatchObject({ totalCents: total, items: [{ totalCents: total }] })
    }

    const analysis = await ctx.me.call('GET', '/api/reports/analysis?month=2027-01')
    expect(analysis.status).toBe(200)
    expect(analysis.body).toMatchObject({ spent: { totalCents: total } })
  }, 60_000)
})
