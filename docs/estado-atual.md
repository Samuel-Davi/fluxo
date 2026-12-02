# Estado atual do Jarvis

Inventário feito em 25/10/2026 na branch `fase-0` (último commit `742bc1d`, mais uma alteração ainda não commitada em `apps/api/prisma/schema.prisma`). Só leitura: os comandos rodados foram `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` e `prisma validate`.

**Resumo:** o projeto está no fim da Fase 0, passo 0.4 (boilerplate da API) do [passo-a-passo.md](../passo-a-passo.md). Existe uma API Fastify com uma única rota (`/health`), um schema Prisma completo mas sem migration e sem uso no código, e nada de front, voz, IA, autenticação, CI ou deploy.

---

## 1. Stack

| Item                 | O que tem                                                                                | Onde                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Linguagem            | TypeScript 6.0.3 (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), ESM | `package.json`, `tsconfig.base.json`                                                           |
| Runtime              | Node 24 (`target: node24` no build; local: v24.18.0)                                     | `apps/api/tsup.config.ts`, `README.md`                                                         |
| Monorepo             | pnpm 12.14.0 workspaces: `apps/api` e `packages/shared`                                  | `pnpm-workspace.yaml`, `package.json`                                                          |
| Framework HTTP       | Fastify 5 + `fastify-type-provider-zod` 7                                                | `apps/api/package.json`, `apps/api/src/app.ts`                                                 |
| Validação            | zod 4 (env e schemas de rota)                                                            | `apps/api/src/core/config/env.ts`, `apps/api/src/core/health/health.routes.ts`                 |
| Documentação da API  | `@fastify/swagger` + `@fastify/swagger-ui` em `/docs`                                    | `apps/api/src/app.ts:22-28`                                                                    |
| Banco                | PostgreSQL 18 (imagem `postgres:18-alpine`)                                              | `docker-compose.yml`                                                                           |
| ORM                  | Prisma 7.10.1, gerador `prisma-client` (ESM) com driver adapter `@prisma/adapter-pg`     | `apps/api/prisma/schema.prisma`, `apps/api/prisma.config.ts`, `apps/api/src/core/db/prisma.ts` |
| Testes               | Vitest 5                                                                                 | `apps/api/vitest.config.ts`                                                                    |
| Lint/format          | ESLint 10 + typescript-eslint (type-checked) + Prettier 3                                | `eslint.config.js`, `.prettierrc.json`                                                         |
| Build                | tsup (bundle ESM de `src/server.ts`, inclui `@jarvis/shared` no bundle)                  | `apps/api/tsup.config.ts`                                                                      |
| Dev                  | `tsx watch`                                                                              | `apps/api/package.json`                                                                        |
| Pacote compartilhado | `@jarvis/shared` exporta só `AppName = "jarvis"`                                         | `packages/shared/src/index.ts`                                                                 |

**Como roda localmente** (`README.md`, `package.json`, `apps/api/package.json`):

```bash
pnpm install                              # postinstall roda "prisma generate"
cp apps/api/.env.example apps/api/.env
pnpm db:up                                # docker compose up -d --wait db
pnpm dev                                  # API em http://localhost:3333
```

Outros scripts: `build`, `test`, `typecheck`, `lint`, `format`, `format:check`, `db:down` (raiz) e `db:generate`, `db:migrate`, `db:studio`, `start` (API).

**Deploy:** não encontrei. Não há Dockerfile da API, workflow de CI (`.github/`) nem configuração de Render/Supabase/AWS. O plano está só em `claude.MD` ("Deploy") e nos passos 3.1 a 3.3 do `passo-a-passo.md`.

## 2. Backend

**Endpoints:**

| Método | Caminho              | O que faz                                                         | Onde                                        |
| ------ | -------------------- | ----------------------------------------------------------------- | ------------------------------------------- |
| GET    | `/health`            | Devolve `{ status: "ok", uptime }`, com resposta validada por zod | `apps/api/src/core/health/health.routes.ts` |
| GET    | `/docs` (e subrotas) | Swagger UI e especificação OpenAPI, registrados pelo plugin       | `apps/api/src/app.ts:28`                    |

