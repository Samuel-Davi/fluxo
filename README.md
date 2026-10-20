# Jarvis

Assistente pessoal por voz para controlar **finanças** (cartões, parcelas, gastos divididos) e **tarefas/projetos**. Projeto em construção, feito passo a passo.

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

## Scripts

| Comando             | O que faz                               |
| ------------------- | --------------------------------------- |
| `pnpm dev`          | API em modo watch                       |
| `pnpm build`        | build de produção                       |
| `pnpm test`         | testes (Vitest)                         |
| `pnpm typecheck`    | checagem de tipos em todos os pacotes   |
| `pnpm lint`         | ESLint                                  |
| `pnpm format`       | Prettier                                |
| `pnpm db:up / down` | sobe / derruba o PostgreSQL             |

## Status

Fase 0 (fundação) em andamento. Veja o roteiro em [passo-a-passo.md](passo-a-passo.md).
