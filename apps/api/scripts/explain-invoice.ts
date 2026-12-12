import { PrismaPg } from '@prisma/adapter-pg'
import pg from 'pg'
import { z } from 'zod'
import { PrismaClient } from '../src/generated/prisma/client.js'
import { getInvoice, listInvoices } from '../src/modules/finance/invoices/invoices.repository.js'
import { assertBenchDatabase } from './bench-database.js'

// Mede as consultas do resumo da fatura (ADR 0013) no banco fluxo_bench:
// tempo de parede de GET /api/invoices e GET /api/invoices/:id (mediana) e EXPLAIN ANALYZE
// de cada SQL que o Prisma emite nessas chamadas (mediana do "Execution Time").
// Uso: DATABASE_URL=postgresql://fluxo:fluxo@localhost:5431/fluxo_bench pnpm bench:explain
const REPS = 7
const USER_EMAIL = 'carga@example.com'

const databaseUrl = assertBenchDatabase(z.url().parse(process.env['DATABASE_URL']))
const captured: { query: string; params: string }[] = []
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
  log: [{ emit: 'event', level: 'query' }],
})
prisma.$on('query', (event) => captured.push({ query: event.query, params: event.params }))

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]!
}
const fmt = (ms: number) => ms.toFixed(2).padStart(9)

async function timed(fn: () => Promise<unknown>) {
  const start = performance.now()
  await fn()
  return performance.now() - start
}

async function main() {
  const user = await prisma.user.findUniqueOrThrow({ where: { email: USER_EMAIL } })
  // A fatura com mais parcelas: é o pior caso do resumo.
  const [biggest] = await prisma.installment.groupBy({
    by: ['invoiceId'],
    where: { invoiceId: { not: null } },
    _count: { _all: true },
    orderBy: { _count: { invoiceId: 'desc' } },
    take: 1,
  })
  const invoiceId = biggest!.invoiceId!
  const items = biggest!._count._all
  const counts = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    'SELECT count(*)::bigint AS n FROM "Installment"',
  )
  console.log(`Banco: ${new URL(databaseUrl).pathname.slice(1)} · parcelas: ${counts[0]!.n}`)
  console.log(`Fatura com mais parcelas: ${items} parcelas (id ${invoiceId})`)

  const explainClient = new pg.Client({ connectionString: databaseUrl })
  await explainClient.connect()

  const card = await prisma.card.findFirstOrThrow({ where: { userId: user.id, name: 'BB' } })
  const scenarios = [
    {
      name: 'GET /api/invoices (lista, todos os cartões)',
      run: () => listInvoices(prisma, user.id),
    },
    {
      name: 'GET /api/invoices?cardId=BB (lista de um cartão)',
      run: () => listInvoices(prisma, user.id, card.id),
    },
    {
      name: 'GET /api/invoices/:id (resumo)',
      run: () => getInvoice(prisma, user.id, invoiceId),
    },
  ]

  for (const scenario of scenarios) {
    console.log(`\n${scenario.name}`)
    try {
      await scenario.run() // aquecimento: deixa o cache do Postgres e do Prisma prontos
    } catch (error) {
      const [first] = (error as Error).message.split('\n').filter(Boolean)
      console.log(`  FALHOU: ${first ?? (error as Error).name}`)
      continue
    }

    const wall: number[] = []
    const statements = new Map<string, number[]>()
    for (let rep = 0; rep < REPS; rep++) {
      captured.length = 0
      wall.push(await timed(scenario.run))
      for (const { query, params } of captured) {
        const values = JSON.parse(params) as unknown[]
        const result = await explainClient.query<{ 'QUERY PLAN': { 'Execution Time': number }[] }>(
          `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query}`,
          values,
        )
        const plan = result.rows[0]!['QUERY PLAN'][0]!
        statements.set(query, [...(statements.get(query) ?? []), plan['Execution Time']])
        if (process.env['PLANS'] && rep === 0) {
          const text = await explainClient.query<{ 'QUERY PLAN': string }>(
            `EXPLAIN (ANALYZE, BUFFERS) ${query}`,
            values,
          )
          console.log(`\n-- plano: ${query.replace(/\s+/g, ' ').slice(0, 60)}`)
          for (const row of text.rows) console.log(`   ${row['QUERY PLAN']}`)
        }
      }
    }

    console.log(`  tempo de parede (mediana de ${REPS}): ${fmt(median(wall))} ms`)
    let total = 0
    for (const [query, exec] of statements) {
      const ms = median(exec)
      total += ms
      console.log(`  ${fmt(ms)} ms  ${query.replace(/\s+/g, ' ').slice(0, 110)}`)
    }
    console.log(`  ${fmt(total)} ms  soma das consultas do Prisma (mediana por consulta)`)
  }

  await explainClient.end()
}

try {
  await main()
} finally {
  await prisma.$disconnect()
}
