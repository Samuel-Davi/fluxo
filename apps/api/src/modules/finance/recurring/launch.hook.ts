import type { FastifyInstance, FastifyRequest } from 'fastify'
import { launchDue } from './recurring.repository.js'

// Sem job agendado: os gastos constantes vencidos são lançados antes de cada leitura.
export const launchOnRead = (app: FastifyInstance) => async (request: FastifyRequest) => {
  if (request.method === 'GET') await launchDue(app.prisma, request.user.id)
}
