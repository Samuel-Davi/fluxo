import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify'
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod'
import { AppError } from './app-error.js'
import { DomainError } from './domain-error.js'

// Corpo de erro de toda a API: { error: { code, message } }.
export function errorHandler(error: FastifyError, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError) {
    return reply
      .status(error.statusCode)
      .send({ error: { code: error.code, message: error.message } })
  }
  if (error instanceof DomainError) {
    return reply.status(400).send({ error: { code: error.code, message: error.message } })
  }
  if (hasZodFastifySchemaValidationErrors(error)) {
    return reply.status(400).send({ error: { code: 'VALIDATION', message: error.message } })
  }
  // Erros do próprio Fastify (429 do rate limit, 415, corpo malformado) trazem statusCode < 500.
  if (error.statusCode !== undefined && error.statusCode < 500) {
    return reply
      .status(error.statusCode)
      .send({ error: { code: error.code ?? 'BAD_REQUEST', message: error.message } })
  }
  request.log.error(error)
  return reply.status(500).send({ error: { code: 'INTERNAL', message: 'Erro interno.' } })
}
