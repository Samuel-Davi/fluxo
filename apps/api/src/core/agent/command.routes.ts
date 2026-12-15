/**
 * As rotas do assistente. Elas não conhecem módulo nenhum: quem monta o app entrega as ferramentas,
 * o interpretador e de onde vem o contexto.
 */
import {
  actionInput,
  commandInput,
  commandResponse,
  idParams,
  messageResponse,
} from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import type { PrismaClient } from '../../generated/prisma/client.js'
import type { Tx } from '../db/transaction.js'
import type { Context, Fields, Interpreter } from './interpreter.js'
import { cancelPending, confirmPending, runTool, type AgentDeps } from './pending.js'
import type { ToolRegistry } from './registry.js'

export type Assistant = {
  tools: ToolRegistry
  today: (tx: Tx, userId: string) => Promise<string>
  context: (tx: Tx, userId: string) => Promise<Context>
  interpret: Interpreter
  /** Fica gravado na pendência: qual interpretador propôs a escrita. */
  interpreterName: string
  /** Põe os dados do módulo em dia antes de o assistente lê-los. */
  refresh?: (prisma: PrismaClient, userId: string) => Promise<void>
}

const notUnderstood = (fields: Fields) => ({
  status: 'not_understood' as const,
  message: 'Não entendi o pedido.',
  fields,
})

export const commandRoutes: FastifyPluginCallbackZod<{ assistant: Assistant }> = (
  app,
  { assistant },
  done,
) => {
  app.addHook('preHandler', app.authenticate)
  app.addHook('preHandler', async (request) => {
    await assistant.refresh?.(app.prisma, request.user.id)
  })
  const tags = ['agent']
  const deps: AgentDeps = { prisma: app.prisma, tools: assistant.tools, today: assistant.today }

  app.post(
    '/command',
    {
      schema: {
        tags,
        summary: 'Interpreta um comando em texto',
        body: commandInput,
        response: { 200: commandResponse },
      },
    },
    async (request) => {
      const userId = request.user.id
      const context = await app.prisma.$transaction((tx) => assistant.context(tx, userId))
      const found = await assistant.interpret(request.body.text, context)
      if (found.kind === 'not_understood') return notUnderstood(found.fields)

      // Chamada que a ferramenta não aceita é frase mal entendida, e não erro de quem digitou.
      const tool = assistant.tools.get(found.tool)
      if (!tool?.input.safeParse(found.args).success) return notUnderstood({})

      return runTool(deps, userId, found, assistant.interpreterName)
    },
  )

  app.post(
    '/actions',
    {
      schema: {
        tags,
        summary: 'Executa uma chamada pronta (opção de uma dúvida ou modelo local)',
        body: actionInput,
        response: { 200: commandResponse },
      },
    },
    async (request) => {
      const { tool, args } = request.body
      return runTool(deps, request.user.id, { tool, args }, 'direct')
    },
  )

  app.post(
    '/pending/:id/confirm',
    {
      schema: {
        tags,
        summary: 'Confirma a escrita proposta',
        params: idParams,
        response: { 200: messageResponse },
      },
    },
    async (request) => confirmPending(deps, request.user.id, request.params.id),
  )

  app.post(
    '/pending/:id/cancel',
    {
      schema: {
        tags,
        summary: 'Descarta a escrita proposta',
        params: idParams,
        response: { 200: messageResponse },
      },
    },
    async (request) => cancelPending(deps, request.user.id, request.params.id),
  )

  done()
}
