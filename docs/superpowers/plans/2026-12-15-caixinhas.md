# Caixinhas com partes: plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** caixinha (saldo do banco) com partes; destino da quitação (float, adiantamento, só quitar); adiantamento de fatura (do float ou de outro dinheiro); aviso de vencimento no Início.

**Architecture:** `SavingsBox` vira a caixinha; partes em `SavingsPart` (float = parte com `invoiceId`); adiantamentos em `InvoiceAdvance`; `Settlement.destination`. "No cofrinho" da fatura = parte de float + adiantamentos. Regras puras em `domain/`; uma migração SQL converte os dados sem mudar o "falta guardar" das faturas não pagas.

**Tech Stack:** Fastify, Prisma, PostgreSQL, zod, Vitest, React + Vite.

**Spec:** `docs/superpowers/specs/2026-12-15-caixinhas-e-partes-design.md`

Branch `feat/caixinhas` a partir da `main`; o primeiro commit leva o desenho e este plano. **Sem push nem PR**: o Samuel testa localmente primeiro.

## Global Constraints

- Dinheiro em centavos `Int`; valores de parte e saldo aceitam 0 (`balanceField`, já existe em `packages/shared/src/finance/savings.ts`).
- Datas `YYYY-MM-DD`; "hoje" no fuso do usuário (`today(tx, userId)`).
- Toda escrita em `inUserTransaction` com `audit(...)`; tudo filtra por `userId` (outro usuário → 404).
- Subtração automática nunca deixa parte ou saldo negativo: para em zero. Edição manual do saldo pode deixar o não separado negativo (sem 409).
- Nome de parte gerada: `Float <cartão até 20 chars, trimEnd> · vence <dd/mm>` (≤ 40).
- Aviso: até **3 dias** antes do vencimento, e depois dele enquanto não paga.
- Dados fictícios em testes, seeds e prints.
- Regras em `domain/` escritas com teste antes (autorizadas pelo desenho aprovado). A tool `tools/settle-share.ts` também está autorizada.

## Review Focus

1. Migração: para cada fatura não paga, `savedCents`/`toSaveCents` antes == depois. Teste na Tarefa 1.
2. Adiantar do float acima do valor da parte → 409 `EXCEEDS_PART`; desfazer devolve parte e saldo. Teste na Tarefa 3.
3. Quitação guardada no float, fatura paga, depois remover a quitação → parte e saldo param em 0, sem erro. Teste na Tarefa 3.
4. Saldo da caixinha atualizado abaixo da soma das partes → 200 e `unseparatedCents` negativo. Teste na Tarefa 2.
5. Fatura vencida e não paga aparece no aviso; paga não aparece. Teste na Tarefa 1 (domínio) e na Tarefa 6 (overview).

---

### Task 1: Modelo, migração e regras

**Files:** `apps/api/prisma/schema.prisma`; migration `apps/api/prisma/migrations/20261215120000_caixinhas/migration.sql`; `domain/float.ts`, `float.test.ts`, `domain/savings.ts`, `savings.test.ts`; Create `domain/due-reminder.ts`, `due-reminder.test.ts`; `savings/migration.test.ts`. Ajustar os chamadores de `floatOf` só o necessário para compilar (passando o que existe hoje) — a lógica nova é da Tarefa 2.

**Interfaces (produz):**

- Prisma: `SavingsBox` sem `invoiceId`, com `parts SavingsPart[]`. `SavingsPart { id, userId, boxId, name, amountCents, note?, invoiceId? @unique, archivedAt?, createdAt }` (`boxId` `onDelete: Cascade`, `invoiceId` `onDelete: Cascade`). `InvoiceAdvance { id, userId, invoiceId, amountCents, paidOn @db.Date, settlementId? @unique, fromPartId?, createdAt }` (`settlementId` e `fromPartId` com `onDelete: SetNull`). `enum SettlementDestination { FLOAT ADVANCE NONE }`; `Settlement.destination SettlementDestination @default(NONE)`.
- `floatOf({ totalCents, advancedCents, partCents, paid }): { savedCents, toSaveCents, surplusCents }` — `savedCents = advancedCents + partCents`, resto igual.
- `unseparatedOf(balanceCents: number, partCents: number[]): number` (pode ser negativo). `savingsTotals` continua somando `amountCents` das caixinhas.
- `dueReminders(invoices: ReminderInput[], today: string, days = 3): Reminder[]` com `ReminderInput = { invoiceId, cardName, dueDate, paid, totalCents, advancedCents, partCents, boxName: string | null }` e `Reminder = { invoiceId, cardName, dueDate, daysLeft, takeOutCents, boxName, payCents }`; `daysLeft = dueDate − today` em dias (negativo = vencida); entra se `!paid && daysLeft <= days`; `takeOutCents = partCents`; `payCents = max(totalCents − advancedCents, 0)`; ordem por `dueDate`.

