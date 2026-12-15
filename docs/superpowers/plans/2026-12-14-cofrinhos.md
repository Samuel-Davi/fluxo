# Cofrinhos: plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cofrinhos com descrição, conta, saldo, data e observação numa tela própria; o float da fatura vira um cofrinho ligado a ela.

**Architecture:** tabela `SavingsBox` (foto do saldo) substitui `FloatDeposit`. A fatura lê o saldo do cofrinho ligado no lugar da soma dos depósitos; o resto da regra do float fica igual. Rotas novas em `/api/savings` e `/api/accounts`; tela `/cofrinhos` na web.

**Tech Stack:** Fastify, Prisma, PostgreSQL, zod, Vitest, React + Vite.

**Spec:** `docs/superpowers/specs/2026-12-14-cofrinhos-design.md`

Branch `feat/cofrinhos`, a partir da `main`. O primeiro commit leva o desenho e este plano.

## Global Constraints

- Dinheiro em centavos `Int`. Saldo de cofrinho aceita 0: `z.number().int().min(0).max(100_000_000)` (o `centsField` exige ≥ 1).
- Datas `YYYY-MM-DD`; sem data = hoje em `User.timezone` (`today(tx, userId)` de `refs.ts`).
- Toda escrita dentro de `inUserTransaction` e com `audit(...)`; toda leitura e escrita filtra por `userId` (outro usuário recebe 404).
- Dados fictícios em testes, seeds e prints.
- Regras de domínio (`domain/float.ts`, `domain/savings.ts`) escritas com teste antes; autorizadas pelo desenho aprovado.

## Review Focus

1. Cofrinho da fatura arquivado à mão e depois "Atualizar cofrinho": volta do arquivo com o novo saldo, sem erro de unicidade. Teste na Tarefa 3.
2. Pagar a fatura e desfazer: saldo anterior e `archivedAt` do cofrinho ligado voltam exatamente. Teste na Tarefa 3.
3. Saldo acima do total da fatura: grava e mostra sobra, sem 409. Teste na Tarefa 3.
4. Migração com fatura aberta com depósitos, fatura paga com depósitos e fatura sem depósitos. Teste na Tarefa 2.
5. Arquivar conta usada por cofrinho ativo: 409 com os nomes dos cofrinhos; conta arquivada some do formulário. Teste na Tarefa 1.

---

### Task 1: Contas em Cadastros

**Files:**

- Modify: `packages/shared/src/finance/catalog.ts`, `apps/api/src/modules/finance/catalog/catalog.repository.ts`, `catalog.routes.ts`, `catalog.routes.test.ts`
- Create: `apps/web/src/catalog/AccountsSection.tsx`; Modify: `CatalogPage.tsx`, `CatalogPage.test.tsx`

**Interfaces:**

- Produces: `createAccountInput = z.object({ name: nameField, kind: accountKind.default('SAVINGS') })`; `createAccount(prisma, userId, input): Promise<AccountResponse>`; `archiveAccount(prisma, userId, id): Promise<void>`. Rotas `POST /api/accounts` (201), `POST /api/accounts/:id/archive` (204).

- [ ] **Step 1: testes de rota** em `catalog.routes.test.ts`:
  - `cria conta com tipo Poupança por padrão` → 201, `{ name: 'Conta Teste', kind: 'SAVINGS' }`, aparece em `GET /api/accounts`.
  - `nome repetido` → 409 `DUPLICATE_ACCOUNT` (o `@@unique([userId, name])` já existe; tratar o P2002 como a categoria faz).
  - `arquivar some da lista` → 204 e `GET /api/accounts` sem ela.
  - `não arquiva conta com cofrinho ativo` → 409 `ACCOUNT_IN_USE`, mensagem com o nome do cofrinho. Este teste cria o cofrinho direto pelo `ctx.app.prisma.savingsBox` e fica `it.todo` até a Tarefa 2 criar a tabela.
  - `conta só com entradas arquiva normalmente` → 204.
  - `outro usuário` → 404 ao arquivar.
- [ ] **Step 2:** rodar `pnpm --filter api exec vitest run catalog` e ver falhar.
- [ ] **Step 3:** implementar repositório e rotas.
- [ ] **Step 4:** teste da web em `CatalogPage.test.tsx`: seção "Contas" lista, cria (nome e tipo) e arquiva com confirmação. Implementar `AccountsSection` seguindo `CategoriesSection`.
- [ ] **Step 5:** `pnpm test && pnpm typecheck && pnpm lint` verdes; commit `feat: contas em cadastros`.

### Task 2: Tabela, migração e regras de domínio

**Files:**

