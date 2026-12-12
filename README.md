# Fluxo

[![CI](https://github.com/Samuel-Davi/fluxo/actions/workflows/ci.yml/badge.svg)](https://github.com/Samuel-Davi/fluxo/actions/workflows/ci.yml)

App pessoal, com assistente de voz (Jarvis), para controlar **finanças** (cartões, parcelas, gastos divididos) e **tarefas/projetos**. Projeto em construção, feito passo a passo.

## Estrutura

Monorepo [pnpm](https://pnpm.io/workspaces):

```
apps/
  api/          backend (Node + TypeScript)
  web/          web instalável (React + Vite)
packages/
  shared/       schemas e tipos compartilhados
```

## Requisitos

- Node.js 24
- pnpm 12 (versão fixada em `packageManager` no `package.json`)
- Docker (para o PostgreSQL local)

## Como rodar

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm db:up        # sobe o PostgreSQL via Docker Compose
pnpm dev          # API em http://localhost:3333
pnpm dev:web      # web em http://localhost:5173 (repassa /api para a API)
```

Se uma porta estiver ocupada por outro projeto, mude `API_URL` (alvo do proxy da web: `API_URL=http://localhost:3334 pnpm dev:web`), `PORT` e `APP_ORIGIN` (a origem da web) da API, e a porta do banco no `docker-compose.yml`.

- Health check: `GET http://localhost:3333/health`
- Documentação OpenAPI: `http://localhost:3333/docs`

## Produção

- API: <https://fluxo-jkrs.onrender.com> (`GET /health`). Fica no plano gratuito do Render, que dorme após um tempo parado: a primeira chamada pode levar cerca de um minuto.
- Web: <https://fluxo-web-roan.vercel.app>, na Vercel, repassando `/api/*` para a API ([ADR 0011](docs/adr/0011-web-na-vercel.md)). Publicada pelo job `deploy-web` com os segredos `VERCEL_TOKEN`, `VERCEL_ORG_ID` e `VERCEL_PROJECT_ID`.
- Banco: PostgreSQL no Neon, com a URL direta (sem `-pooler`) em `DATABASE_URL` ([ADR 0009](docs/adr/0009-banco-no-neon.md)). Acrescente `connect_timeout=15` à URL: o Neon desliga o banco quando fica parado, e os 5 segundos padrão do Prisma não bastam para ele acordar no build (`P1001`).
- Deploy: o job `deploy` do GitHub Actions chama o Deploy Hook do Render quando a `main` passa no CI. O build aplica as migrations (`prisma migrate deploy`).
- Variáveis no Render: `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, `APP_ORIGIN`, `TRUST_PROXY` e `LOG_LEVEL` (segredos só no painel, nunca no repositório).
- `TRUST_PROXY=3`: número de proxies na frente da API no Render. Menor que o real, o limite de login conta o IP de um proxy e fica fraco; maior, aceita `X-Forwarded-For` forjado. Para conferir, mande 10 logins errados e depois 10 com o cabeçalho forjado: o esperado, chamando a API direto, é `401` cinco vezes e `429` em todas as seguintes. Pela web o limite por IP não segura (há o proxy da Vercel); quem protege a senha é o limite por conta, de 10 tentativas a cada 15 minutos ([ADR 0012](docs/adr/0012-limite-de-login-por-conta.md)).
- Usuário inicial: `pnpm --filter @fluxo/api db:seed` com `DATABASE_URL`, `SEED_USER_EMAIL` e `SEED_USER_PASSWORD` só no ambiente do comando. O seed também cria cartões e pessoas fictícios.

## Scripts

| Comando             | O que faz                             |
| ------------------- | ------------------------------------- |
| `pnpm dev`          | API em modo watch                     |
| `pnpm build`        | build de produção                     |
| `pnpm test`         | testes (Vitest)                       |
| `pnpm typecheck`    | checagem de tipos em todos os pacotes |
| `pnpm lint`         | ESLint                                |
| `pnpm format`       | Prettier                              |
| `pnpm db:up / down` | sobe / derruba o PostgreSQL           |

## Status

Fase 1 (login, cartões e pessoas, CI/CD e deploy) em andamento. Veja o roteiro em [passo-a-passo.md](passo-a-passo.md).