- [ ] **Step 1: testes de domínio**: `float.test.ts` reescrito com `advancedCents`/`partCents`; `savings.test.ts`: `unseparatedOf(1000, [300, 200]) === 500`, `unseparatedOf(100, [300]) === -200`; `due-reminder.test.ts`: vence em 3 dias entra, em 4 não, hoje (0) entra, vencida há 2 dias (−2) entra, paga não entra, `payCents` desconta adiantamentos e nunca é negativo, ordem por vencimento.
- [ ] **Step 2:** ver falhar; implementar; ver passar.
- [ ] **Step 3: migration SQL** (`prisma migrate dev --create-only` num banco temporário e depois editado à mão), na ordem:
  1. cria enum, coluna `destination`, tabelas `SavingsPart` e `InvoiceAdvance`;
  2. para cada `(userId, accountId, ativo/arquivado)` dos cofrinhos atuais cria uma caixinha nova (`name = 'Caixinha'`, ou `'Sem conta'` se `accountId` nulo; `amountCents = SUM`; `updatedOn = MAX`; `archivedAt` = o do grupo) e copia cada cofrinho como parte dela (mesmo `name`, `amountCents`, `note`, `invoiceId`, `archivedAt`); apaga os cofrinhos antigos; tira a coluna `invoiceId` de `SavingsBox`;
  3. quitações de partes de pessoas com `isSelf = false`, em faturas com `paidAt IS NULL`:
     - fatura aberta (`closingDate > (now() AT TIME ZONE u.timezone)::date`): `destination = 'FLOAT'`; soma na parte de float da fatura; se não houver, cria a parte (nome da Global Constraints) na caixinha escolhida: a única caixinha ativa do usuário; com várias, a de `updatedOn` mais recente; sem nenhuma, cria uma caixinha `'Sem conta'` com saldo 0. **O saldo da caixinha não muda.**
     - fatura fechada: `destination = 'ADVANCE'` e um `InvoiceAdvance` por quitação (`amountCents`, `paidOn`, `settlementId`).
- [ ] **Step 4: teste da migração** em `savings/migration.test.ts` (mesmo método de hoje: recriar o estado antigo e rodar o SQL marcado): monta duas faturas abertas (uma com cofrinho, outra sem), uma fechada não paga e uma paga, com quitações da Ana e do "Eu"; confere: caixinha por conta com saldo = soma; partes com os nomes antigos; a parte de float da fatura aberta soma as quitações da Ana e o saldo da caixinha não mudou; fatura fechada ganhou adiantamentos; paga e "Eu" ficaram `NONE`; e, para cada fatura não paga, `advanced + part` == `quitações + cofrinho` de antes (Review Focus 1).
- [ ] **Step 5:** `pnpm test && pnpm typecheck && pnpm lint && pnpm format:check`; commit `feat: caixinhas com partes, adiantamentos e regras do aviso`.

### Task 2: API de caixinhas, partes e float da fatura

**Files:** `packages/shared/src/finance/savings.ts`, `invoices.ts`, `catalog.ts` (enum do desfazer); `savings/savings.repository.ts`, `savings.routes.ts`, `savings.routes.test.ts`; Create `savings/parts.repository.ts`; `invoices/float.repository.ts`, `invoices.repository.ts`, `invoices.routes.ts`, `float.routes.test.ts`; `write.ts`; `undo/undo.repository.ts`; `tools/undo-last.ts` (descrição de `SavingsPart`).

**Interfaces:**

- Consome: `floatOf`, `unseparatedOf`, `savingsTotals` (Tarefa 1).
- Shared: `boxInput { name, accountId, note? }`; `boxBalanceInput { amountCents: balanceField, updatedOn? }`; `partInput { name: nameField, amountCents: balanceField, note? }`; `moveInput { fromPartId: uuid | null, toPartId: uuid | null, amountCents: centsField }` (`null` = não separado; os dois `null` → 400); `partResponse { id, name, amountCents, note, invoice: { id, cardName, dueDate, toSaveCents, surplusCents } | null }`; `boxResponse { id, name, accountId, accountName, amountCents, updatedOn, note, unseparatedCents, parts }` (partes por valor desc); `savingsResponse { totalCents, byAccount, boxes }`; `invoiceFloatInput { boxId: uuid, amountCents: balanceField }`. `floatFields` ganha `advancedCents`. Detalhe da fatura: `savingsBox` sai; entra `floatPart: { id, boxId, boxName, accountName, amountCents } | null`.
- Rotas: `GET /api/savings`; `POST /api/savings` (201, `boxInput` + `amountCents`, `updatedOn?`); `PUT /api/savings/:id` (`boxInput`); `PUT /api/savings/:id/balance`; `POST /api/savings/:id/archive` (204, arquiva as partes junto); `POST /api/savings/:id/parts` (201); `PUT /api/parts/:id`; `POST /api/parts/:id/archive` (204); `POST /api/savings/:id/move` (200, devolve a caixinha); `PUT /api/invoices/:id/float` (200, detalhe; substitui `PUT /api/invoices/:id/savings`).
- `defaultFloatBox(tx, userId): Promise<{ id } | null>` em `parts.repository.ts`: caixinha da última parte de float criada (ativa); senão a única ativa; senão a de `updatedOn` mais recente; senão `null`. Usada nas Tarefas 3 e 5.
- Auditoria: `entityType` `'SavingsBox'` e `'SavingsPart'`, payload = estado anterior dos registros tocados (uma ação pode tocar parte e caixinha: guardar os dois). O pagamento da fatura guarda a parte e a caixinha anteriores.

