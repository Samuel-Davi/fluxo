# Análise e Início: plano (parte 1 de 2)

> **Para quem executa:** usar `superpowers:executing-plans` ou `superpowers:subagent-driven-development`. Teste antes do código. Commits só quando o Samuel pedir (como nos planos anteriores). O PR sai junto com as categorias, numa branch só.

**Objetivo:** uma tela que mostra quem me deve, no total e por cartão, com o que cada um gasta e a mudança mês a mês; e o Início com um total por pessoa.

**Arquitetura:** uma consulta SQL soma partes e quitações por fatura, categoria e pessoa. `domain/analysis.ts`, puro, transforma essas linhas em todos os números. A rota nova e o Início usam as mesmas linhas e funções, por isso os totais batem.

**Stack:** Fastify, Prisma (`$queryRaw`), zod, React, Vitest. Nenhuma dependência nova.

**Spec:** [2026-12-14-analise-de-gastos-design.md](../specs/2026-12-14-analise-de-gastos-design.md), seções 1 e 2. As categorias (seção 3) ganham plano próprio depois deste PR.

## Restrições globais

- Dinheiro em centavos inteiros; somas, variação e agrupamento só na API. A web só converte valor em altura ou largura de barra, como `WeekChart`.
- Mês = `Invoice.dueDate`, em texto `YYYY-MM`. "Hoje" vem de `User.timezone`.
- Só `CARD_EXPENSE` com `deletedAt` nulo. Toda consulta filtra por `userId`.
- Dívida exclui `isSelf`; gasto inclui.
- Cartões e pessoas arquivados contam.
- Nenhuma migration. Dados de teste fictícios. Textos em português.

## Foco da revisão

1. Endereço salvo com cartão ou pessoa que não existe mais: mensagem de erro com os filtros e o "Limpar" ainda na tela (tarefa 4).
2. Mês sem nenhuma fatura: cada bloco avisa que está vazio e as setas continuam funcionando (tarefa 4).
3. Pessoa que já quitou tudo: some da tabela de dívidas, em vez de uma linha com zeros (tarefa 1).
4. Janeiro comparado com dezembro do ano anterior (tarefa 1).
5. Fatura já paga ao banco com parte dos outros em aberto: continua na dívida (tarefa 2).

---

### Tarefa 1: regras de cálculo

**Arquivos:** criar `apps/api/src/modules/finance/domain/analysis.ts` e `analysis.test.ts`; alterar `domain/calendar.ts` e `calendar.test.ts`.

**Produz:**

```ts
// calendar.ts
export function shiftMonth(month: string, by: number): string // ('2027-01', -1) -> '2026-12'

// analysis.ts
export type ShareRow = {
  invoiceId: string
  dueDate: string // YYYY-MM-DD
  cardId: string
  cardName: string
  categoryId: string | null
  categoryName: string | null
  personId: string
  personName: string
  isSelf: boolean
  amountCents: number
  paidCents: number
}
export type DebtTable = {
  totalCents: number
  cards: { cardId: string; cardName: string; totalCents: number }[] // por nome
  people: { personId: string; personName: string; totalCents: number; cells: number[] }[] // cells na ordem de cards
}
export type Analysis = {
  owed: { totalCents: number; beforeCents: number; monthCents: number; afterCents: number }
  spent: {
    totalCents: number
    previousCents: number
    changeCents: number
    changePercent: number | null
  }
  debts: { untilMonth: DebtTable; all: DebtTable }
  people: { key: string; label: string }[] // séries dos gráficos
  categories: { key: string; label: string; totalCents: number; cells: number[] }[] // cells na ordem de people
  months: { month: string; totalCents: number; cells: number[] }[]
}
export type OwedPerson = {
  personId: string
  personName: string
  totalCents: number
  invoices: {
    invoiceId: string
    cardId: string
    cardName: string
    dueDate: string
    missingCents: number
  }[]
}
export function analyze(rows: ShareRow[], month: string): Analysis
export function owedUntil(
  rows: ShareRow[],
  month: string,
): { totalCents: number; people: OwedPerson[] }
export function initialMonth(currentDueDates: string[], today: string): string
```

**Decisões:**

- Chaves especiais: `'others'` ("Outras pessoas", "Outras") e `'none'` ("Sem categoria").
- `people`: "Eu" primeiro, depois as 4 outras que mais gastaram nos 6 meses; o resto em `others`, só se houver. Quem não gastou nos 6 meses não entra.
- `categories`: do mês, da maior para a menor, 8 no máximo, e `others` por último. `none` disputa lugar como qualquer outra.
- `months`: 6, do mais antigo ao escolhido.
- `changePercent = Math.round((changeCents * 100) / previousCents)`; `null` se `previousCents` for 0.
- Pessoas da dívida: maior total primeiro; empate por nome em `pt-BR`. Faturas de uma pessoa: vencimento mais antigo primeiro.
- `initialMonth`: o mês mais distante entre os vencimentos atuais, até o mês seguinte ao de hoje. Se todos passarem disso, o mais próximo deles. Sem faturas, o mês de hoje.

