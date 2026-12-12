# Gastos constantes: plano

> Execução inline nesta sessão, teste antes do código. Commits só quando pedidos.

**Spec:** `docs/superpowers/specs/2026-12-12-constantes-e-float-design.md`, seção 1.

## Restrições

Dinheiro em centavos (`Int`). Datas `YYYY-MM-DD`, "hoje" em `User.timezone`. Toda função recebe `userId` primeiro. Toda escrita passa por `inUserTransaction`. Dados de teste fictícios.

## Tarefas

### 1. Regra de datas e migration

- `domain/recurrence.ts`: `dueMonthly(nextDate, dayOfMonth, today): { due: string[]; next: string }`.
- Testes: nada vencido; vence hoje; vários meses; dia 31 em fevereiro volta a 31 em março; virada de ano.
- `RecurringRule.nextDate DateTime @db.Date` + migration.

### 2. API

- `shared/finance/recurring.ts`: `createRecurringInput` (cardId, description, merchant?, totalCents, note?, categoryId?, split?, startDate), `updateRecurringInput` (o mesmo sem startDate), `recurringResponse` (id, cardId, cardName, cardArchived, description, totalCents, dayOfMonth, nextDate, shares).
- `recurring/recurring.repository.ts`: `launchDue`, `listRules`, `createRule`, `updateRule`, `endRule`. Rotas `GET/POST /api/recurring`, `PUT /api/recurring/:id`, `POST /api/recurring/:id/end`.
- `launchDue` antes das leituras de gastos, faturas, Início, relatórios e regras, e antes de editar ou encerrar.
- `undo`: criar regra entra no desfazer (remove os lançamentos e desativa a regra).
- Testes: lança os meses atrasados uma vez só; futuro não lança; gasto removido não volta; editar vale só para os próximos; encerrar; cartão arquivado não lança; desfazer; outro usuário não vê nem altera; soma de divisão inválida não grava.

### 3. Web

- `ExpenseForm`: caixa **Repete todo mês** (esconde parcelas, grava em `/api/recurring`); modo de edição de regra, sem data.
- `RecurringList` dentro de `ExpensesSection`: Editar e Encerrar.
- Testes: cria constante; lista, edita e encerra.

### 4. Verificação

Lint, typecheck, testes, build, e conferência em Chrome headless com usuário fictício.

## Decisões além do desenho

- A data inicial pode estar no máximo 24 meses no passado, para um erro de digitação no ano não lançar centenas de gastos.
- Ao editar uma regra, a divisão abre como valor por pessoa, igual à edição de um gasto.