- [ ] **Step 1: testes** em `savings.routes.test.ts`: criar caixinha e partes; `unseparatedCents` = saldo − partes; atualizar saldo abaixo das partes → 200 e negativo (Review Focus 4); editar parte não mexe no saldo; mover de parte para parte, de parte para não separado e do não separado para parte (saldo igual); mover mais do que a origem tem → 409 `EXCEEDS_PART`; arquivar parte devolve o valor ao não separado; arquivar caixinha some do total; desfazer cada uma; conta arquivada ou de outro usuário → 404; outro usuário → 404.
- [ ] **Step 2: testes** em `float.routes.test.ts`: "no cofrinho" = parte + adiantamentos (lista, detalhe e `/api/overview` iguais); `PUT /float` cria a parte com o nome gerado e soma a diferença no saldo da caixinha; segundo PUT com valor menor tira a diferença do saldo; PUT com outra caixinha move a parte (saldo de uma cai, da outra sobe); pagar arquiva a parte e tira o valor do saldo (parando em 0); desfazer o pagamento devolve parte e saldo; fatura paga → 409 `ALREADY_PAID`; `ACCOUNT_IN_USE` continua valendo para caixinhas ativas.
- [ ] **Step 3:** ver falhar; implementar. A web pode quebrar no typecheck: faça só o mínimo para compilar e passar (Tarefas 4 e 5 refazem as telas).
- [ ] **Step 4:** checagens completas; commit `feat: api de caixinhas, partes e float da fatura`.

### Task 3: Adiantamentos e destino da quitação

**Files:** `packages/shared/src/finance/invoices.ts`; Create `invoices/advances.repository.ts`, `advances.routes.test.ts`; `invoices/invoices.repository.ts` (`settleShareIn`, `removeSettlement`), `invoices.routes.ts`; `undo/undo.repository.ts`; `write.ts`; `tools/settle-share.ts`, `settle-share.test.ts`, `tools/undo-last.ts`.

**Interfaces:**

- Consome: `defaultFloatBox`, helpers de parte (Tarefa 2).
- Shared: `createAdvanceInput { amountCents: centsField, paidOn?, from: 'FLOAT' | 'OTHER' }`; detalhe da fatura ganha `advances: { id, amountCents, paidOn, fromFloat: boolean, settlementId: string | null }[]`; `createSettlementInput` ganha `destination?: 'FLOAT' | 'ADVANCE' | 'NONE'` (padrão `'NONE'` na API) e `boxId?: uuid`.
- Rotas: `POST /api/invoices/:id/advances` (201, detalhe); `DELETE /api/advances/:id` (204).
- `applyDestination(tx, userId, settlement, destination, boxId?)` e `revertDestination(tx, userId, settlementId)` em `advances.repository.ts`; `settleShareIn` recebe `destination`/`boxId` e chama `applyDestination`; `removeSettlement` chama `revertDestination` antes de apagar.
- Regras: `FLOAT` numa fatura sem parte usa `boxId` ou `defaultFloatBox`; sem caixinha nenhuma → 409 `NO_BOX`. Fatura paga, ou share sem fatura → destino vira `NONE` sem erro. `ADVANCE` cria `InvoiceAdvance` com `settlementId`. Reverter: tira da parte e do saldo parando em 0 (Review Focus 3), ou apaga o adiantamento.
- `entityType 'InvoiceAdvance'`; o desfazer de uma quitação (simples ou em lote da tool) desfaz o destino pelo estado guardado.
- Tool `settle_share`: aceita `destination?` nos args; padrão `FLOAT` quando há caixinha, senão `NONE`; o resumo fica `Registrar R$ 40,00 pagos por Ana no BB, em 1 compra. Não fica nada em aberto. Guardar no float da fatura (caixinha Conta Banco). Confirma?` (com `NONE`: sem a frase de destino; com `ADVANCE`: `Adiantar a fatura.`). Cada quitação do lote vai para o float da sua fatura.

