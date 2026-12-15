import { readFileSync } from 'node:fs'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createPrismaClient } from '../../../core/db/prisma.js'
import { createTestUser, resetDb, TEST_DATABASE_URL } from '../../../test/db.js'

// O trecho da migration que copia os depósitos das faturas em aberto para cofrinhos.
// As migrations já rodaram sobre o banco vazio; aqui o mesmo SQL roda sobre dados de verdade.
// A tabela FloatDeposit já saiu (20261214210000_drop_float_deposit): o teste a recria só para isso.
const sql = (name: string) =>
  readFileSync(
    new URL(`../../../../prisma/migrations/${name}/migration.sql`, import.meta.url),
    'utf8',
  )
const copySql = sql('20261214200000_savings').split('-- copy:start')[1]!.split('-- copy:end')[0]!

const prisma = createPrismaClient(TEST_DATABASE_URL)
const dropDeposits = () => prisma.$executeRawUnsafe('DROP TABLE IF EXISTS "FloatDeposit"')
afterAll(async () => {
  await dropDeposits()
  await prisma.$disconnect()
})
beforeEach(async () => {
  await dropDeposits()
  await resetDb(prisma)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE "FloatDeposit" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "invoiceId" TEXT NOT NULL REFERENCES "Invoice"("id") ON DELETE CASCADE,
      "amountCents" INTEGER NOT NULL,
      "date" DATE NOT NULL
    )`)
})

describe('migração dos depósitos do float para cofrinhos', () => {
  it('fatura aberta vira um cofrinho; paga e sem depósitos não geram nada', async () => {
    const user = await createTestUser(prisma, {
      email: 'migra@example.com',
      password: 'senha-fake-123',
    })
    const card = await prisma.card.create({
      data: { userId: user.id, name: 'BB', closingDay: 10, dueDay: 17 },
    })
    const invoice = (dueDate: string, status: 'OPEN' | 'PAID', paidAt?: Date) =>
      prisma.invoice.create({
        data: {
          userId: user.id,
          cardId: card.id,
          closingDate: new Date('2026-12-10'),
          dueDate: new Date(dueDate),
          status,
          paidAt: paidAt ?? null,
        },
      })
    const open = await invoice('2026-12-17', 'OPEN')
    const paid = await invoice('2026-11-17', 'PAID', new Date('2026-11-17'))
    await invoice('2027-01-17', 'OPEN')
    await prisma.$executeRaw`
      INSERT INTO "FloatDeposit" ("id", "invoiceId", "amountCents", "date") VALUES
        (gen_random_uuid()::text, ${open.id}, 30000, '2026-12-01'),
        (gen_random_uuid()::text, ${open.id}, 12550, '2026-12-05'),
        (gen_random_uuid()::text, ${paid.id}, 99000, '2026-11-02')`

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

  it('nome de cartão longo é encurtado: o nome do cofrinho cabe em 40', async () => {
    const user = await createTestUser(prisma, {
      email: 'longo@example.com',
      password: 'senha-fake-123',
    })
    const card = await prisma.card.create({
      data: {
        userId: user.id,
        name: 'Cartão Platinum Internacional Premium Black',
        closingDay: 10,
        dueDay: 17,
      },
    })
    const invoice = await prisma.invoice.create({
      data: {
        userId: user.id,
        cardId: card.id,
        closingDate: new Date('2026-12-10'),
        dueDate: new Date('2026-12-17'),
        status: 'OPEN',
      },
    })
    await prisma.$executeRaw`
      INSERT INTO "FloatDeposit" ("id", "invoiceId", "amountCents", "date")
      VALUES (gen_random_uuid()::text, ${invoice.id}, 1000, '2026-12-01')`

    await prisma.$executeRawUnsafe(copySql)

    const [box] = await prisma.savingsBox.findMany()
    expect(box!.name.length).toBeLessThanOrEqual(40)
    expect(box!.name).toBe('Float Cartão Platinum Inte · vence 17/12')
  })
})
