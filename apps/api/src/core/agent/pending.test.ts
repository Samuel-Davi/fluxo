import { createExpenseInput } from '@fluxo/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { today } from '../../modules/finance/refs.js'
import { createExpenseIn } from '../../modules/finance/transactions/expenses.repository.js'
import { authAs } from '../../test/auth.js'
import { useFinanceApp } from '../../test/app.js'
import {
  cancelPending,
  confirmPending,
  PENDING_TTL_MS,
  runTool,
  type AgentDeps,
} from './pending.js'
import { createRegistry, type ReadTool, type WriteTool } from './registry.js'

const ctx = useFinanceApp()

type Args = { description: string; amountCents: number }
const input = z.object({ description: z.string().min(1), amountCents: z.int().positive() })

// Ferramenta de teste que grava um gasto de verdade no cartão fictício.
const addExpense: WriteTool<Args, Args & { cardId: string }> = {
  kind: 'write',
  name: 'add_expense',
  description: 'lança um gasto',
  input,
  async propose({ tx, userId }, args) {
    const card = await tx.card.findFirstOrThrow({ where: { userId } })
    return {
      payload: { ...args, cardId: card.id },
      summary: `Lançar ${args.description}. Confirma?`,
    }
  },
  async execute({ tx, userId }, { amountCents, ...payload }) {
    const data = createExpenseInput.parse({ ...payload, totalCents: amountCents })
    await createExpenseIn(tx, userId, data)
    return 'Gasto lançado.'
  },
}

const ask: WriteTool<Record<string, never>, never> = {
  kind: 'write',
  name: 'ask',
  description: 'sempre tem dúvida',
  input: z.object({}),
  propose: () =>
    Promise.resolve({
      question: 'Em qual cartão?',
      options: [{ label: 'Fictício', tool: 'add_expense', args: {} }],
    }),
  execute: () => Promise.reject(new Error('nunca')),
}

const whoAmI: ReadTool<Record<string, never>> = {
  kind: 'read',
  name: 'who_am_i',
  description: 'lê sem confirmar',
  input: z.object({}),
  run: ({ userId, today }) => Promise.resolve(`${userId} em ${today}`),
}

let clock: Date
let deps: AgentDeps
beforeEach(() => {
  clock = new Date('2026-12-14T12:00:00Z')
  deps = {
    prisma: ctx.app.prisma,
    tools: createRegistry([addExpense, ask, whoAmI]),
    today,
    now: () => clock,
  }
})

const expenses = () => ctx.app.prisma.transaction.count()
const status = async (id: string) =>
  (await ctx.app.prisma.pendingAction.findUniqueOrThrow({ where: { id } })).status
const later = (ms: number) => (clock = new Date(clock.getTime() + ms))

async function propose(description = 'Uber fictício') {
  const call = { tool: 'add_expense', args: { description, amountCents: 1098 } }
  const result = await runTool(deps, ctx.me.user.id, call, 'rules')
  if (result.status !== 'pending') throw new Error(result.status)
  return result
}

describe('runTool', () => {
  it('propõe sem gravar e guarda quem interpretou', async () => {
    const pending = await propose()

    expect(pending.message).toBe('Lançar Uber fictício. Confirma?')
    expect(pending.expiresAt).toEqual(new Date(clock.getTime() + PENDING_TTL_MS))
    expect(await expenses()).toBe(0)
    const row = await ctx.app.prisma.pendingAction.findUniqueOrThrow({ where: { id: pending.id } })
    expect(row).toMatchObject({ toolName: 'add_expense', status: 'PENDING' })
    expect(row.payload).toMatchObject({ interpreter: 'rules' })
  })

  it('responde a leitura direto, sem pendência', async () => {
    const result = await runTool(deps, ctx.me.user.id, { tool: 'who_am_i', args: {} }, 'rules')

    expect(result).toMatchObject({ status: 'answer' })
    expect(await ctx.app.prisma.pendingAction.count()).toBe(0)
  })

  it('devolve a pergunta e mantém a proposta que já existia', async () => {
    const first = await propose()

    const result = await runTool(deps, ctx.me.user.id, { tool: 'ask', args: {} }, 'rules')

    expect(result).toMatchObject({ status: 'clarify', message: 'Em qual cartão?' })
    expect(await status(first.id)).toBe('PENDING')
  })

  it('uma proposta nova cancela a anterior', async () => {
    const first = await propose()
    const second = await propose('Outro')

    expect(await status(first.id)).toBe('CANCELED')
    expect(await status(second.id)).toBe('PENDING')
  })

  it('a proposta de um usuário não cancela a de outro', async () => {
    const mine = await propose()
    const other = await authAs(ctx.app, 'b@example.com')
    await ctx.app.prisma.card.create({
      data: { userId: other.user.id, name: 'Outro Fictício', closingDay: 3, dueDay: 10 },
    })

    const call = { tool: 'add_expense', args: { description: 'Dele', amountCents: 1 } }
    await runTool(deps, other.user.id, call, 'rules')

    expect(await status(mine.id)).toBe('PENDING')
  })

  it.each([
    ['UNKNOWN_TOOL', 404, { tool: 'apagar_tudo', args: {} }],
    ['INVALID_ARGS', 400, { tool: 'add_expense', args: { description: 'x', amountCents: -1 } }],
    ['INVALID_ARGS', 400, { tool: 'add_expense', args: null }],
  ])('recusa com %s', async (code, statusCode, call) => {
    await expect(runTool(deps, ctx.me.user.id, call, 'client')).rejects.toMatchObject({
      code,
      statusCode,
    })
  })
})

