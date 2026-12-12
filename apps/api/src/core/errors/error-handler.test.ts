import Fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { AppError } from './app-error.js'
import { DomainError } from './domain-error.js'
import { errorHandler } from './error-handler.js'

describe('errorHandler', () => {
  const app = Fastify().withTypeProvider<ZodTypeProvider>()

  beforeAll(async () => {
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.setErrorHandler(errorHandler)
    app.get('/app-error', () => {
      throw new AppError(404, 'NOT_FOUND', 'x')
    })
    app.get('/domain-error', () => {
      throw new DomainError('INVALID_SPLIT', 'y')
    })
    app.post('/zod', { schema: { body: z.object({ name: z.string() }) } }, () => ({ ok: true }))
    app.get('/boom', () => {
      throw new Error('segredo')
    })
    await app.ready()
  })

  afterAll(async () => {
    await app.close()
  })

  it('AppError vira o corpo de erro padrão', async () => {
    const res = await app.inject({ method: 'GET', url: '/app-error' })
    expect(res.statusCode).toBe(404)
    expect(res.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'x' } })
  })

  it('DomainError vira 400 com o código dele', async () => {
    const res = await app.inject({ method: 'GET', url: '/domain-error' })
    expect(res.statusCode).toBe(400)
    expect(res.json()).toEqual({ error: { code: 'INVALID_SPLIT', message: 'y' } })
  })

  it('corpo inválido vira 400 VALIDATION', async () => {
    const res = await app.inject({ method: 'POST', url: '/zod', payload: { name: 1 } })
    expect(res.statusCode).toBe(400)
    expect(res.json()).toMatchObject({ error: { code: 'VALIDATION' } })
  })

  it('erro desconhecido vira 500 sem detalhes', async () => {
    const res = await app.inject({ method: 'GET', url: '/boom' })
    expect(res.statusCode).toBe(500)
    expect(res.json()).toMatchObject({ error: { code: 'INTERNAL' } })
    expect(res.body).not.toContain('segredo')
  })
})
