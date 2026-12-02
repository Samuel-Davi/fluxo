import {
  personResponse,
  createPersonInput,
  idParams,
  listQuery,
  updatePersonInput,
} from '@jarvis/shared'
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { archivePerson, createPerson, listPeople, updatePerson } from './people.repository.js'

const toResponse = ({ id, name, aliases, isSelf, archivedAt }: z.infer<typeof personResponse>) => ({
  id,
  name,
  aliases,
  isSelf,
  archivedAt,
})

export const peopleRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.addHook('preHandler', app.authenticate)

  app.get(
    '/',
    {
      schema: {
        tags: ['people'],
        summary: 'Lista as pessoas',
        querystring: listQuery,
        response: { 200: z.array(personResponse) },
      },
    },
    async (request) =>
      (await listPeople(app.prisma, request.user.id, request.query.includeArchived)).map(
        toResponse,
      ),
  )

  app.post(
    '/',
    {
      schema: {
        tags: ['people'],
        summary: 'Cria uma pessoa',
        body: createPersonInput,
        response: { 201: personResponse },
      },
    },
    async (request, reply) => {
      const person = await createPerson(app.prisma, request.user.id, request.body)
      return reply.status(201).send(toResponse(person))
    },
  )

  app.patch(
    '/:id',
    {
      schema: {
        tags: ['people'],
        summary: 'Altera uma pessoa',
        params: idParams,
        body: updatePersonInput,
        response: { 200: personResponse },
      },
    },
    async (request) =>
      toResponse(await updatePerson(app.prisma, request.user.id, request.params.id, request.body)),
  )

  app.post(
    '/:id/archive',
    {
      schema: {
        tags: ['people'],
        summary: 'Arquiva uma pessoa',
        params: idParams,
        response: { 200: personResponse },
      },
    },
    async (request) =>
      toResponse(await archivePerson(app.prisma, request.user.id, request.params.id)),
  )

  done()
}
