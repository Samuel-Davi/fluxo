import { readFileSync } from 'node:fs'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createPrismaClient } from '../../../core/db/prisma.js'
import { createTestUser, resetDb, TEST_DATABASE_URL } from '../../../test/db.js'

// O trecho da migration que copia os depósitos das faturas em aberto para cofrinhos.
// As migrations já rodaram sobre o banco vazio; aqui o mesmo SQL roda sobre dados de verdade.
const migration = readFileSync(
  new URL('../../../../prisma/migrations/20261214200000_savings/migration.sql', import.meta.url),
  'utf8',
)
const copySql = migration.split('-- copy:start')[1]!.split('-- copy:end')[0]!

const prisma = createPrismaClient(TEST_DATABASE_URL)
afterAll(() => prisma.$disconnect())
beforeEach(() => resetDb(prisma))

describe('migração dos depósitos do float para cofrinhos', () => {
  it('fatura aberta vira um cofrinho; paga e sem depósitos não geram nada', async () => {
    const user = await createTestUser(prisma, {
      email: 'migra@example.com',
      password: 'senha-fake-123',
    })
    const card = await prisma.card.create({
      data: { userId: user.id, name: 'BB', closingDay: 10, dueDay: 17 },
    })
    const invoice = (dueDate: string, status: 'OPEN' | 'PAID') =>
      prisma.invoice.create({
        data: {
          userId: user.id,
          cardId: card.id,
          closingDate: new Date('2026-12-10'),
          dueDate: new Date(dueDate),
          status,
        },
      })
    const open = await invoice('2026-12-17', 'OPEN')
    const paid = await invoice('2026-11-17', 'PAID')
    await invoice('2027-01-17', 'OPEN')
    await prisma.floatDeposit.createMany({
      data: [
        { invoiceId: open.id, amountCents: 30_000, date: new Date('2026-12-01') },
        { invoiceId: open.id, amountCents: 12_550, date: new Date('2026-12-05') },
        { invoiceId: paid.id, amountCents: 99_000, date: new Date('2026-11-02') },
      ],
    })

    await prisma.$executeRawUnsafe(copySql)

    const boxes = await prisma.savingsBox.findMany()
    expect(boxes).toHaveLength(1)
    expect(boxes[0]).toMatchObject({
      userId: user.id,
      name: 'Float BB · vence 17/12',
      amountCents: 42_550,
      updatedOn: new Date('2026-12-05'),
      accountId: null,
      invoiceId: open.id,
      archivedAt: null,
    })
  })
})