Não há outras rotas (nenhum `modules/`, nenhum CRUD).

**Autenticação:** não encontrei. Só existe `JWT_SECRET` opcional no schema de env (`apps/api/src/core/config/env.ts:11`), sem uso. Também não há CORS, helmet nem rate limit (planejados no passo 0.6).

**Validação:**

- Variáveis de ambiente validadas com zod ao subir; falha com mensagem legível (`apps/api/src/core/config/env.ts`).
- Validator e serializer do Fastify configurados para zod (`apps/api/src/app.ts:19-20`), então toda rota nova pode declarar schemas zod de entrada e saída.
- Tratamento de erros padronizado ou "erros de domínio tipados" (`claude.MD`, Convenções): não encontrei.

## 3. Banco

Fonte: `apps/api/prisma/schema.prisma` (alteração **não commitada**; `prisma validate` passa). **Não há migrations** (`apps/api/prisma/migrations` não existe) e o client gerado em `apps/api/src/generated/prisma` está desatualizado (gerado antes dos models; `models.ts` tem 10 linhas e nenhum model). `createPrismaClient` (`apps/api/src/core/db/prisma.ts`) não é chamado em lugar nenhum.

**Entidades e relações:**

| Área     | Model                                                                                                              | Relações principais                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Núcleo   | `User` (com `timezone` padrão `America/Manaus`)                                                                    | dono de tudo; cascade nos filhos                          |
| Finanças | `Account` (CHECKING/SAVINGS/WALLET/INVESTMENT)                                                                     | User 1–N; Transaction N                                   |
|          | `Card` (`closingDay`, `dueDay`, `aliases`)                                                                         | User 1–N; Invoice N; Transaction N                        |
|          | `Person` (`isSelf`, `aliases`)                                                                                     | User 1–N; Share N                                         |
|          | `Category` (EXPENSE/INCOME, árvore via `parentId`)                                                                 | User 1–N; auto-relação                                    |
|          | `Transaction` (CARD_EXPENSE/ACCOUNT_EXPENSE/INCOME, `totalCents`, `purchaseDate`, `installmentCount`, soft delete) | Card?, Account?, Category?, RecurringRule?; Installment N |
|          | `Invoice` (único por `cardId + dueDate`, status OPEN/CLOSED/PAID)                                                  | Card 1–N; Installment N                                   |
|          | `Installment` (`number`, `amountCents`, `dueDate`, `invoiceId` opcional)                                           | Transaction 1–N; Invoice?; Share N                        |
|          | `Share` (parte de uma pessoa numa parcela, em centavos)                                                            | Installment 1–N; Person; Settlement N                     |
|          | `Settlement` (pagamento/abatimento de uma share)                                                                   | Share 1–N                                                 |
|          | `RecurringRule` (mensal, `template` em JSON)                                                                       | User 1–N; Transaction N                                   |
| Tarefas  | `Project` (ACTIVE/DONE/ARCHIVED)                                                                                   | User 1–N; Task N                                          |
|          | `Task` (status, prioridade, `weight`, `dueAt`, `remindAt`, subtasks por `parentId`)                                | Project?; auto-relação                                    |
| Agente   | `PendingAction` (`toolName`, `payload`, `spokenSummary`, expira)                                                   | User 1–N                                                  |
|          | `AuditLog` (`source`, `entityType`, `entityId`, `action`)                                                          | User 1–N                                                  |

**Lógica de negócio pedida:**

