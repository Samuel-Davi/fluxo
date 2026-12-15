import {
  boxBalanceInput,
  boxInput,
  boxResponse,
  createBoxInput,
  idParams,
  moveInput,
  partInput,
  partResponse,
  savingsResponse,
} from '@fluxo/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { archivePart, createPart, movePartMoney, updatePart } from './parts.repository.js'
import {
  archiveSavingsBox,
  createSavingsBox,
  listSavings,
  updateBoxBalance,
  updateSavingsBox,
} from './savings.repository.js'

// Caixinhas: o dinheiro de cada banco, dividido em partes.
export const savingsRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.addHook('preHandler', app.authenticate)
  const tags = ['savings']

  app.get(
    '/',
    {
      schema: {
        tags,
        summary: 'Caixinhas ativas, com partes, total geral e por conta',
        response: { 200: savingsResponse },
      },
    },
    (request) => listSavings(app.prisma, request.user.id),
  )

  app.post(
    '/',
    {
      schema: {
        tags,
        summary: 'Cria uma caixinha',
        body: createBoxInput,
        response: { 201: boxResponse },
      },
    },
    async (request, reply) =>
      reply.status(201).send(await createSavingsBox(app.prisma, request.user.id, request.body)),
  )

  app.put(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Muda nome, conta e observação da caixinha',
        params: idParams,
        body: boxInput,
        response: { 200: boxResponse },
      },
    },
    (request) => updateSavingsBox(app.prisma, request.user.id, request.params.id, request.body),
  )

  app.put(
    '/:id/balance',
    {
      schema: {
        tags,
        summary: 'Atualiza o saldo (troca o valor; a diferença cai no não separado)',
        params: idParams,
        body: boxBalanceInput,
        response: { 200: boxResponse },
      },
    },
    (request) => updateBoxBalance(app.prisma, request.user.id, request.params.id, request.body),
  )

  app.post(
    '/:id/archive',
    { schema: { tags, summary: 'Arquiva uma caixinha e as partes dela', params: idParams } },
    async (request, reply) => {
      await archiveSavingsBox(app.prisma, request.user.id, request.params.id)
      return reply.status(204).send()
    },
  )

  app.post(
    '/:id/parts',
    {
      schema: {
        tags,
        summary: 'Cria uma parte na caixinha',
        params: idParams,
        body: partInput,
        response: { 201: partResponse },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(await createPart(app.prisma, request.user.id, request.params.id, request.body)),
  )

  app.post(
    '/:id/move',
    {
      schema: {
        tags,
        summary: 'Move um valor entre partes (ou do/para o não separado); o saldo não muda',
        params: idParams,
        body: moveInput,
        response: { 200: boxResponse },
      },
    },
    (request) => movePartMoney(app.prisma, request.user.id, request.params.id, request.body),
  )

  done()
}

export const partsRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.addHook('preHandler', app.authenticate)
  const tags = ['savings']

  app.put(
    '/:id',
    {
      schema: {
        tags,
        summary: 'Muda nome, valor e observação da parte (o saldo não muda)',
        params: idParams,
        body: partInput,
        response: { 200: partResponse },
      },
    },
    (request) => updatePart(app.prisma, request.user.id, request.params.id, request.body),
  )

  app.post(
    '/:id/archive',
    {
      schema: {
        tags,
        summary: 'Arquiva uma parte: o valor volta ao não separado',
        params: idParams,
      },
    },
    async (request, reply) => {
      await archivePart(app.prisma, request.user.id, request.params.id)
      return reply.status(204).send()
    },
  )

  done()
}
