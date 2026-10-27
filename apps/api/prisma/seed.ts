import { z } from 'zod'
import { AccountKind } from '../src/generated/prisma/enums.js'
import { hashPassword } from '../src/core/auth/password.js'
import { loadEnv } from '../src/core/config/env.js'
import { createPrismaClient } from '../src/core/db/prisma.js'

// Seed com dados FICTÍCIOS (passo 1.5). E-mail e senha vêm do .env, nunca do código.
const seedEnvSchema = z.object({
  SEED_USER_EMAIL: z.email(),
  SEED_USER_PASSWORD: z.string().min(8),
})

const parsed = seedEnvSchema.safeParse(process.env)
if (!parsed.success) {
  throw new Error(`Variáveis do seed inválidas:\n${z.prettifyError(parsed.error)}`)
}
const seedEnv = parsed.data

const accounts = [
  { name: 'Conta Banco', kind: AccountKind.CHECKING },
  { name: 'Dinheiro', kind: AccountKind.WALLET },
]

const cards = [
  { name: 'BB', aliases: ['bb', 'banco do brasil'], closingDay: 3, dueDay: 10 },
  { name: 'Nubank', aliases: ['nubank', 'nu', 'roxinho'], closingDay: 25, dueDay: 2 },
]

const people = [
  { name: 'Eu', aliases: ['eu', 'mim'], isSelf: true },
  { name: 'Ana', aliases: ['ana'], isSelf: false },
]

const prisma = createPrismaClient(loadEnv().DATABASE_URL)

async function main() {
  const email = seedEnv.SEED_USER_EMAIL.toLowerCase()
  const passwordHash = await hashPassword(seedEnv.SEED_USER_PASSWORD)

  // upsert em tudo: rodar o seed de novo não duplica nada.
  const user = await prisma.user.upsert({
    where: { email },
    update: { passwordHash },
    create: { email, name: 'Usuário Demo', passwordHash },
  })

  for (const account of accounts) {
    await prisma.account.upsert({
      where: { userId_name: { userId: user.id, name: account.name } },
      update: account,
      create: { ...account, userId: user.id },
    })
  }

  for (const card of cards) {
    await prisma.card.upsert({
      where: { userId_name: { userId: user.id, name: card.name } },
      update: card,
      create: { ...card, userId: user.id },
    })
  }

  for (const person of people) {
    await prisma.person.upsert({
      where: { userId_name: { userId: user.id, name: person.name } },
      update: person,
      create: { ...person, userId: user.id },
    })
  }

  console.log(
    `Seed ok: ${email}, ${accounts.length} contas, ${cards.length} cartões, ${people.length} pessoas`,
  )
}

try {
  await main()
} finally {
  await prisma.$disconnect()
}