| Regra                           | Modelagem                                                              | Lógica (código)                                                                                  |
| ------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Fatura por vencimento do cartão | Sim: `Card.closingDay/dueDay`, `Invoice` único por `(cardId, dueDate)` | **Não encontrei.** A regra está só descrita em `claude.MD` (Finanças, "Alocação") e no passo 2.2 |
| Parcelas                        | Sim: `Transaction.installmentCount` + `Installment`                    | **Não encontrei.** Descrita em `claude.MD` ("Parcelamento") e no passo 2.3                       |
| Gastos compartilhados           | Sim: `Person`, `Share`, `Settlement`                                   | **Não encontrei.** Descrita em `claude.MD` ("Divisão", "Falta") e nos passos 2.4 e 2.6           |
| Receitas                        | Sim: `TransactionKind.INCOME` + `Account` + `CategoryKind.INCOME`      | **Não encontrei.** Passo 2.9                                                                     |
| Recorrência ("Constante")       | Sim: `RecurringRule`                                                   | **Não encontrei.** Passo 7.2                                                                     |
| Progresso de projeto            | Só comentário no schema (`schema.prisma:273`)                          | **Não encontrei.** Passo 4.2                                                                     |

## 4. Front/app

Não encontrei. Não existem `apps/mobile` nem `apps/web`; não há telas nem protótipos. O plano (React Native com Expo ou bare na Fase 1; React + Vite na Fase 6) está em `claude.MD` (Stack) e no `passo-a-passo.md`. O `tsconfig.base.json` já define `"jsx": "react-jsx"`, sem nenhum arquivo que use JSX.

## 5. Testes

| Arquivo                                   | O que testa                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `apps/api/src/core/config/env.test.ts`    | Valores padrão do env; erro sem `DATABASE_URL`                              |
| `apps/api/src/core/health/health.test.ts` | `GET /health` responde 200 com `status: "ok"` (via `app.inject`, sem banco) |

Resultado em 25/10/2026: **2 arquivos, 3 testes, todos passando** (`pnpm test`). `pnpm typecheck` e `pnpm lint` passam sem erros. `pnpm format:check` **falha** em 6 arquivos: `claude.MD`, `packages/shared/src/index.ts`, `packages/shared/tsconfig.json`, `passo-a-passo.md`, `pnpm-workspace.yaml`, `README.md`.

Não há testes de integração com banco, nem cobertura configurada (o `.gitignore` já ignora `coverage`).

## 6. Voz/IA

Não há código de LLM, voz ou assistente. O que existe é só preparação:

- Variáveis `ANTHROPIC_API_KEY` (opcional) e `CLAUDE_MODEL` (padrão `claude-haiku-5-5`) em `apps/api/src/core/config/env.ts:12-13` e comentadas em `apps/api/.env.example`.
- Models pensados para o agente: `PendingAction`, `AuditLog`, enum `Source.VOICE` e campos `aliases` em `Card`/`Person` (`schema.prisma`).
- `@anthropic-ai/sdk` **não** está nas dependências (`apps/api/package.json`). Não existe `apps/api/src/core/agent/`.
- Provedor previsto: Anthropic (Claude), com STT/TTS no celular (`expo-speech-recognition`, `expo-speech`), conforme `claude.MD`.

## 7. Pela metade, quebrado ou com TODO/FIXME

- **TODO/FIXME/HACK no código:** não encontrei. As únicas ocorrências de "TODO" são o valor do enum `TaskStatus.TODO` (`schema.prisma:239` e `:285`).
- **Schema não commitado e sem migration** (passo 0.5 em andamento). O comentário da linha 1 do schema ("Os models entram no passo 0.5") ficou desatualizado.
- **Client Prisma desatualizado** em `apps/api/src/generated/prisma` (sem models). Precisa de `pnpm --filter @jarvis/api db:generate` depois da migration.
- **Conexão com o banco não ligada:** `createPrismaClient` existe mas não é usado pelo `app.ts` nem pelo `server.ts`; `/health` não verifica o banco.
- **Formatação:** `format:check` falha (seção 5).
- **Checklist do `passo-a-passo.md` todo desmarcado**, embora 0.2 a 0.4 pareçam feitos (repo, monorepo e boilerplate existem e `/health` responde em teste).
- **Referências quebradas na documentação:**
  - `claude.MD` cita `PASSO-A-PASSO.md` (maiúsculas); o arquivo é `passo-a-passo.md`.
  - `claude.MD` e o passo 0.1 citam `NOTES-setup-antigo.md`: não encontrei.
  - `claude.MD` cita decisões em `docs/adr/`: a pasta não existe.
  - O passo 1.9 sugere `adb reverse tcp:3000`; a API usa a porta 3333 (`.env.example`, `env.ts`). O texto diz "ajuste a porta", então é só um lembrete.