- Modify: `apps/api/prisma/schema.prisma`; Create: `apps/api/prisma/migrations/20261214200000_savings/migration.sql`
- Modify: `apps/api/src/modules/finance/domain/float.ts`, `float.test.ts`; Create: `domain/savings.ts`, `domain/savings.test.ts`
- Create: `apps/api/src/modules/finance/savings/migration.test.ts`

**Interfaces:**

- Produces: modelo `SavingsBox` com os campos da tabela do desenho (`accountId` com `onDelete: Restrict`, `invoiceId @unique` com `onDelete: Cascade`, `@@index([userId, archivedAt])`). Relações `Account.savings`, `Invoice.savings SavingsBox?`, `User.savings`.
- `floatOf({ totalCents, settledCents, boxCents, paid }): Float` (só o nome `depositedCents` → `boxCents` muda).
- `savingsTotals(boxes: { accountId: string | null; amountCents: number }[]): { totalCents: number; byAccount: { accountId: string | null; totalCents: number }[] }`, `byAccount` em ordem decrescente de total, sem contas com total 0.

- [ ] **Step 1: testes de domínio**: `float.test.ts` com o campo renomeado, mesmos casos. `savings.test.ts`: lista vazia → `{ totalCents: 0, byAccount: [] }`; duas contas e um sem conta somam por conta; conta com só cofrinhos de saldo 0 não aparece.
- [ ] **Step 2:** ver falhar; implementar; ver passar.
- [ ] **Step 3: migration SQL** (escrita à mão depois do `prisma migrate dev --create-only`):
  1. cria `SavingsBox`;
  2. para cada `Invoice` com `status = 'OPEN'` e depósitos: insere um cofrinho com `name = 'Float ' || card.name || ' · vence ' || to_char(dueDate, 'DD/MM')`, `amountCents = SUM`, `updatedOn = MAX(date)`, `accountId = NULL`, `userId` da fatura;
  3. `DROP TABLE "FloatDeposit"`.
- [ ] **Step 4: teste da migração** em `savings/migration.test.ts`: aplica o SQL do passo 2 sobre um banco com as três faturas do Review Focus 4 (criadas antes do drop) e confere: aberta vira um cofrinho com a soma e a data do último depósito; paga e sem depósitos não geram nada. Se rodar SQL de migração no teste for caro demais neste setup, isolar o passo 2 numa função SQL e testar só ela; anotar a escolha no PR.
- [ ] **Step 5:** commit `feat: tabela de cofrinhos e migração do float`.

### Task 3: API de cofrinhos e fatura

**Files:**

- Create: `packages/shared/src/finance/savings.ts` (e exportar em `packages/shared/src/index.ts`); Modify: `packages/shared/src/finance/invoices.ts`, `catalog.ts` (enum do `undoResponse`)
- Create: `apps/api/src/modules/finance/savings/savings.repository.ts`, `savings.routes.ts`, `savings.routes.test.ts`
- Modify: `invoices/invoices.repository.ts`, `invoices/invoices.routes.ts`, `invoices/float.repository.ts`, `invoices/float.routes.test.ts`, `write.ts`, `undo/undo.repository.ts`, `apps/api/src/app.ts`

**Interfaces:**

- Consumes: `savingsTotals`, `floatOf` (Tarefa 2).
- Shared:
  - `balanceField = z.number().int().min(0).max(100_000_000)`
  - `savingsBoxInput = z.object({ name: nameField, accountId: z.uuid(), amountCents: balanceField, updatedOn: dateField.optional(), note: z.string().trim().max(200).optional() })`
  - `invoiceSavingsInput = z.object({ accountId: z.uuid(), amountCents: balanceField, updatedOn: dateField.optional() })`
  - `savingsBoxResponse = { id, name, accountId: string|null, accountName: string|null, amountCents, updatedOn, note: string|null, invoice: { id, cardName, dueDate, toSaveCents, surplusCents } | null }`
  - `savingsResponse = { totalCents, byAccount: { accountId: string|null, accountName: string|null, totalCents }[], boxes: savingsBoxResponse[] }`, boxes ordenados por `amountCents` desc, depois `name`.
  - `invoiceDetailResponse`: sai `deposits`, entra `savingsBox: { id, accountId: string|null, accountName: string|null, amountCents, updatedOn } | null` (só o ativo).
  - `depositResponse` e `createDepositInput` saem.