describe('confirmPending', () => {
  it('grava o gasto e marca como confirmada', async () => {
    const { id } = await propose()

    const result = await confirmPending(deps, ctx.me.user.id, id)

    expect(result).toEqual({ message: 'Gasto lançado.' })
    expect(await expenses()).toBe(1)
    expect(await status(id)).toBe('CONFIRMED')
  })

  it('grava uma vez só com duas chamadas juntas, e as duas recebem a resposta', async () => {
    const { id } = await propose()

    const results = await Promise.all([
      confirmPending(deps, ctx.me.user.id, id),
      confirmPending(deps, ctx.me.user.id, id),
    ])

    expect(results).toEqual([{ message: 'Gasto lançado.' }, { message: 'Gasto lançado.' }])
    expect(await expenses()).toBe(1)
  })

  it('não grava depois de expirar', async () => {
    const { id } = await propose()
    later(PENDING_TTL_MS)

    await expect(confirmPending(deps, ctx.me.user.id, id)).rejects.toMatchObject({
      code: 'PENDING_EXPIRED',
      statusCode: 409,
    })
    expect(await expenses()).toBe(0)
    expect(await status(id)).toBe('EXPIRED')
    await expect(confirmPending(deps, ctx.me.user.id, id)).rejects.toMatchObject({
      code: 'PENDING_EXPIRED',
    })
  })

  it('não grava uma cancelada', async () => {
    const { id } = await propose()
    await cancelPending(deps, ctx.me.user.id, id)

    await expect(confirmPending(deps, ctx.me.user.id, id)).rejects.toMatchObject({
      code: 'PENDING_CANCELED',
      statusCode: 409,
    })
    expect(await expenses()).toBe(0)
  })

  it('não deixa outro usuário confirmar nem cancelar', async () => {
    const { id } = await propose()
    const other = await authAs(ctx.app, 'b@example.com')
    const notFound = { code: 'PENDING_NOT_FOUND', statusCode: 404 }

    await expect(confirmPending(deps, other.user.id, id)).rejects.toMatchObject(notFound)
    await expect(cancelPending(deps, other.user.id, id)).rejects.toMatchObject(notFound)
    expect(await status(id)).toBe('PENDING')
    expect(await expenses()).toBe(0)
  })

  it('não grava se o cartão foi arquivado entre propor e confirmar', async () => {
    const { id } = await propose()
    await ctx.app.prisma.card.updateMany({ data: { archivedAt: new Date() } })

    await expect(confirmPending(deps, ctx.me.user.id, id)).rejects.toMatchObject({
      statusCode: 404,
    })
    expect(await expenses()).toBe(0)
    expect(await status(id)).toBe('PENDING')
  })
})

describe('cancelPending', () => {
  it('descarta, e repetir não é erro', async () => {
    const { id } = await propose()

    await expect(cancelPending(deps, ctx.me.user.id, id)).resolves.toEqual({
      message: 'Cancelado.',
    })
    await expect(cancelPending(deps, ctx.me.user.id, id)).resolves.toEqual({
      message: 'Cancelado.',
    })
    expect(await status(id)).toBe('CANCELED')
  })

  it('avisa que já foi gravado em vez de dizer que cancelou', async () => {
    const { id } = await propose()
    await confirmPending(deps, ctx.me.user.id, id)

    await expect(cancelPending(deps, ctx.me.user.id, id)).rejects.toMatchObject({
      code: 'PENDING_CONFIRMED',
      statusCode: 409,
    })
  })
})

describe('createRegistry', () => {
  it('recusa duas ferramentas com o mesmo nome', () => {
    expect(() => createRegistry([whoAmI, whoAmI])).toThrow('who_am_i')
  })
})