## 8. Dívidas e riscos

- **Segredos no código:** não encontrei segredo real versionado. `apps/api/.env` existe localmente, mas é ignorado pelo git (`.gitignore:5`), assim como `dist` e `src/generated`. A senha `jarvis/jarvis` do Postgres está em `docker-compose.yml` e `.env.example`, aceitável só para desenvolvimento local.
- **`prisma.config.ts:10`** usa `process.env['DATABASE_URL'] ?? ''`: sem a variável, o Prisma CLI recebe URL vazia em vez de falhar com mensagem clara.
- **Swagger UI sempre exposto** em `/docs`, inclusive com `NODE_ENV=production` (`apps/api/src/app.ts:28`).
- **Sem CORS, helmet, rate limit nem autenticação** (passo 0.6). `HOST` padrão `0.0.0.0`.
- **Invariantes de negócio só em comentário, sem garantia no banco nem em serviço:**
  - "no máximo uma `Person` com `isSelf`" (`schema.prisma:90`);
  - soma das shares = parcela e soma das parcelas = `totalCents` (`claude.MD`);
  - coerência entre `Transaction.kind` e `cardId`/`accountId` (um `CARD_EXPENSE` sem `cardId` é aceito pelo banco);
  - `closingDay`/`dueDay` entre 1 e 31, `amountCents` positivo.
- **`Invoice` não tem `userId`**: o isolamento por usuário depende sempre de passar pelo `Card`.
- **Relações sem `onDelete` explícito** (`Transaction.card`, `account`, `category`; `Installment.invoice`; `Share.person`; `Category.parent`): vale o padrão do Prisma, e apagar uma `Person` com shares vai falhar. Pode ser o desejado, mas não está registrado.
- **Dependências antigas:** não encontrei. Todas estão em versões majors recentes (Fastify 5, Prisma 7, zod 4, Vitest 5, ESLint 10, TypeScript 6). `pnpm outdated` não foi rodado.

## 9. Decisões implícitas que merecem ADR

| Decisão                                                        | Onde aparece                                                                                                   | Observação                                                                                                                 |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Dinheiro em centavos `Int`                                     | `schema.prisma` (`totalCents`, `amountCents`), `claude.MD` princípio 2                                         | Moeda única implícita (BRL); não há campo de moeda. `Int` vai até ~R$ 21 milhões                                           |
| Datas de calendário como `@db.Date` na timezone do usuário     | `schema.prisma` (`purchaseDate`, `dueDate`, `closingDate`, `paidOn`), `User.timezone`, `claude.MD` princípio 3 | Já `Task.dueAt`, `remindAt` e os `createdAt` são instantes (`DateTime` sem `@db.Date`). Vale registrar quando usar cada um |
| Fuso padrão `America/Manaus`                                   | `schema.prisma:21`                                                                                             | Definido por usuário, mas o padrão está fixo no schema                                                                     |
| Fatura identificada por `(cardId, dueDate)`                    | `schema.prisma:170`                                                                                            | Regra de alocação "a validar com 3 faturas reais" (`claude.MD`)                                                            |
| Resto de centavos na 1ª parcela                                | `claude.MD` (Parcelamento)                                                                                     | Ainda sem código                                                                                                           |
| Override manual de fatura na parcela                           | `schema.prisma:181`                                                                                            |                                                                                                                            |
| Divisão por parcela (Share por Installment), não por transação | `schema.prisma:190`                                                                                            | Afeta tamanho do banco e o resumo da fatura                                                                                |
| "Eu" como `Person` com `isSelf`                                | `schema.prisma:83-90`                                                                                          |                                                                                                                            |
| Soft delete só em `Transaction` (base do "desfaz")             | `schema.prisma:145`                                                                                            | Outras entidades usam `archivedAt` ou nada                                                                                 |
| Template de recorrência em JSON                                | `schema.prisma:230`                                                                                            | Sem validação de formato no banco                                                                                          |
| IDs UUID gerados pelo Prisma                                   | todos os models                                                                                                |                                                                                                                            |
| Client Prisma gerado dentro de `src/` e fora do git            | `schema.prisma:6`, `.gitignore:14`                                                                             | Exige `prisma generate` no install/CI (já está no `postinstall`)                                                           |
| `@jarvis/shared` exporta `.ts` cru e entra no bundle da API    | `packages/shared/package.json`, `apps/api/tsup.config.ts:10-11`                                                | Pode não funcionar igual no Metro (mobile)                                                                                 |
| Modelo padrão `claude-haiku-5-5`                               | `env.ts:13`                                                                                                    |                                                                                                                            |
| Porta 3333                                                     | `env.ts:6`, `.env.example`                                                                                     |                                                                                                                            |