- Rotas: `GET /api/savings`, `POST /api/savings` (201), `PUT /api/savings/:id`, `POST /api/savings/:id/archive` (204), `PUT /api/invoices/:id/savings` (200, devolve o detalhe da fatura).
- Auditoria: `entityType: 'SavingsBox'`; `create` sem payload; `update` e `archive` (`action: 'update'`) com payload `{ name, accountId, amountCents, updatedOn, note, archivedAt }` anterior. Pagamento da fatura: payload `{ settlementIds, savingsBox?: { id, amountCents, updatedOn, archivedAt } }`.

- [ ] **Step 1: testes** em `savings.routes.test.ts`:
  - cria, lista com total e por conta, edita (troca o saldo, não soma), arquiva (sai do total);
  - conta de outro usuário ou arquivada → 404;
  - desfazer criação apaga; desfazer edição volta valor, data e observação; desfazer arquivo devolve à lista;
  - outro usuário: 404 em editar e arquivar, lista vazia.
- [ ] **Step 2: testes** reescritos em `float.routes.test.ts` (troca de `save` por `PUT /api/invoices/:id/savings`):
  - "no cofrinho" = quitações + saldo; aparece igual na lista de faturas e no `/api/overview`;
  - criar pela fatura gera o nome `Float <cartão> · vence <dd/mm>` e aparece em `GET /api/savings` com `invoice.toSaveCents`;
  - segundo PUT troca o saldo do mesmo cofrinho (um só por fatura);
  - saldo acima do total → 200 e `surplusCents > 0` (Review Focus 3);
  - arquivado à mão e depois PUT → volta do arquivo com o novo saldo (Review Focus 1);
  - pagar zera e arquiva o cofrinho; desfazer devolve saldo, data e `archivedAt: null` (Review Focus 2);
  - PUT em fatura paga → 409 `ALREADY_PAID`;
  - outro usuário: 404.
- [ ] **Step 3:** ver falhar; implementar. `listInvoices` troca o `groupBy` de depósitos por `savingsBox.findMany({ where: { userId, archivedAt: null, invoiceId: { not: null } } })`. O `undoLast` troca `'FloatDeposit'` por `'SavingsBox'` na lista de tipos, então entradas antigas de depósito são ignoradas.
- [ ] **Step 4:** tirar o `it.todo` da Tarefa 1 e fazê-lo passar.
- [ ] **Step 5:** `pnpm test && pnpm typecheck && pnpm lint`; commit `feat: api de cofrinhos e cofrinho da fatura`.

### Task 4: Web

**Files:**

- Create: `apps/web/src/savings/SavingsPage.tsx`, `SavingsPage.test.tsx`, `SavingsForm.tsx`
- Modify: `apps/web/src/App.tsx`, `Layout.tsx`, `lib/types.ts`, `invoices/FloatPanel.tsx`, `FloatPanel.test.tsx`, `InvoicesPage.test.tsx`, `test/overview.ts`, `ui/HideValues.test.tsx`, `styles.css`

**Interfaces:**

- Consumes: rotas e tipos da Tarefa 3.
- Rota `/cofrinhos`; aba `{ to: '/cofrinhos', label: 'Cofrinhos', title: 'Cofrinhos', icon: <ícone de cofrinho, adicionar em Icon.tsx> }`.

- [ ] **Step 1: testes** em `SavingsPage.test.tsx`:
  - mostra total, linha por conta e cada cofrinho com conta, data e observação, na ordem da API;
  - cofrinho de fatura mostra "fatura · falta guardar X";
  - migrado mostra "sem conta";
  - Novo e editar abrem o formulário; salvar manda `POST`/`PUT` com centavos; arquivar pede confirmação e oferece desfazer (`useUndo`);
  - sem nenhuma conta: link "Cadastre uma conta" para `/cadastros`;
  - valores escondidos com "esconder valores".
- [ ] **Step 2: testes** em `FloatPanel.test.tsx`: "Atualizar cofrinho" manda `PUT /api/invoices/:id/savings` com conta e valor; mostra a conta do cofrinho; sem contas, mostra o link; a lista de depósitos sai.
- [ ] **Step 3:** ver falhar; implementar.
- [ ] **Step 4:** verificar no navegador (preview, 360 px e desktop) a tela Cofrinhos, o painel da fatura e a linha do Início; print com dados fictícios para o PR.
- [ ] **Step 5:** `pnpm test && pnpm typecheck && pnpm lint && pnpm format:check`; commit `feat: tela de cofrinhos`.

### Task 5: Documentação e PR

- [ ] README: trocar "Cofrinho da fatura" por "Cofrinhos" (saldo por conta e o float da fatura). Marcar no `passo-a-passo.md` se houver item.
- [ ] Commit `docs: cofrinhos no README`; push e PR para a `main` com o que mudou, como testar e o print.