- [ ] **1. Testes que falham.** Um ajudante `row(extra)` com valores fictícios, e:
  - `shiftMonth`: `('2027-01', -1)` → `'2026-12'`; `('2026-12', 1)` → `'2027-01'`; `('2027-03', -5)` → `'2026-10'`.
  - "as três faixas somam o total, sem Eu": Ana deve 200 em dez, 300 em jan, 400 em fev e Eu 999 em jan; mês `2027-01` → `owed` = `{ totalCents: 900, beforeCents: 200, monthCents: 300, afterCents: 400 }`.
  - "desconta o quitado e tira quem já pagou tudo": Ana 500 com 100 pagos, Bruno 300 com 300 pagos → `untilMonth.people` só tem Ana, com 400.
  - "cruza pessoa e cartão": Ana 300 no A e 150 no B, Bruno 400 no A → cartões `[['A', 700], ['B', 150]]`, Ana `cells: [300, 150]`, Bruno `cells: [400, 0]`, total 850. Uma parcela de fev só entra em `all`.
  - "compara com dezembro do ano anterior": 2100 em dez e 2400 em jan → `{ totalCents: 2400, previousCents: 2100, changeCents: 300, changePercent: 14 }`.
  - "sem gasto no mês anterior não há porcentagem": `changePercent` é `null`.
  - "o gasto conta a parte inteira, mesmo quitada, e inclui Eu".
  - "agrupa pessoas e categorias que sobram": Eu e 6 pessoas, 10 categorias → 6 séries terminando em `others`; 9 categorias terminando em `others`; a soma de `cells` de cada linha é o `totalCents` dela.
  - "mostra os seis meses, inclusive os vazios".
  - "sem linhas": tudo zero, listas vazias, 6 meses zerados.
  - `owedUntil`: agrupa duas faturas de Ana, ignora a de fev, e `totalCents` é igual a `analyze(...).debts.untilMonth.totalCents` nas mesmas linhas.
  - `initialMonth` com hoje `'2026-12-14'`: `['2026-12-20', '2027-01-05']` → `'2027-01'`; `['2026-12-20', '2027-03-05']` → `'2026-12'`; `['2099-04-10', '2099-03-10']` → `'2099-03'`; `[]` → `'2026-12'`.
- [ ] **2. Ver falhar:** `pnpm --filter @fluxo/api exec vitest run src/modules/finance/domain` → falha por função inexistente.
- [ ] **3. Implementar** as funções com as assinaturas acima.
- [ ] **4. Ver passar:** mesmo comando, tudo verde.

### Tarefa 2: rota da análise

**Arquivos:** criar `packages/shared/src/finance/analysis.ts` (exportar em `src/index.ts`), `apps/api/src/modules/finance/reports/analysis.repository.ts` e `analysis.routes.test.ts`; alterar `reports/reports.routes.ts`, `reports/overview.repository.ts` e `invoices/volume.test.ts`.

**Usa:** tudo que a tarefa 1 produz.

**Produz:**

```ts
// shared
export const analysisQuery // month?: 'YYYY-MM' (2000 a 2100), cardId?: uuid, categoryId?: uuid | 'none', personId?: uuid
export const analysisResponse // Analysis + { month: string; top: TopExpense[] }
export type TopExpense = {
  installmentId: string
  description: string
  purchaseDate: string
  cardName: string
  number: number
  installmentCount: number
  amountCents: number
  people: string[]
}

// analysis.repository.ts
type Filters = { cardId?: string; categoryId?: string; personId?: string }
export function shareRows(
  prisma: PrismaClient,
  userId: string,
  filters?: Filters,
): Promise<ShareRow[]>
export function analysis(
  prisma: PrismaClient,
  userId: string,
  query: AnalysisQuery,
): Promise<AnalysisResponse>

// overview.repository.ts
export function currentInvoices(invoices: Invoice[], day: string): Invoice[] // a atual de cada cartão; sai de dentro de overview()
```

**Decisões:**