---

## Aproveitar, refazer, falta

| Aproveitar como está                                                | Refazer / ajustar                                                                                | Falta                                                                                           |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Monorepo pnpm com `workspace:*` funcionando                         | Rodar `prettier --write` nos 6 arquivos fora do padrão                                           | Migration inicial e seed fictício (passo 0.5)                                                   |
| Validação de env com zod e testes dela                              | Commitar o schema e atualizar o comentário da linha 1                                            | Ligar o Prisma ao app (decorator/plugin) e checar banco no `/health`                            |
| `buildApp(env)` separado de `server.ts` (testável com `inject`)     | `prisma.config.ts`: falhar sem `DATABASE_URL` em vez de `''`                                     | Auth JWT, CORS, helmet, rate limit (0.6)                                                        |
| Fastify + zod type provider + Swagger                               | Esconder ou proteger `/docs` em produção                                                         | CI no GitHub Actions (0.7)                                                                      |
| Docker Compose do Postgres com healthcheck                          | Corrigir referências em `claude.MD` (`PASSO-A-PASSO.md`, `NOTES-setup-antigo.md`, `docs/adr/`)   | Toda a lógica de finanças: alocação, parcelas, divisão, resumo, quitação, receitas, recorrência |
| ESLint type-checked + Prettier + tsup + Vitest                      | Marcar no `passo-a-passo.md` o que já rodou                                                      | Tarefas/projetos e cálculo de progresso                                                         |
| `.gitignore` cobrindo `.env`, CSV, builds e gerados                 | Decidir invariantes do schema (isSelf único, kind × card/account, `onDelete`) antes da migration | Agente: SDK da Anthropic, loop de tool use, registry, `PendingAction`                           |
| Schema Prisma como base (valida e cobre finanças, tarefas e agente) |                                                                                                  | App mobile e web                                                                                |
|                                                                     |                                                                                                  | Dockerfile e deploy                                                                             |
|                                                                     |                                                                                                  | Tratamento de erros padronizado                                                                 |
|                                                                     |                                                                                                  | Pasta `docs/adr/` e os ADRs da seção 9                                                          |

## Divergências a resolver

O [`docs/produto.md`](produto.md) trouxe decisões novas que ainda não estão refletidas no `claude.MD`, no `passo-a-passo.md` nem no schema. Esses arquivos ficam como estão até cada decisão ser registrada.

| Divergência                                    | Onde aparece                                                                                                                                                                       | Onde será resolvida        |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Modelo local além do de nuvem                  | `produto.md` (risco de viabilidade técnica: "modelo local e no de nuvem") × `claude.MD` (Stack, IA: só Claude via `@anthropic-ai/sdk`)                                             | ADR do LLMProvider híbrido |
| `Invoice` com `userId` (multiusuário desde já) | `produto.md` (Requisitos) × `schema.prisma` (`Invoice` sem `userId`; ver seção 8)                                                                                                  | ADR de multiusuário        |
| Prazos de 3 e 8 semanas                        | `produto.md` (Meta de tempo: walking skeleton em 3 semanas; MVP com faturas, parcelas, voz e tarefas em 8) × `passo-a-passo.md` (tarefas só na Fase 4, depois de deploy e vitrine) | Story map                  |
