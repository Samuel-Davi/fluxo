// Sobe tudo para desenvolvimento local com um comando: `node scripts/subir.js`.
// Instala as dependências, cria o .env se faltar, sobe o banco, aplica as migrations,
// cria o usuário de demonstração num banco vazio e liga a API e a web.
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const envFile = `${root}apps/api/.env`
const shell = process.platform === 'win32'
const pnpm = (...args) => execFileSync('pnpm', args, { cwd: root, stdio: 'inherit', shell })

if (!existsSync(envFile)) {
  const secret = () => randomBytes(36).toString('base64url')
  const example = readFileSync(`${envFile}.example`, 'utf8')
    .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret()}`)
    .replace(/^SEED_USER_PASSWORD=.*$/m, `SEED_USER_PASSWORD=${secret()}`)
  writeFileSync(envFile, example, { mode: 0o600 })
  console.log('Criado apps/api/.env com segredos aleatórios.')
}

// Variáveis do terminal têm prioridade sobre o .env (PORT, WEB_PORT, DATABASE_URL...).
if (process.env.WEB_PORT) process.env.APP_ORIGIN ??= `http://localhost:${process.env.WEB_PORT}`
process.loadEnvFile(envFile)
process.env.API_URL ??= `http://localhost:${process.env.PORT ?? '3333'}`

const database = new URL(process.env.DATABASE_URL)
if (!['localhost', '127.0.0.1'].includes(database.hostname)) {
  throw new Error('Este script só roda com um banco local. Confira a DATABASE_URL.')
}

pnpm('install')
pnpm('db:up')
pnpm('--filter', '@fluxo/api', 'exec', 'prisma', 'migrate', 'deploy')

// O seed só roda com o banco vazio: rodar de novo desfaria ajustes nos cartões.
const users = execFileSync(
  'docker',
  [
    'compose',
    'exec',
    '-T',
    'db',
    'psql',
    '-U',
    'fluxo',
    '-d',
    database.pathname.slice(1),
    '-tAc',
  ].concat('SELECT count(*) FROM "User"'),
  { cwd: root, encoding: 'utf8' },
).trim()
if (users === '0') pnpm('--filter', '@fluxo/api', 'db:seed')

console.log(`
Web: ${process.env.APP_ORIGIN}
API: ${process.env.API_URL} (documentação em /docs)
Entre com SEED_USER_EMAIL e SEED_USER_PASSWORD, que estão em apps/api/.env.
`)

spawn('pnpm', ['--parallel', '--filter', '@fluxo/api', '--filter', '@fluxo/web', 'run', 'dev'], {
  cwd: root,
  stdio: 'inherit',
  shell,
}).on('exit', (code) => process.exit(code ?? 0))
