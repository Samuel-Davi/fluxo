import type { buildApp } from '../app.js'
import { createTestUser } from './db.js'

type App = Awaited<ReturnType<typeof buildApp>>

// Cria o usuário e devolve o cabeçalho Authorization com um access token válido.
export async function authAs(app: App, email: string) {
  const user = await createTestUser(app.prisma, { email, password: 'senha-ficticia-123' })
  return { user, headers: { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` } }
}
