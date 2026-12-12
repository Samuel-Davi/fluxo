import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Prisma } from '../src/generated/prisma/client.js'
import { createPrismaClient } from '../src/core/db/prisma.js'
import { allocateInvoice } from '../src/modules/finance/domain/allocation.js'
import { splitInstallments } from '../src/modules/finance/domain/installments.js'
import { assertBenchDatabase } from './bench-database.js'

// Carga de volume para medir consultas (ADR 0013). Dados FICTÍCIOS: nomes inventados,
// e-mail de domínio reservado e estabelecimentos fictícios. Roda só no banco fluxo_bench.
// Uso: DATABASE_URL=postgresql://fluxo:fluxo@localhost:5431/fluxo_bench pnpm bench:seed
const TRANSACTIONS = 10_000
const CHUNK = 2000
const BENCH_EMAIL = 'carga@example.com'
const SEED = 20261212

const databaseUrl = assertBenchDatabase(z.url().parse(process.env['DATABASE_URL']))
const prisma = createPrismaClient(databaseUrl)

// Gerador pseudoaleatório com semente: a mesma carga sai sempre igual.
function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const DAY = 86_400_000
const START = Date.UTC(2025, 0, 1)
const CARDS = [
  { name: 'BB', closingDay: 3, dueDay: 10, aliases: ['bb'] },
  { name: 'Nubank', closingDay: 25, dueDay: 2, aliases: ['nubank'] },
  { name: 'PicPay', closingDay: 15, dueDay: 22, aliases: ['picpay'] },
]
const PEOPLE = [
  { name: 'Eu', isSelf: true },
  { name: 'Ana', isSelf: false },
  { name: 'Bruno', isSelf: false },
  { name: 'Carla', isSelf: false },
]
const MERCHANTS = ['Mercado Azul', 'Padaria Sol', 'Livraria Norte', 'Posto Rio', 'Loja Exemplo']

async function insertInChunks<T>(rows: T[], insert: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += CHUNK) await insert(rows.slice(i, i + CHUNK))
}

async function main() {
  const next = random(SEED)
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1))

  // Recomeça do zero: apagar o usuário de carga leva junto tudo que é dele (cascata).
  await prisma.user.deleteMany({ where: { email: BENCH_EMAIL } })
  const user = await prisma.user.create({
    // Sem login: o hash não é de senha de verdade, ninguém entra nesta conta.
    data: { email: BENCH_EMAIL, name: 'Carga de teste', passwordHash: 'sem-login' },
  })
  const cards = []
  for (const card of CARDS) {
    cards.push(await prisma.card.create({ data: { ...card, userId: user.id } }))
  }
  const people = []
  for (const person of PEOPLE) {
    people.push(await prisma.person.create({ data: { ...person, userId: user.id } }))
  }

  // Uma fatura por (cartão, vencimento), como no banco.
  const invoiceIds = new Map<string, string>()
  const invoices: Prisma.InvoiceCreateManyInput[] = []
  const transactions: Prisma.TransactionCreateManyInput[] = []
  const installments: Prisma.InstallmentCreateManyInput[] = []
  const shares: Prisma.ShareCreateManyInput[] = []
  const settlements: Prisma.SettlementCreateManyInput[] = []

  for (let t = 0; t < TRANSACTIONS; t++) {
    const card = cards[int(0, cards.length - 1)]!
    const purchaseDate = new Date(START + int(0, 729) * DAY).toISOString().slice(0, 10)
    const count = next() < 0.5 ? 1 : int(2, 12)
    const totalCents = int(1500, 900_000)
    const transactionId = randomUUID()
    // Quem divide esta compra: 1 a 3 pessoas (uma delas pode ser "Eu").
    const sharing = [...people].sort(() => next() - 0.5).slice(0, int(1, 3))

    transactions.push({
      id: transactionId,
      userId: user.id,
      kind: 'CARD_EXPENSE',
      description: `Compra fictícia ${t + 1}`,
      merchant: MERCHANTS[int(0, MERCHANTS.length - 1)]!,
      totalCents,
      purchaseDate: new Date(purchaseDate),
      cardId: card.id,
      installmentCount: count,
    })

    const amounts = splitInstallments(totalCents, count)
    amounts.forEach((amountCents, index) => {
      const { closingDate, dueDate } = allocateInvoice(
        purchaseDate,
        card.closingDay,
        card.dueDay,
        index,
      )
      const key = `${card.id}|${dueDate}`
      let invoiceId = invoiceIds.get(key)
      if (!invoiceId) {
        invoiceId = randomUUID()
        invoiceIds.set(key, invoiceId)
        invoices.push({
          id: invoiceId,
          userId: user.id,
          cardId: card.id,
          closingDate: new Date(closingDate),
          dueDate: new Date(dueDate),
        })
      }
      const installmentId = randomUUID()
      installments.push({
        id: installmentId,
        transactionId,
        number: index + 1,
        amountCents,
        dueDate: new Date(dueDate),
        invoiceId,
      })
      const parts = splitInstallments(amountCents, sharing.length)
      sharing.forEach((person, j) => {
        const shareId = randomUUID()
        const amount = parts[j]!
        shares.push({ id: shareId, installmentId, personId: person.id, amountCents: amount })
        // Um em cada cinco pedaços já foi pago pela metade (quitação parcial).
        if (next() < 0.2) {
          settlements.push({
            shareId,
            amountCents: Math.floor(amount / 2),
            paidOn: new Date(purchaseDate),
          })
        }
      })
    })
  }

  await insertInChunks(invoices, (rows) => prisma.invoice.createMany({ data: rows }))
  await insertInChunks(transactions, (rows) => prisma.transaction.createMany({ data: rows }))
  await insertInChunks(installments, (rows) => prisma.installment.createMany({ data: rows }))
  await insertInChunks(shares, (rows) => prisma.share.createMany({ data: rows }))
  await insertInChunks(settlements, (rows) => prisma.settlement.createMany({ data: rows }))
  await prisma.$executeRawUnsafe('ANALYZE')

  console.log(
    `Carga pronta em ${new URL(databaseUrl).pathname.slice(1)}: ${transactions.length} gastos, ` +
      `${installments.length} parcelas, ${shares.length} partes, ${settlements.length} quitações, ` +
      `${invoices.length} faturas.`,
  )
}

try {
  await main()
} finally {
  await prisma.$disconnect()
}
