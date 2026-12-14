/**
 * A confirmação é do backend: uma escrita só acontece a partir de uma pendência guardada no banco,
 * do próprio usuário, dentro da validade. Nada depende de o interpretador "lembrar" o que propôs.
 */
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js'
import { inUserTransaction, type Tx } from '../db/transaction.js'
import { AppError } from '../errors/app-error.js'
import type { ToolOption, ToolRegistry } from './registry.js'

export type AgentDeps = {
  prisma: PrismaClient
  tools: ToolRegistry
  today: (tx: Tx, userId: string) => Promise<string>
  now?: () => Date
}

export type ToolCall = { tool: string; args: unknown }

export type ToolResult =
  | { status: 'answer'; message: string }
  | { status: 'pending'; id: string; message: string; expiresAt: Date }
  | { status: 'clarify'; message: string; options: ToolOption[] }

export const PENDING_TTL_MS = 2 * 60_000

/** O que vai em `PendingAction.payload`. `result` guarda a resposta, para repetir a confirmação. */
type Stored = { interpreter: string; data: unknown; result?: string }

const json = (value: Stored) => value as Prisma.InputJsonValue
const timeOf = (deps: AgentDeps) => deps.now?.() ?? new Date()

const expired = () => new AppError(409, 'PENDING_EXPIRED', 'O pedido expirou. Repita o comando.')

function findTool(deps: AgentDeps, name: string) {
  const tool = deps.tools.get(name)
  if (!tool) throw new AppError(404, 'UNKNOWN_TOOL', 'Não sei fazer isso.')
  return tool
}

async function findPending(tx: Tx, userId: string, id: string) {
  const pending = await tx.pendingAction.findFirst({ where: { id, userId } })
  if (!pending) throw new AppError(404, 'PENDING_NOT_FOUND', 'Não há nada para confirmar.')
  return pending
}

/** Leitura responde na hora; escrita vira uma pendência que substitui a anterior. */
export async function runTool(
  deps: AgentDeps,
  userId: string,
  call: ToolCall,
  interpreter: string,
): Promise<ToolResult> {
  const tool = findTool(deps, call.tool)
  const args = tool.input.safeParse(call.args)
  if (!args.success) {
    throw new AppError(400, 'INVALID_ARGS', 'Faltou alguma informação no pedido.')
  }

  return inUserTransaction(deps.prisma, userId, async (tx) => {
    const ctx = { tx, userId, today: await deps.today(tx, userId) }
    if (tool.kind === 'read') {
      return { status: 'answer', message: await tool.run(ctx, args.data) }
    }

    const proposal = await tool.propose(ctx, args.data)
    if ('question' in proposal) {
      return { status: 'clarify', message: proposal.question, options: proposal.options }
    }

    const now = timeOf(deps)
    await tx.pendingAction.updateMany({
      where: { userId, status: 'PENDING' },
      data: { status: 'CANCELED', resolvedAt: now },
    })
    const pending = await tx.pendingAction.create({
      data: {
        userId,
        toolName: tool.name,
        payload: json({ interpreter, data: proposal.payload }),
        spokenSummary: proposal.summary,
        expiresAt: new Date(now.getTime() + PENDING_TTL_MS),
        createdAt: now,
      },
    })
    const { id, expiresAt } = pending
    return { status: 'pending', id, message: proposal.summary, expiresAt }
  })
}

/** Grava uma vez só. Repetir devolve a mesma resposta, para o cliente poder tentar de novo. */
export async function confirmPending(
  deps: AgentDeps,
  userId: string,
  id: string,
): Promise<{ message: string }> {
  const message = await inUserTransaction(deps.prisma, userId, async (tx) => {
    const pending = await findPending(tx, userId, id)
    const stored = pending.payload as Stored
    if (pending.status === 'CONFIRMED') return stored.result!
    if (pending.status === 'CANCELED') {
      throw new AppError(409, 'PENDING_CANCELED', 'Esse pedido foi cancelado.')
    }

    const now = timeOf(deps)
    // Sem `throw` aqui dentro: ele desfaria a marcação de expirada.
    if (pending.status === 'EXPIRED' || pending.expiresAt <= now) {
      await tx.pendingAction.update({ where: { id }, data: { status: 'EXPIRED' } })
      return null
    }

    const tool = findTool(deps, pending.toolName)
    if (tool.kind !== 'write') throw new Error(`${tool.name} não grava nada`)
    const ctx = { tx, userId, today: await deps.today(tx, userId) }
    // Se a gravação falhar, a transação inteira volta atrás e a pendência continua aberta.
    const result = await tool.execute(ctx, stored.data)
    await tx.pendingAction.update({
      where: { id },
      data: { status: 'CONFIRMED', resolvedAt: now, payload: json({ ...stored, result }) },
    })
    return result
  })
  if (message === null) throw expired()
  return { message }
}

export async function cancelPending(
  deps: AgentDeps,
  userId: string,
  id: string,
): Promise<{ message: string }> {
  await inUserTransaction(deps.prisma, userId, async (tx) => {
    const { status } = await findPending(tx, userId, id)
    if (status === 'CONFIRMED') {
      throw new AppError(409, 'PENDING_CONFIRMED', 'Já foi gravado. Use o desfazer.')
    }
    if (status === 'PENDING') {
      await tx.pendingAction.update({
        where: { id },
        data: { status: 'CANCELED', resolvedAt: timeOf(deps) },
      })
    }
  })
  return { message: 'Cancelado.' }
}
