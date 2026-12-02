import { execFileSync } from 'node:child_process'
import pg from 'pg'

const url =
  process.env['TEST_DATABASE_URL'] ?? 'postgresql://jarvis:jarvis@localhost:5432/jarvis_test'

// Cria o banco de teste se faltar (sem apagar o volume de desenvolvimento) e aplica as migrations.
export default async function setup() {
  const target = new URL(url)
  const dbName = target.pathname.slice(1)
  const admin = new URL(url)
  admin.pathname = '/postgres'
  const client = new pg.Client({ connectionString: admin.toString() })
  await client.connect()
  try {
    const found = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName])
    if (found.rowCount === 0) {
      await client.query(`CREATE DATABASE "${dbName.replaceAll('"', '""')}"`)
    }
  } finally {
    await client.end()
  }
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'ignore',
  })
}
