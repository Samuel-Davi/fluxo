# Fase 3 — Finanças completas: plano

**Objetivo:** fatura por vencimento, parcelas, divisão, quitação, entradas, alterar, remover, desfazer e telas de fatura (`docs/story-map.md`, Fase 3; `passo-a-passo.md`, 2.1 a 2.9, 2.5b, R1 e 6.2).

**Quem implementa:** o dono do projeto pediu, em 12/12/2026, que os agentes façam a fase inteira, inclusive `domain/**` e telas (exceção explícita à regra do `CLAUDE.md`), sem aprovação entre as tarefas. Cada tarefa roda numa sessão própria, uma por vez, na branch `fase-3`.

**Fora:** recorrência ("constante"), job diário de faturas, tools do agente, comandos por texto, vitrine (3.5 e 3.6), telas de cartões e pessoas.

## Regras para todas as tarefas

- Ler `CLAUDE.md` e `docs/adr/0001` a `0003`. Dinheiro em `Int` de centavos, nunca float. Datas de calendário são texto `YYYY-MM-DD` no domínio e `@db.Date` no banco. "Hoje" usa `User.timezone`.
- TDD: teste falhando antes do código. No fim, `pnpm test && pnpm typecheck && pnpm lint && pnpm format:check && pnpm build` sem erro.
- Repositório público: só dados fictícios. Nunca imprimir `.env`.
- Banco local: `pnpm db:up` (porta 5431). As portas 3333 e 5173 são de outros projetos: use `PORT=3334`, `API_URL=http://localhost:3334`, porta 5174 e `APP_ORIGIN=http://localhost:5174`. Encerre só processos que você mesmo iniciou, pelo PID; não toque em containers de outros projetos.
- Trabalhar na pasta e na branch atuais (`fase-3`): não trocar de branch, não fazer push, não abrir PR. Commits convencionais, só com os próprios arquivos, terminando com `Co-Authored-By: Claude <noreply@anthropic.com>`.
- Decisão não coberta aqui: escolher a opção mais simples que respeite o `CLAUDE.md` e anotar na seção "Decisões tomadas na execução", no fim deste arquivo.

## Review Focus

1. Fechamento ou vencimento no dia 29, 30 ou 31 e fevereiro: cada parcela cai numa fatura diferente, sem pular nem repetir mês.
2. Divisão em várias parcelas: soma das shares = parcela, soma das parcelas = total, soma por pessoa = parte dela no total, nada negativo.
3. Alterar ou remover gasto com quitação é recusado (409) sem mudar nada; desfazer duas vezes não reverte duas vezes a mesma ação.
4. Um usuário nunca lê nem altera fatura, share, quitação, entrada ou pessoa de outro.
5. Duas compras simultâneas na mesma fatura nova não duplicam a fatura nem falham.

## Task 1: domínio puro (modelo: Opus)

`apps/api/src/modules/finance/domain/`, sem I/O, com testes tabelados.

- `calendar.ts`: `todayIn(timezone: string, now: Date): string`; `dayInMonth(year: number, month: number, day: number): string` (limita ao último dia do mês).
- `allocation.ts`: `allocateInvoice(purchaseDate: string, closingDay: number, dueDay: number, monthsAhead = 0): { closingDate: string; dueDate: string }`. Compra antes do fechamento do mês (dia limitado ao mês) entra nele; no dia ou depois, no mês seguinte. O mês do vencimento é o do fechamento se `dueDay > closingDay`, senão o seguinte (pelos dias configurados, para duas faturas nunca terem o mesmo vencimento). `monthsAhead` desloca pelo mês, recalculando o limite do dia.
- `installments.ts`: `splitInstallments(totalCents: number, count: number): number[]`, resto na 1ª; erro se `totalCents < count`.
- `split.ts`: `type Split = { mode: 'equal'; personIds: string[] } | { mode: 'amounts'; entries: { personId: string; amountCents: number }[] } | { mode: 'percent'; entries: { personId: string; basisPoints: number }[] } | { mode: 'rest'; restPersonId: string; entries: { personId: string; amountCents: number }[] }`.
  `splitTotal(totalCents, split): Map<string, number>` (percentual soma 10000; valores somam o total; "resto" não fica negativo; pessoa repetida é erro; partes zero são omitidas).
  `splitByInstallment(installmentCents: number[], totals: Map<string, number>): Map<string, number>[]`: para cada parcela, cada pessoa recebe a fração proporcional do que ainda lhe resta, e os centavos que sobram vão para as maiores frações.
