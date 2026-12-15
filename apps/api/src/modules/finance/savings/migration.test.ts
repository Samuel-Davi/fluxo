import { readFileSync } from 'node:fs'
import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createPrismaClient } from '../../../core/db/prisma.js'
import { createTestUser, resetDb, TEST_DATABASE_URL } from '../../../test/db.js'
import { todayIn } from '../domain/calendar.js'
import { lastUndoable, undoLast } from '../undo/undo.repository.js'

// Os trechos marcados das migrations que convertem dados. As migrations já rodaram sobre o banco
// vazio; aqui o mesmo SQL roda sobre dados de verdade. O que já saiu do schema (a tabela
// FloatDeposit e a coluna SavingsBox.invoiceId) é recriado só para isso.
const copySql = (name: string) =>
  readFileSync(
    new URL(`../../../../prisma/migrations/${name}/migration.sql`, import.meta.url),
    'utf8',
  )
    .split('-- copy:start')[1]!
    .split('-- copy:end')[0]!

const prisma = createPrismaClient(TEST_DATABASE_URL)
// O pg roda vários comandos numa chamada só (o trecho da migration tem vários).
const client = new pg.Client({ connectionString: TEST_DATABASE_URL })
const run = (sql: string) => client.query(sql)

const dropOldShape = async () => {
  await run('DROP TABLE IF EXISTS "FloatDeposit"')
  await run('ALTER TABLE "SavingsBox" DROP COLUMN IF EXISTS "invoiceId"')
}

beforeAll(() => client.connect())
afterAll(async () => {
  await dropOldShape()
  await client.end()
  await prisma.$disconnect()
})
beforeEach(async () => {
  await dropOldShape()
  await resetDb(prisma)
  await run(`
    ALTER TABLE "SavingsBox" ADD COLUMN "invoiceId" TEXT UNIQUE
      REFERENCES "Invoice"("id") ON DELETE CASCADE;
    CREATE TABLE "FloatDeposit" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "invoiceId" TEXT NOT NULL REFERENCES "Invoice"("id") ON DELETE CASCADE,
      "amountCents" INTEGER NOT NULL,
      "date" DATE NOT NULL
    )`)
})

type OldBox = {
  name: string
  accountId: string | null
  amountCents: number
  updatedOn: string
  invoiceId: string | null
  archivedAt: string | null
}
const oldBoxes = () =>
  run(`SELECT "name", "accountId", "amountCents", to_char("updatedOn", 'YYYY-MM-DD') AS "updatedOn",
         "invoiceId", "archivedAt" FROM "SavingsBox" ORDER BY "name"`).then(
    (result) => result.rows as OldBox[],
  )

describe('20261214200000_savings: depósitos do float viram cofrinhos', () => {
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

    await run(copySql('20261214200000_savings'))

    expect(await oldBoxes()).toEqual([
      {
        name: 'Float BB · vence 17/12',
        accountId: null,
        amountCents: 42_550,
        updatedOn: '2026-12-05',
        invoiceId: open.id,
        archivedAt: null,
      },
    ])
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

    await run(copySql('20261214200000_savings'))

    const [box] = await oldBoxes()
    expect(box!.name.length).toBeLessThanOrEqual(40)
    expect(box!.name).toBe('Float Cartão Platinum Inte · vence 17/12')
  })
})

// Desloca uma data YYYY-MM-DD em `days` dias.
const shift = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)

