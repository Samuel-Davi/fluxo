# Fluxo

[![CI](https://github.com/Samuel-Davi/fluxo/actions/workflows/ci.yml/badge.svg)](https://github.com/Samuel-Davi/fluxo/actions/workflows/ci.yml)

App pessoal, com assistente de voz (Jarvis), para controlar **finanças** (cartões, parcelas, gastos divididos) e **tarefas/projetos**. Projeto em construção, feito passo a passo.

## Estrutura

Monorepo [pnpm](https://pnpm.io/workspaces):

```
apps/
  api/          backend (Node + TypeScript)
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
```

- Health check: `GET http://localhost:3333/health`
- Documentação OpenAPI: `http://localhost:3333/docs`

## Produção

- API: <https://fluxo-jkrs.onrender.com> (`GET /health`). Fica no plano gratuito do Render, que dorme após um tempo parado: a primeira chamada pode levar cerca de um minuto.
- Banco: PostgreSQL no Neon, com a URL direta (sem `-pooler`) em `DATABASE_URL` ([ADR 0009](docs/adr/0009-banco-no-neon.md)).
- Deploy: o job `deploy` do GitHub Actions chama o Deploy Hook do Render quando a `main` passa no CI. O build aplica as migrations (`prisma migrate deploy`).
- Variáveis no Render: `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, `APP_ORIGIN`, `TRUST_PROXY` e `LOG_LEVEL` (valores só no painel, nunca no repositório).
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