- [ ] **Step 1: testes** em `advances.routes.test.ts`: adiantar `OTHER` reduz `toSaveCents`; adiantar `FLOAT` tira da parte e do saldo, `savedCents` igual; `FLOAT` acima da parte → 409 `EXCEEDS_PART` (Review Focus 2); remover e desfazer devolvem parte e saldo; quitar com `FLOAT` soma na parte e no saldo (cria a parte se preciso, na `defaultFloatBox`); `ADVANCE` cria adiantamento; `NONE` não mexe; fatura paga → `NONE`; remover quitação `FLOAT` depois de pagar a fatura → 204 e nada negativo (Review Focus 3); desfazer quitação `FLOAT`; outro usuário → 404.
- [ ] **Step 2: testes** em `settle-share.test.ts`: resumo com destino padrão; sem caixinha, resumo sem destino; lote em duas faturas soma em duas partes.
- [ ] **Step 3:** ver falhar; implementar; checagens; commit `feat: adiantamento de fatura e destino da quitação`.

### Task 4: Tela Cofrinhos com caixinhas e partes

**Files:** `apps/web/src/savings/SavingsPage.tsx`, `SavingsPage.test.tsx`, `SavingsForm.tsx`; Create `savings/BoxCard.tsx`, `savings/PartForm.tsx`, `savings/MoveForm.tsx`; `lib/types.ts`; `styles.css`.

**Interfaces:** consome as rotas e tipos da Tarefa 2.

- [ ] **Step 1: testes**: total e por conta; cada caixinha com saldo, data, partes em ordem e "Não separado" por último; não separado negativo mostra "faltam R$ X nas partes" (classe de alerta); parte de float mostra "fatura · falta guardar X"; Atualizar saldo manda `PUT /balance`; Nova parte e editar parte; Mover entre partes com origem/destino incluindo "Não separado"; arquivar com confirmação e desfazer; sem contas → link para `/cadastros`; esconder valores.
- [ ] **Step 2:** ver falhar; implementar; checagens; commit `feat(web): caixinhas com partes`.

### Task 5: Fatura: float, adiantar e destino da quitação

**Files:** `apps/web/src/invoices/FloatPanel.tsx`, `FloatPanel.test.tsx`, `InvoiceItem.tsx`, `InvoicesPage.test.tsx`; Create `invoices/AdvanceForm.tsx`, `invoices/SettleForm.tsx`; `test/overview.ts`; `ui/HideValues.test.tsx` se precisar.

- [ ] **Step 1: testes**: painel mostra "No cofrinho", adiantado e a parte (caixinha e valor); **Atualizar float** escolhe caixinha e valor → `PUT /float`; **Adiantar** com "Do float desta fatura" marcado quando a parte tem valor e "De outro dinheiro" → `POST /advances` com `from`; lista de adiantamentos com remover; **Quitar** abre o formulário com valor, data e destino (Guardar no float marcado, com a caixinha padrão quando a fatura não tem parte; Adiantar; Só quitar) → `POST /shares/:id/settlements` com `destination` e `boxId`; fatura paga não pergunta destino.
- [ ] **Step 2:** ver falhar; implementar; checagens; commit `feat(web): float, adiantamento e destino da quitação na fatura`.

### Task 6: Aviso no Início

**Files:** `packages/shared/src/finance/overview.ts`; `reports/overview.repository.ts`, `overview.routes.test.ts`; Create `apps/web/src/home/DueReminders.tsx`, `DueReminders.test.tsx`; `home/StartPage.tsx`; `test/overview.ts`.

**Interfaces:** consome `dueReminders` (Tarefa 1). `overviewResponse` ganha `reminders: Reminder[]` (campos da Tarefa 1).

- [ ] **Step 1: testes** de rota: fatura vencendo em 2 dias com parte e adiantamento aparece com `takeOutCents` e `payCents`; vencida e não paga aparece com `daysLeft < 0`; paga não aparece (Review Focus 5). Web: textos `BB vence em 2 dias: tire R$ 269,50 da caixinha Conta Banco e pague R$ 300,00.`, `BB vence amanhã: pague R$ 300,00.` (sem parte), `BB vence hoje: …`, `BB venceu há 2 dias: …`; o aviso leva à fatura; esconder valores.
- [ ] **Step 2:** ver falhar; implementar; checagens; commit `feat: aviso de vencimento no Início`.

### Task 7: README

- [ ] Atualizar o bullet "Cofrinhos" do README (caixinha com partes, destino da quitação, adiantamento, aviso de vencimento); commit `docs: caixinhas no README`. Sem push.