- `GET /api/reports/analysis`, com `app.authenticate` e `launchOnRead(app)`, como `/overview`.
- `shareRows` agrupa por fatura, categoria e pessoa. Soma as quitações por parte antes do `JOIN`, como `listInvoices`, para não repetir valores, e converte `bigint` com `Number`. Filtros opcionais com `Prisma.sql`.
- `top`: 10 parcelas do mês com a maior soma das partes filtradas; empate por data da compra mais recente e id. `people` em ordem de nome.
- O mês inicial usa as faturas sem filtro, para não pular de mês ao filtrar.
- Cartão, categoria ou pessoa de outro usuário: 404 `NOT_FOUND`. Arquivados passam.

- [ ] **1. Testes que falham** em `analysis.routes.test.ts`, com `useFinanceApp()`:
  - "põe cada parcela no mês do vencimento": compra de 3000 em 3x em `2026-12-01` (vence 10/12) → mês `2026-12` gasta 1000 e, com `month=2027-01`, também 1000.
  - "filtra por cartão, categoria, pessoa e os três juntos", conferindo `spent.totalCents` e `debts.untilMonth.totalCents`; `categoryId=none` traz só os sem categoria.
  - "gasto removido sai da conta".
  - "pagar a fatura ao banco não quita a dívida dos outros": usar o mesmo chamado de pagamento de `float.routes.test.ts`.
  - "os maiores gastos mostram só a parte da pessoa filtrada": gasto de 900 dividido com Ana, `personId=ana` → `top[0].amountCents` 450 e `people: ['Ana']`.
  - "não vê nem aceita dados de outro usuário": sem filtro vem zerado; com o cartão do outro, 404.
  - "recusa mês inválido": `2026-13` e `abc` → 400. Sem login → 401.
  - Em `volume.test.ts`: a rota responde 200 com `spent.totalCents` igual a `total` em `month=2027-01`.
- [ ] **2. Ver falhar:** `pnpm --filter @fluxo/api exec vitest run src/modules/finance/reports` → 404 na rota nova.
- [ ] **3. Implementar** schema, repositório e rota.
- [ ] **4. Ver passar:** o mesmo comando, mais `src/modules/finance/invoices/volume.test.ts`.

### Tarefa 3: "Quem te deve" por pessoa no Início

**Arquivos:** alterar `packages/shared/src/finance/overview.ts`, `reports/overview.repository.ts`, `reports/overview.routes.test.ts`, `invoices/float.routes.test.ts` (só se o total mudar), `apps/web/src/home/StartPage.tsx`, `home/StartPage.test.tsx`, `test/overview.ts`, `test/fake-finance.tsx` e `styles.css`; criar `apps/web/src/home/OwedList.tsx`.

**Usa:** `owedUntil`, `initialMonth`, `shareRows`, `currentInvoices`.

**Produz:** `overview.owed = { month: string; totalCents: number; people: OwedPerson[] }`, no lugar de `debts`. `owedIn` e as chamadas de `getInvoice` saem.

**Decisões:**

- Cada pessoa é um `<details>`: nome e total no `<summary>`, faturas e o link **Quitar** dentro. O `aria-label` e o endereço de **Quitar** não mudam.
- Abaixo do título: "Até {mês}", com `formatMonth`. O link **Ver análise** leva a `/analise?mes={month}`.

- [ ] **1. Testes que falham.** API:
  - "uma linha por pessoa, com o total e as faturas dela": adaptar o teste atual de "quem te deve" → `totalCents: 700`, uma pessoa, `invoices` com 250 e 450, por vencimento.
  - "inclui fatura vencida que ainda não foi paga": dívida de Ana numa fatura de `2020-01` mais a atual → as duas entram.
  - "o total é o mesmo da análise": `owed.totalCents` igual a `debts.untilMonth.totalCents` de `GET /api/reports/analysis` sem parâmetros.

  Web:
  - "mostra o total de cada pessoa e, ao abrir, as faturas com Quitar": `/faturas?fatura=i2&responsavel=p2` continua o destino.
  - "Ver análise abre no mesmo mês".

- [ ] **2. Ver falhar:** `pnpm --filter @fluxo/api exec vitest run src/modules/finance/reports` e `pnpm --filter @fluxo/web exec vitest run src/home`.
- [ ] **3. Implementar.**
- [ ] **4. Ver passar:** `pnpm test` inteiro, porque `owed` mudou de formato.

### Tarefa 4: tela Análise com filtros, indicadores e dívidas

**Arquivos:** criar em `apps/web/src/analysis/`: `AnalysisPage.tsx`, `AnalysisFilters.tsx`, `Kpis.tsx`, `DebtTable.tsx`, `AnalysisPage.test.tsx`; criar `apps/web/src/test/analysis.ts` (resposta fictícia); alterar `App.tsx`, `Layout.tsx`, `ui/Icon.tsx` (ícone `chart`), `lib/types.ts`, `lib/date.ts` (`shiftMonth`, igual ao da API), `styles.css` e o teste do rodapé em `StartPage.test.tsx`.