- Erros de domínio tipados (`DomainError` com `code`), convertidos em 400 pelo `error-handler`.

## Task 2: API (modelo: Opus)

Schemas em `packages/shared/src/finance/`; `repository/` e rotas em `modules/finance/`; regras só pelo domínio da Task 1. Toda escrita numa `prisma.$transaction` com `AuditLog`.

- `POST /api/expenses`: ganha `installmentCount` (1 a 48, padrão 1), `split` (padrão: tudo para a pessoa `isSelf`) e `categoryId?`; `purchaseDate` opcional (hoje do usuário). Gera parcelas, shares e faturas (upsert por cartão + vencimento).
- `GET /api/expenses?from&to&cardId&merchant`, `GET /api/expenses/:id`, `PATCH /api/expenses/:id`, `DELETE /api/expenses/:id` (soft delete). Mudar valor, data, cartão, parcelas ou divisão regenera tudo; com quitação, `409 HAS_SETTLEMENTS`, inclusive no DELETE.
- `PATCH /api/installments/:id` `{ dueDate }`: ajuste manual da fatura de uma parcela.
- `GET /api/invoices?cardId` (com total, pago e falta) e `GET /api/invoices/:id?personId` (totais, por pessoa e itens com shares).
- `POST /api/shares/:id/settlements` `{ amountCents, paidOn?, note? }`; recusa valor maior que o que falta, mesmo com duas chamadas simultâneas.
- `POST /api/undo`: reverte a última ação ainda não desfeita (criar, alterar, remover, quitar, ajustar fatura); sem nada a desfazer, 404.
- Entradas: `GET/POST /api/incomes`, `PATCH/DELETE /api/incomes/:id` (`Transaction` `INCOME` numa `Account`, 1 parcela); `GET /api/accounts`; `GET/POST /api/categories`.
- `GET /api/reports/spending?from&to&groupBy=merchant|category|person`.
- Passo 2.5b: script idempotente `pnpm --filter @fluxo/api db:backfill` que gera parcela, share "eu" e fatura para os gastos antigos sem parcela.

## Task 3: web (modelo: Sonnet)

`apps/web/src/`, no padrão atual (`api.fetch` do `useAuth`, mobile-first, alvos de 44 px, testes com React Testing Library).

- Navegação: Gastos, Faturas, Entradas; rotas carregadas sob demanda (`React.lazy`).
- Gasto: número de parcelas e divisão (só eu, igual, valor, percentual, resto para mim) com as pessoas de `GET /api/people`; editar e remover (com confirmação).
- Faturas: filtros por cartão, fatura e responsável; total, pago e falta; quitar (valor preenchido com o que falta); ajustar a fatura de uma parcela.
- Entradas: formulário e lista. Botão "Desfazer" depois de cada escrita.
- Estados de carregando, vazio e erro; nenhum envio duplicado.

## Task 4: índices e EXPLAIN (modelo: Haiku)

- `apps/api/scripts/seed-volume.ts`: 10 mil+ transações fictícias com parcelas e shares, num banco separado `fluxo_bench` (nunca no `fluxo`).
- Medir com `EXPLAIN ANALYZE` a consulta do resumo da fatura antes e depois de um índice; criar migration só se o índice ajudar; registrar os números em `docs/adr/0013-indices-do-resumo-da-fatura.md`.
- README: o que a Fase 3 entrega e como rodar o backfill.

## Task 5: revisão, teste local e PR (sessão principal)

Revisão da branch com Opus; corrigir o que for crítico ou importante; testes; conferir as telas no Chrome com o usuário fictício; abrir o PR.

## Decisões tomadas na execução

**Task 1**

- `DomainError` fica em `core/errors/domain-error.ts`: o `core` não importa de `modules/`. Códigos: `INVALID_INSTALLMENTS` e `INVALID_SPLIT`.
- Divisão igual, percentual e por parcela usam o mesmo arredondamento (`domain/proportional.ts`): cada parte para baixo, centavos que sobram para as maiores frações, empate para quem vem antes. Na divisão igual, os primeiros da lista pagam o centavo a mais.
- Divisão com "resto para mim": repetir a pessoa do resto nas entradas é erro (pessoa repetida).
- Fechamento e vencimento podem cair no mesmo dia em fevereiro (ex.: dias 29 e 30), por decidir o mês pelos dias configurados.
- `allocateInvoice` não valida os dias (1 a 31) nem o formato da data: isso é do zod na borda da API.
