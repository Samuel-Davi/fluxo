import { createHash, randomBytes } from 'node:crypto'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { AppError } from '../errors/app-error.js'

// Sessão deslizante (ADR 0004).
export const ACCESS_TTL_S = 900
export const SLIDING_DAYS = 7
export const ABSOLUTE_DAYS = 90
export const REFRESH_COOKIE = 'jarvis_refresh'
export const REFRESH_COOKIE_PATH = '/api/auth'
// Token anterior reapresentado logo depois da troca (duas abas renovando juntas) não é tratado
// como roubo. Custo: um token roubado reusado dentro desta janela não revoga a sessão.
export const REUSE_GRACE_MS = 20_000

const DAY_MS = 86_400_000

const invalid = () => new AppError(401, 'SESSION_INVALID', 'Sessão inválida ou expirada.')

function newToken(): string {
  return randomBytes(32).toString('base64url')
}

// Só o hash vai para o banco.
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function nextExpiry(createdAt: Date, now: Date): Date {
  const sliding = now.getTime() + SLIDING_DAYS * DAY_MS
  const absolute = createdAt.getTime() + ABSOLUTE_DAYS * DAY_MS
  return new Date(Math.min(sliding, absolute))
}

export async function createSession(
  prisma: PrismaClient,
  userId: string,
  now: Date,
  device?: string,
): Promise<{ refreshToken: string }> {
  const refreshToken = newToken()
  await prisma.session.create({
    data: {
      userId,
      refreshTokenHash: hashToken(refreshToken),
      device: device ?? null,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: nextExpiry(now, now),
    },
  })
  return { refreshToken }
}

export async function rotateSession(
  prisma: PrismaClient,
  refreshToken: string,
  now: Date,
): Promise<{ userId: string; refreshToken: string }> {
  const hash = hashToken(refreshToken)
  const session = await prisma.session.findUnique({ where: { refreshTokenHash: hash } })

  if (!session) {
    // Token já trocado sendo reapresentado: pode ter vazado, então a sessão inteira cai.
    const reused = await prisma.session.findUnique({ where: { previousTokenHash: hash } })
    if (reused) {
      if (now.getTime() - reused.lastUsedAt.getTime() <= REUSE_GRACE_MS) throw invalid()
      await prisma.session.updateMany({
        where: { id: reused.id, revokedAt: null },
        data: { revokedAt: now },
      })
      throw new AppError(401, 'SESSION_REVOKED', 'Sessão encerrada por segurança.')
    }
    throw invalid()
  }
  if (session.revokedAt || now > session.expiresAt) throw invalid()

  const next = newToken()
  // Troca atômica: se outra renovação levou este token, count = 0.
  const { count } = await prisma.session.updateMany({
    where: { id: session.id, refreshTokenHash: hash, revokedAt: null },
    data: {
      refreshTokenHash: hashToken(next),
      previousTokenHash: hash,
      lastUsedAt: now,
      expiresAt: nextExpiry(session.createdAt, now),
    },
  })
  if (count !== 1) throw invalid()
  return { userId: session.userId, refreshToken: next }
}

export async function revokeSession(
  prisma: PrismaClient,
  refreshToken: string,
  now: Date,
): Promise<void> {
  // Aceita também o token anterior: a aba que perdeu a corrida de renovação ainda pode sair.
  const hash = hashToken(refreshToken)
  await prisma.session.updateMany({
    where: { OR: [{ refreshTokenHash: hash }, { previousTokenHash: hash }], revokedAt: null },
    data: { revokedAt: now },
  })
}