**Usa:** `AnalysisResponse` da tarefa 2.

**Produz:** `type Analysis = AnalysisResponse` em `lib/types.ts`; `AnalysisPage` com um lugar para os gráficos da tarefa 5.

**Decisões:**

- Endereço: `mes`, `cartao`, `categoria`, `pessoa`. Trocar um filtro usa `setSearchParams`, e o voltar do navegador desfaz.
- O mês mostrado vem de `data.month`. Enquanto carrega, o de `mes`; sem nenhum dos dois, as setas ficam desativadas.
- O filtro de categoria só aparece se `GET /api/categories?kind=EXPENSE` devolver alguma.
- Textos: "Te devem ao todo", "Meses anteriores", nome do mês, "Próximos meses", "Gasto do mês", "Quem me deve", "Até {mês}", "Com parcelas futuras", "Limpar filtros". Com a pessoa "Eu": "Você está vendo só os seus gastos. Ninguém deve nada aqui."
- A tabela rola dentro do próprio bloco, com a coluna do nome fixa. Célula zerada mostra "–".
- "Análise" entra depois de "Faturas" no menu.

- [ ] **1. Testes que falham** em `AnalysisPage.test.tsx`:
  - "mostra o total devido, as três faixas e o gasto do mês com a variação".
  - "cruza pessoas e cartões, e inclui as parcelas futuras ao alternar".
  - "o filtro vai para o endereço e para a API": escolher BB chama `/api/reports/analysis?cardId=c1`; `Limpar filtros` volta a chamar sem parâmetros.
  - "tocar numa pessoa filtra a tela por ela": chama com `personId=p2`.
  - "as setas andam um mês": de `2027-01`, a anterior chama com `month=2026-12`.
  - "filtro que não existe mais mostra o erro e deixa limpar": API responde 404; mensagem e "Limpar filtros" na tela.
  - "mês sem faturas avisa em cada bloco e mantém as setas".
  - "com os valores ocultos, nem valores nem porcentagem aparecem".
  - Rodapé: seis links, na ordem Início, Faturas, Análise, Novo gasto, Gastos, Entradas.
- [ ] **2. Ver falhar:** `pnpm --filter @fluxo/web exec vitest run src/analysis src/home`.
- [ ] **3. Implementar.**
- [ ] **4. Ver passar:** o mesmo comando.

### Tarefa 5: gráficos e maiores gastos

**Arquivos:** criar em `apps/web/src/analysis/`: `series.tsx` (`Legend`, `SeriesTable`), `CategoryChart.tsx`, `MonthChart.tsx`, `TopExpenses.tsx`, `Charts.test.tsx`; alterar `AnalysisPage.tsx` e `styles.css`.

**Usa:** `people`, `categories`, `months` e `top` da resposta.

**Decisões:**

- Seguir a skill `dataviz` para as cores: variáveis `--series-1` a `--series-6`, nos dois temas, conferidas com o validador dela. A posição em `people` define a cor; `others` usa sempre `--series-6`.
- `CategoryChart`: barras horizontais empilhadas, com o nome e o valor em texto. `MonthChart`: seis colunas empilhadas, com mês abreviado e total.
- "Ver tabela" é um `<details>` com uma `<table>` de `cells`.
- Com valores ocultos, todas as barras têm o mesmo tamanho e uma cor só.

- [ ] **1. Testes que falham** em `Charts.test.tsx`:
  - "a legenda e a tabela trazem cada pessoa e valor".
  - "a maior categoria ocupa a largura toda e as outras são proporcionais": 1000 e 500 → `100%` e `50%`.
  - "com os valores ocultos, barras e colunas são iguais".
  - "lista os maiores gastos com cartão, parcela e pessoas": mostra "2/10" só quando há mais de uma parcela.
  - "sem gastos, avisa em vez de desenhar".
- [ ] **2. Ver falhar:** `pnpm --filter @fluxo/web exec vitest run src/analysis`.
- [ ] **3. Implementar.**
- [ ] **4. Ver passar:** o mesmo comando.

### Tarefa 6: documentação e conferência

**Arquivos:** alterar `README.md` ("O que faz hoje").

- [ ] **1. README:** item **Análise** com o que a tela mostra; em "Quem te deve", o total por pessoa.
- [ ] **2. Tudo verde:** `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
- [ ] **3. Navegador,** com usuário fictício no banco local: 360 px e computador, temas claro e escuro, filtros, voltar, valores ocultos. O total de "Até {mês}" é igual ao do Início e à soma das faturas em Faturas.
- [ ] **4. Revisão** do diff inteiro e entrega. Commit, push e PR só com o OK do Samuel.
