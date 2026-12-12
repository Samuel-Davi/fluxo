import { afterAll, beforeAll, beforeEach } from 'vitest'
import { buildApp } from '../app.js'
import { resetDb, testEnv } from './db.js'
import { financeUser, type FinanceUser } from './finance.js'

// App e banco limpo por teste, com um usuário logado.
export function useFinanceApp() {
  const ctx = {} as { app: Awaited<ReturnType<typeof buildApp>>; me: FinanceUser }
  beforeAll(async () => {
    ctx.app = await buildApp(testEnv())
  })
  beforeEach(async () => {
    await resetDb(ctx.app.prisma)
    ctx.me = await financeUser(ctx.app, 'a@example.com')
  })
  afterAll(async () => {
    await ctx.app.close()
  })
  return ctx
}
