import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createPrismaClient } from '../db/prisma.js'
import { createTestUser, resetDb, TEST_DATABASE_URL } from '../../test/db.js'
import { createSession, REUSE_GRACE_MS, revokeSession, rotateSession } from './session.service.js'

const DAY = 86_400_000
const prisma = createPrismaClient(TEST_DATABASE_URL)
const t0 = new Date('2026-12-01T12:00:00Z')
const at = (ms: number) => new Date(t0.getTime() + ms)
let userId: string

beforeEach(async () => {
  await resetDb(prisma)
  userId = (
    await createTestUser(prisma, { email: 'demo@example.com', password: 'senha-ficticia-123' })
  ).id
})

afterAll(async () => {
  await prisma.$disconnect()
})

describe('sessão deslizante', () => {
  it('rotateSession troca o token e o antigo deixa de valer', async () => {
    const { refreshToken } = await createSession(prisma, userId, t0)
    const next = await rotateSession(prisma, refreshToken, at(1000))

    expect(next.userId).toBe(userId)
    expect(next.refreshToken).not.toBe(refreshToken)
    await expect(rotateSession(prisma, refreshToken, at(2000))).rejects.toMatchObject({
      statusCode: 401,
    })
  })

  it('reapresentar o token antigo revoga a sessão inteira', async () => {
    const { refreshToken } = await createSession(prisma, userId, t0)
    const next = await rotateSession(prisma, refreshToken, at(1000))

    const later = 1000 + REUSE_GRACE_MS + 1
    await expect(rotateSession(prisma, refreshToken, at(later))).rejects.toMatchObject({
      code: 'SESSION_REVOKED',
    })
    await expect(rotateSession(prisma, next.refreshToken, at(later + 1))).rejects.toMatchObject({
      code: 'SESSION_INVALID',
    })
  })

  it('vence 7 dias depois do último uso', async () => {
    const { refreshToken } = await createSession(prisma, userId, t0)

    await expect(rotateSession(prisma, refreshToken, at(7 * DAY + 1))).rejects.toMatchObject({
      code: 'SESSION_INVALID',
    })
  })

  it('vence 90 dias depois da criação, mesmo usada sempre', async () => {
    let { refreshToken } = await createSession(prisma, userId, t0)
    for (let day = 6; day <= 90; day += 6) {
      refreshToken = (await rotateSession(prisma, refreshToken, at(day * DAY))).refreshToken
    }

    await expect(rotateSession(prisma, refreshToken, at(90 * DAY + 1))).rejects.toMatchObject({
      code: 'SESSION_INVALID',
    })
  })

  it('duas renovações simultâneas: exatamente uma vence', async () => {
    const { refreshToken } = await createSession(prisma, userId, t0)
    const results = await Promise.allSettled([
      rotateSession(prisma, refreshToken, at(1000)),
      rotateSession(prisma, refreshToken, at(1000)),
    ])

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  })

  it('revokeSession encerra a sessão e é idempotente', async () => {
    const { refreshToken } = await createSession(prisma, userId, t0)
    await revokeSession(prisma, refreshToken, at(1000))
    await revokeSession(prisma, refreshToken, at(2000))

    await expect(rotateSession(prisma, refreshToken, at(3000))).rejects.toMatchObject({
      code: 'SESSION_INVALID',
    })
  })

  it('segunda aba logo depois da troca não derruba a sessão', async () => {
    const { refreshToken } = await createSession(prisma, userId, t0)
    const next = await rotateSession(prisma, refreshToken, at(1000))

    await expect(rotateSession(prisma, refreshToken, at(1500))).rejects.toMatchObject({
      code: 'SESSION_INVALID',
    })
    const session = await prisma.session.findFirstOrThrow({ where: { userId } })
    expect(session.revokedAt).toBeNull()
    await expect(rotateSession(prisma, next.refreshToken, at(2000))).resolves.toMatchObject({
      userId,
    })
  })

  it('logout com o token anterior também encerra a sessão', async () => {
    const { refreshToken } = await createSession(prisma, userId, t0)
    const next = await rotateSession(prisma, refreshToken, at(1000))
    await revokeSession(prisma, refreshToken, at(1500))

    await expect(rotateSession(prisma, next.refreshToken, at(2000))).rejects.toMatchObject({
      statusCode: 401,
    })
  })
})