describe('20261215120000_caixinhas: cofrinhos viram caixinhas com partes', () => {
  // Abertas fecham daqui a 20 dias no fuso do usuário; a fechada fechou há 5.
  const today = todayIn('America/Manaus', new Date())

  async function oldState() {
    const user = await createTestUser(prisma, {
      email: 'caixinhas@example.com',
      password: 'senha-fake-123',
    })
    const userId = user.id
    const me = await prisma.person.create({ data: { userId, name: 'Eu', isSelf: true } })
    const ana = await prisma.person.create({ data: { userId, name: 'Ana' } })
    const contaA = await prisma.account.create({ data: { userId, name: 'Conta A' } })
    const contaB = await prisma.account.create({ data: { userId, name: 'Conta B' } })
    const card = await prisma.card.create({
      data: { userId, name: 'Cartão A', closingDay: 1, dueDay: 8 },
    })
    const invoice = (closingDate: string, paidAt: string | null = null) =>
      prisma.invoice.create({
        data: {
          userId,
          cardId: card.id,
          closingDate: new Date(closingDate),
          dueDate: new Date(shift(closingDate, 7)),
          status: paidAt ? 'PAID' : 'OPEN',
          paidAt: paidAt && new Date(paidAt),
        },
      })
    const withBox = await invoice(shift(today, 20))
    const noBox = await invoice(shift(today, 50))
    const closed = await invoice(shift(today, -5))
    // Fecha hoje no fuso do usuário: já está fechada.
    const closesToday = await invoice(today)
    const paid = await invoice(shift(today, -40), shift(today, -33))

    // Um gasto na fatura, dividido entre mim e a Ana, com as quitações de cada um.
    async function expense(invoiceId: string, settled: { ana: number[]; me: number[] }) {
      await prisma.transaction.create({
        data: {
          userId,
          kind: 'CARD_EXPENSE',
          description: 'Compra fictícia',
          totalCents: 100_000,
          purchaseDate: new Date(today),
          cardId: card.id,
          installments: {
            create: {
              number: 1,
              amountCents: 100_000,
              dueDate: new Date(today),
              invoiceId,
              shares: {
                create: [
                  {
                    personId: ana.id,
                    amountCents: 50_000,
                    settlements: {
                      create: settled.ana.map((amountCents) => ({
                        amountCents,
                        paidOn: new Date(today),
                      })),
                    },
                  },
                  {
                    personId: me.id,
                    amountCents: 50_000,
                    settlements: {
                      create: settled.me.map((amountCents) => ({
                        amountCents,
                        paidOn: new Date(today),
                      })),
                    },
                  },
                ],
              },
            },
          },
        },
      })
    }
    await expense(withBox.id, { ana: [10_000], me: [5_000] })
    await expense(noBox.id, { ana: [4_000, 3_000], me: [] })
    await expense(closed.id, { ana: [6_000, 2_000], me: [1_000] })
    await expense(closesToday.id, { ana: [1_500], me: [] })
    await expense(paid.id, { ana: [7_000], me: [50_000] })

    // Os cofrinhos de antes: dois na Conta A (um é o float da fatura), um ativo e um arquivado
    // na Conta B, e um migrado sem conta.
    await prisma.$executeRaw`
      INSERT INTO "SavingsBox"
        ("id", "userId", "name", "accountId", "amountCents", "updatedOn", "invoiceId", "archivedAt")
      VALUES
        (gen_random_uuid()::text, ${userId}, 'Reserva', ${contaA.id}, 50000, '2026-12-01', NULL, NULL),
        (gen_random_uuid()::text, ${userId}, 'Float Cartão A', ${contaA.id}, 20000, '2026-12-10', ${withBox.id}, NULL),
        (gen_random_uuid()::text, ${userId}, 'Viagem', ${contaB.id}, 30000, '2026-12-05', NULL, NULL),
        (gen_random_uuid()::text, ${userId}, 'Antigo', ${contaB.id}, 1000, '2026-11-01', NULL, now()),
        (gen_random_uuid()::text, ${userId}, 'Migrado', NULL, 5000, '2026-11-20', NULL, NULL)`

    return { userId, contaA, contaB, withBox, noBox, closed, closesToday, paid }
  }

  // "No cofrinho" antes, pela fórmula antiga: todas as quitações da fatura não paga (de gastos
  // não removidos, "Eu" também) + o cofrinho ativo ligado a ela.
  async function savedBefore() {
    const { rows } = await run(`
      SELECT i."id",
        COALESCE((SELECT SUM(s."amountCents") FROM "Settlement" s
          JOIN "Share" sh ON sh."id" = s."shareId"
          JOIN "Installment" ins ON ins."id" = sh."installmentId"
          JOIN "Transaction" t ON t."id" = ins."transactionId"
          WHERE ins."invoiceId" = i."id" AND t."deletedAt" IS NULL), 0)
        + COALESCE((SELECT b."amountCents" FROM "SavingsBox" b
          WHERE b."invoiceId" = i."id" AND b."archivedAt" IS NULL), 0) AS "savedCents"
      FROM "Invoice" i WHERE i."paidAt" IS NULL`)
    return new Map(rows.map((row: { id: string; savedCents: string }) => [row.id, +row.savedCents]))
  }

  async function savedAfter(invoiceId: string) {
    const part = await prisma.savingsPart.findFirst({ where: { invoiceId, archivedAt: null } })
    const advances = await prisma.invoiceAdvance.aggregate({
      where: { invoiceId },
      _sum: { amountCents: true },
    })
    return (part?.amountCents ?? 0) + (advances._sum.amountCents ?? 0)
  }

  const destinations = async (invoiceId: string) =>
    (
      await prisma.settlement.findMany({
        where: { share: { installment: { invoiceId } } },
        select: { amountCents: true, destination: true, share: { select: { person: true } } },
        orderBy: { amountCents: 'asc' },
      })
    ).map((s) => [s.share.person.name, s.amountCents, s.destination])

  it('uma caixinha por conta, com os cofrinhos como partes e o float das quitações', async () => {
    const { userId, contaA, contaB, withBox, noBox, closed, closesToday, paid } = await oldState()
    const before = await savedBefore()

    await run(copySql('20261215120000_caixinhas'))

    const boxes = await prisma.savingsBox.findMany({
      where: { userId },
      include: { parts: { orderBy: { name: 'asc' } } },
      orderBy: [{ archivedAt: { sort: 'desc', nulls: 'first' } }, { name: 'asc' }],
    })
    const view = boxes.map((box) => ({
      name: box.name,
      accountId: box.accountId,
      amountCents: box.amountCents,
      updatedOn: box.updatedOn.toISOString().slice(0, 10),
      archived: box.archivedAt !== null,
      parts: box.parts.map((p) => [p.name, p.amountCents, p.invoiceId, p.archivedAt !== null]),
    }))
    expect(view).toEqual(
      expect.arrayContaining([
        // Conta A: saldo = soma dos cofrinhos; a parte de float soma as quitações da Ana (10.000)
        // e do "Eu" (5.000), e o saldo não muda. É a de atualização mais recente, então recebe o float novo.
        {
          name: 'Caixinha',
          accountId: contaA.id,
          amountCents: 70_000,
          updatedOn: '2026-12-10',
          archived: false,
          parts: [
            ['Float Cartão A', 35_000, withBox.id, false],
            [`Float Cartão A · vence ${ddmm(noBox.dueDate)}`, 7_000, noBox.id, false],
            ['Reserva', 50_000, null, false],
          ],
        },
        {
          name: 'Caixinha',
          accountId: contaB.id,
          amountCents: 30_000,
          updatedOn: '2026-12-05',
          archived: false,
          parts: [['Viagem', 30_000, null, false]],
        },
        {
          name: 'Caixinha',
          accountId: contaB.id,
          amountCents: 1_000,
          updatedOn: '2026-11-01',
          archived: true,
          parts: [['Antigo', 1_000, null, true]],
        },
        {
          name: 'Sem conta',
          accountId: null,
          amountCents: 5_000,
          updatedOn: '2026-11-20',
          archived: false,
          parts: [['Migrado', 5_000, null, false]],
        },
      ]),
    )
    expect(view).toHaveLength(4)

    // Fatura fechada e não paga: cada quitação vira um adiantamento.
    const advances = await prisma.invoiceAdvance.findMany({
      where: { invoiceId: closed.id },
      include: { settlement: true },
      orderBy: { amountCents: 'asc' },
    })
    expect(advances.map((a) => [a.userId, a.amountCents, a.settlement?.amountCents])).toEqual([
      [userId, 1_000, 1_000],
      [userId, 2_000, 2_000],
      [userId, 6_000, 6_000],
    ])
    expect(await prisma.invoiceAdvance.count({ where: { invoiceId: closesToday.id } })).toBe(1)
    expect(await prisma.invoiceAdvance.count()).toBe(4)

    expect(await destinations(withBox.id)).toEqual([
      ['Eu', 5_000, 'FLOAT'],
      ['Ana', 10_000, 'FLOAT'],
    ])
    expect(await destinations(noBox.id)).toEqual([
      ['Ana', 3_000, 'FLOAT'],
      ['Ana', 4_000, 'FLOAT'],
    ])
    expect(await destinations(closed.id)).toEqual([
      ['Eu', 1_000, 'ADVANCE'],
      ['Ana', 2_000, 'ADVANCE'],
      ['Ana', 6_000, 'ADVANCE'],
    ])
    expect(await destinations(closesToday.id)).toEqual([['Ana', 1_500, 'ADVANCE']])
    expect(await destinations(paid.id)).toEqual([
      ['Ana', 7_000, 'NONE'],
      ['Eu', 50_000, 'NONE'],
    ])

    // Cada quitação guardada no float aponta para a parte da sua fatura; as outras, para nenhuma.
    const settlements = await prisma.settlement.findMany({
      include: { share: { include: { installment: true } }, floatPart: true },
    })
    for (const s of settlements) {
      expect(s.floatPart?.invoiceId ?? null).toBe(
        s.destination === 'FLOAT' ? s.share.installment.invoiceId : null,
      )
    }

    // O "no cofrinho" das faturas não pagas não mudou (parte de float + adiantamentos).
    expect(before.size).toBe(4)
    for (const [invoiceId, savedCents] of before) {
      expect(await savedAfter(invoiceId)).toBe(savedCents)
    }
  })

  it('sem caixinha ativa, o float das quitações cria uma caixinha "Sem conta" com saldo 0', async () => {
    const user = await createTestUser(prisma, {
      email: 'semcaixinha@example.com',
      password: 'senha-fake-123',
    })
    const ana = await prisma.person.create({ data: { userId: user.id, name: 'Ana' } })
    const card = await prisma.card.create({
      data: {
        userId: user.id,
        name: 'Cartão Platinum Internacional Premium Black',
        closingDay: 1,
        dueDay: 8,
      },
    })
    const invoice = await prisma.invoice.create({
      data: {
        userId: user.id,
        cardId: card.id,
        closingDate: new Date(shift(today, 10)),
        dueDate: new Date(shift(today, 17)),
      },
    })
    await prisma.transaction.create({
      data: {
        userId: user.id,
        kind: 'CARD_EXPENSE',
        description: 'Compra fictícia',
        totalCents: 2_000,
        purchaseDate: new Date(today),
        cardId: card.id,
        installments: {
          create: {
            number: 1,
            amountCents: 2_000,
            dueDate: new Date(today),
            invoiceId: invoice.id,
            shares: {
              create: {
                personId: ana.id,
                amountCents: 2_000,
                settlements: { create: { amountCents: 2_000, paidOn: new Date(today) } },
              },
            },
          },
        },
      },
    })

    await run(copySql('20261215120000_caixinhas'))

    const boxes = await prisma.savingsBox.findMany({ include: { parts: true } })
    expect(boxes).toHaveLength(1)
    expect(boxes[0]).toMatchObject({ name: 'Sem conta', accountId: null, amountCents: 0 })
    expect(boxes[0]!.parts).toMatchObject([
      {
        name: `Float Cartão Platinum Inte · vence ${ddmm(invoice.dueDate)}`,
        amountCents: 2_000,
        invoiceId: invoice.id,
      },
    ])
  })

  it('o desfazer continua funcionando com as entradas antigas do histórico', async () => {
    const user = await createTestUser(prisma, {
      email: 'historico@example.com',
      password: 'senha-fake-123',
    })
    const userId = user.id
    const me = await prisma.person.create({ data: { userId, name: 'Eu', isSelf: true } })
    const card = await prisma.card.create({
      data: { userId, name: 'Cartão A', closingDay: 1, dueDay: 8 },
    })
    const invoice = await prisma.invoice.create({
      data: {
        userId,
        cardId: card.id,
        closingDate: new Date(shift(today, -20)),
        dueDate: new Date(shift(today, -13)),
        status: 'PAID',
        paidAt: new Date(shift(today, -13)),
      },
    })
    const transaction = await prisma.transaction.create({
      data: {
        userId,
        kind: 'CARD_EXPENSE',
        description: 'Compra fictícia',
        totalCents: 3_000,
        purchaseDate: new Date(shift(today, -25)),
        cardId: card.id,
        installments: {
          create: {
            number: 1,
            amountCents: 3_000,
            dueDate: invoice.dueDate,
            invoiceId: invoice.id,
            shares: { create: { personId: me.id, amountCents: 3_000 } },
          },
        },
      },
      include: { installments: { include: { shares: true } } },
    })
    const paidSettlement = await prisma.settlement.create({
      data: {
        shareId: transaction.installments[0]!.shares[0]!.id,
        amountCents: 3_000,
        paidOn: invoice.dueDate,
        note: 'Fatura paga',
      },
    })
    // Os cofrinhos de antes: o do float da fatura (arquivado pelo pagamento) e um solto.
    const [floatBox] = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "SavingsBox" ("id", "userId", "name", "amountCents", "updatedOn", "invoiceId", "archivedAt")
      VALUES (gen_random_uuid()::text, ${userId}, 'Float Cartão A', 0, '2026-12-01', ${invoice.id}, now())
      RETURNING "id"`
    const [looseBox] = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "SavingsBox" ("id", "userId", "name", "amountCents", "updatedOn")
      VALUES (gen_random_uuid()::text, ${userId}, 'Reserva', 9000, '2026-12-02')
      RETURNING "id"`
    // O histórico do PR #20: pagar a fatura (com o cofrinho do float), criar e alterar cofrinho.
    const at = (minutes: number) => new Date(Date.now() - (10 - minutes) * 60_000)
    await prisma.auditLog.createMany({
      data: [
        {
          userId,
          source: 'APP',
          entityType: 'Invoice',
          entityId: invoice.id,
          action: 'update',
          payload: {
            settlementIds: [paidSettlement.id],
            savingsBox: {
              id: floatBox!.id,
              amountCents: 3_000,
              updatedOn: '2026-11-30',
              archivedAt: null,
            },
          },
          createdAt: at(1),
        },
        {
          userId,
          source: 'APP',
          entityType: 'SavingsBox',
          entityId: looseBox!.id,
          action: 'create',
          createdAt: at(2),
        },
        {
          userId,
          source: 'APP',
          entityType: 'SavingsBox',
          entityId: looseBox!.id,
          action: 'update',
          payload: {
            name: 'Reserva',
            accountId: null,
            amountCents: 8000,
            updatedOn: '2026-12-01',
            note: null,
            archivedAt: null,
          },
          createdAt: at(3),
        },
      ],
    })

    await run(copySql('20261215120000_caixinhas'))

    // As ações dos cofrinhos antigos já não podem ser desfeitas; o pagamento ainda pode.
    expect(await undoLast(prisma, userId)).toMatchObject({ entityType: 'Invoice' })
    expect(await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).toMatchObject({
      status: 'OPEN',
      paidAt: null,
    })
    expect(await prisma.settlement.count()).toBe(0)
    expect(await prisma.$transaction((tx) => lastUndoable(tx, userId))).toBeNull()
  })
})

function ddmm(date: Date) {
  const text = date.toISOString().slice(0, 10)
  return `${text.slice(8, 10)}/${text.slice(5, 7)}`
}
