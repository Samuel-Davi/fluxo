import { buildApp } from './app.js'
import { loadEnv } from './core/config/env.js'

const env = loadEnv()
const app = await buildApp(env)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info(`${signal} recebido, encerrando`)
    void app.close().then(() => process.exit(0))
  })
}

try {
  await app.listen({ host: env.HOST, port: env.PORT })
} catch (err) {
  app.log.error(err)
  process.exit(1)
}
