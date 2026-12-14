# Categorias: plano (parte 2 de 2)

> **Para quem executa:** usar `superpowers:subagent-driven-development`. Teste antes do código. Commit ao fim de cada tarefa, na `feat/analise`. Push e PR só com o OK do Samuel.

**Objetivo:** dar categoria aos gastos, antigos e novos, com pouco esforço, para a Análise mostrar em que o dinheiro foi gasto.

**Arquitetura:** `domain/classification.ts`, puro, normaliza descrições, agrupa os gastos sem categoria e acha a última categoria de cada descrição. A API expõe isso em rotas pequenas; a web só mostra e envia escolhas.

**Stack:** Fastify, Prisma, zod, React, Vitest. Nenhuma dependência nova.

**Spec:** [2026-12-14-analise-de-gastos-design.md](../specs/2026-12-14-analise-de-gastos-design.md), seção 3. A parte 1 está em [2026-12-14-analise-e-inicio.md](2026-12-14-analise-e-inicio.md).

## Restrições globais

- Dinheiro em centavos inteiros; somas só na API. A web importa do `shared` apenas tipos.
- Só `CARD_EXPENSE` com `deletedAt` nulo e categorias `EXPENSE`. Toda consulta filtra por `userId`; categoria de outro usuário responde 404.
- Escritas passam por `inUserTransaction` e `audit`.
- Classificar não mexe em parcelas, partes nem quitações.
- Nenhuma migration. Dados de teste fictícios. Textos em português. Alvos de toque de 44 px.

## Foco da revisão

1. Categoria escolhida à mão e descrição alterada depois: a escolha fica (tarefa 3).
2. Editar uma constante ou um gasto quando a lista de categorias não carregou: a categoria não se perde (tarefa 3).
3. Gasto classificado em outra aba enquanto `/classificar` estava aberta: não é sobrescrito, e o aviso conta só os alterados (tarefas 2 e 4).
4. Desfazer depois de criar ou renomear categoria: o botão não aparece, pois reverteria outra ação (tarefa 4).
5. Enter no campo "Nova categoria" cria a categoria, sem enviar o gasto incompleto (tarefa 3).

---

### Tarefa 1: domínio, sugestões e cadastro na API

**Arquivos:** criar `apps/api/src/modules/finance/domain/classification.ts` e `classification.test.ts`, `catalog/catalog.routes.test.ts`; alterar `packages/shared/src/finance/catalog.ts` e `recurring.ts`, `catalog/catalog.repository.ts`, `catalog/catalog.routes.ts`, `recurring/recurring.repository.ts`, `recurring/recurring.routes.test.ts`.

**Produz:**

```ts
// domain/classification.ts
export function descriptionKey(text: string): string // sem acento, minúsculo, espaços simples
export type Classifiable = {
  id: string
  description: string
  purchaseDate: string // YYYY-MM-DD
  createdAt: Date
  totalCents: number
  categoryId: string | null
}
export function latestCategories(rows: Classifiable[]): { key: string; categoryId: string }[]
export function groupByDescription(rows: Classifiable[]): {
  key: string
  description: string // como escrita na compra mais recente
  count: number
  totalCents: number
  lastDate: string
  ids: string[]
}[]

// shared/catalog.ts
export const renameCategoryInput = z.object({ name: nameField })
export const categorySuggestion = z.object({ key: z.string(), categoryId: z.string() })
// shared/recurring.ts: recurringResponse ganha categoryId: z.string().nullable()
```

| Rota                              | Resposta                                                    |
| --------------------------------- | ----------------------------------------------------------- |
| `GET /api/categories/suggestions` | 200, `categorySuggestion[]`                                 |
| `POST /api/categories/defaults`   | 200, todas as categorias `EXPENSE`, por nome                |
| `PATCH /api/categories/:id`       | 200, a categoria; 404 se não é do usuário; 409 `NAME_TAKEN` |

**Decisões:**

- Mais recente = maior `purchaseDate`; empate, maior `createdAt`. Compra sem categoria não apaga a sugestão de uma anterior.
- Grupos: mais gastos primeiro; empate, maior total; depois, nome.
- `defaults` cria só as que faltam, pelo nome exato (`createMany` com `skipDuplicates`): Transporte, Comer fora, Mercado, Casa, Assinaturas, Educação, Eletrônicos, Lazer, Pessoal, Dívidas.
- Criar e renomear categoria continuam fora do "desfazer".

- [ ] **1. Testes de domínio que falham:**
  - `descriptionKey('  Água   da  CASA ')` → `'agua da casa'`.
  - "a compra mais recente decide": `Táxi` em 01/12 com `c1` e `taxi` em 05/12 com `c2` → `[{ key: 'taxi', categoryId: 'c2' }]`.
  - "compra sem categoria não apaga a sugestão": `c1` em 01/12 e `null` em 05/12 → `c1`.
  - "mesma data: vale o criado por último".
  - "agrupa pela descrição": `Padaria` 500 em 01/12, `padaria` 300 em 03/12 e `Cinema` 900 → dois grupos, o primeiro `{ key: 'padaria', description: 'padaria', count: 2, totalCents: 800, lastDate: '2026-12-03' }` com os dois ids.
  - listas vazias → `[]`.
- [ ] **2. Ver falhar:** `pnpm --filter @fluxo/api exec vitest run src/modules/finance/domain/classification.test.ts`.
- [ ] **3. Implementar o domínio e ver passar.**
- [ ] **4. Testes de rota que falham:**
  - sugestões: só do usuário, sem gasto removido.
  - `defaults` duas vezes → 10 categorias; com "Mercado" já criada, o id dela não muda.
  - renomear; nome repetido → 409; categoria de outro usuário → 404.
  - constante criada com categoria: `GET /api/recurring` devolve `categoryId`; `PUT` com ele mantém a categoria no próximo lançamento; sem ele, `null`.
- [ ] **5. Implementar, ver passar e commitar:** `feat(api): sugestão de categoria pelo histórico e cadastro`.

### Tarefa 2: classificação em lote na API

**Arquivos:** criar `apps/api/src/modules/finance/transactions/classify.repository.ts` e `classify.routes.test.ts`; alterar `packages/shared/src/finance/expenses.ts`, `catalog.ts` (`undoResponse`) e `analysis.ts`, `transactions/expenses.routes.ts`, `write.ts`, `undo/undo.repository.ts`, `reports/analysis.repository.ts`, `domain/analysis.ts` e os testes deles.

**Usa:** `groupByDescription` e `Classifiable` da tarefa 1; `assertCategory` de `refs.ts`.

**Produz:**

```ts
export const uncategorizedGroup = z.object({
  key: z.string(),
  description: z.string(),
  count: z.number().int(),
  totalCents: z.number().int(),
  lastDate: z.iso.date(),
  ids: z.array(z.string()),
})
export const categorizeInput = z.object({
  categoryId: z.uuid(),
  ids: z.array(z.uuid()).min(1).max(5000),
})
export const categorizeResponse = z.object({ count: z.number().int() })
// analysisResponse ganha uncategorizedCount: z.number().int()
```

**Decisões:**

- `GET /api/expenses/uncategorized` → `uncategorizedGroup[]`. `POST /api/expenses/categorize` → `categorizeResponse`.
- O lote só altera gasto vivo, do usuário e ainda sem categoria; os outros ids são ignorados e `count` diz quantos mudaram. Com 0, nada vai para a auditoria.
- Auditoria: `entityType: 'Classification'`, `entityId` = categoria, `action: 'update'`, `payload: { ids }` só com os alterados. Desfazer devolve `categoryId: null` a esses ids. O tipo entra nas listas de `write.ts`, `undo.repository.ts` e `undoResponse`.
- `uncategorizedCount` conta todos os gastos sem categoria do usuário, sem os filtros da tela nem o mês.
- Limite de categorias do gráfico em `domain/analysis.ts`: de 8 para 12. O teste "agrupa pessoas e categorias que sobram" passa a usar 14 categorias e espera 13 linhas.

- [ ] **1. Testes que falham:**
  - "lista agrupada": dois gastos `Padaria` e um `Cinema` classificado → um grupo com `count: 2`.
  - "classifica e desfaz de uma vez": lote de 3 → `count: 3` e lista vazia; um `POST /api/undo` → os 3 voltam.
  - "não sobrescreve": um dos 2 ids já tem categoria → `count: 1`, a antiga fica; desfazer não a apaga.
  - "nada mudou": repetir o lote → `count: 0`, e o desfazer seguinte reverte o primeiro lote.
  - "não mexe em parcelas nem quitações": gasto em 3 parcelas com uma quitação → detalhe idêntico, fora a categoria.
  - "ids de outro usuário são ignorados"; categoria de outro usuário ou de entrada → 404.
  - análise: `uncategorizedCount` igual com e sem filtro de cartão.
- [ ] **2. Ver falhar:** `pnpm --filter @fluxo/api exec vitest run src/modules/finance`.
- [ ] **3. Implementar, ver passar e commitar:** `feat(api): classifica gastos em lote, com desfazer`.

### Tarefa 3: campo Categoria nos formulários

**Arquivos:** criar `apps/web/src/categories/CategoryField.tsx`, `descriptionKey.ts` e `CategoryField.test.tsx`; alterar `expenses/ExpenseForm.tsx`, `lib/types.ts`, `styles.css` e os testes de constantes.

**Usa:** as rotas da tarefa 1.

**Produz:**

```ts
type Props = {
  value: string // '' = sem categoria
  onChange: (categoryId: string) => void
}
export function CategoryField(props: Props): JSX.Element // busca a lista e cria categoria
export function descriptionKey(text: string): string // cópia da regra da API, como em lib/date.ts
```

**Decisões:**

- `ExpenseForm` guarda `categoryId` e `touched`. Em gasto novo e não tocado, cada mudança na descrição aplica a sugestão de `GET /api/categories/suggestions`, ou `''`. Isso vale também com "Repete todo mês" marcado.
- Sugestão aplicada mostra "Sugerida pelo último gasto igual." abaixo do campo, ligada por `aria-describedby`. Some quando a pessoa escolhe outra.
- Falha ao buscar sugestões é silenciosa; falha ao buscar categorias mostra o erro com "Tentar de novo" e não impede salvar.
- Envio: `POST` e `PUT` omitem `categoryId` vazio; `PATCH` manda `null`.
- Primeira opção: "Sem categoria". Última: "Nova categoria…", que abre um campo com "Criar" e "Cancelar". Ao criar, ela fica selecionada. Com o campo aberto, Enter cria e não envia o gasto.

- [ ] **1. Testes que falham:** sugere ao digitar `TÁXI` com histórico de `taxi`; troca de descrição atualiza a sugestão; escolha à mão não é trocada; sem histórico fica vazio; "Nova categoria…" por clique e por Enter; nome repetido mostra o erro da API; editar gasto sem mexer mantém a categoria; tirar a categoria manda `null`; editar constante mantém a categoria, mesmo com a lista em erro.
- [ ] **2. Ver falhar:** `pnpm --filter @fluxo/web exec vitest run src/categories src/expenses`.
- [ ] **3. Implementar, ver passar e commitar:** `feat(web): categoria no gasto, sugerida pelo histórico`.

### Tarefa 4: classificar, aviso e cadastro

**Arquivos:** criar `apps/web/src/categories/ClassifyPage.tsx`, `ClassifyPage.test.tsx`, `DefaultCategories.tsx`, `apps/web/src/catalog/CategoriesSection.tsx`; alterar `App.tsx`, `Layout.tsx`, `analysis/AnalysisPage.tsx`, `catalog/CatalogPage.tsx`, `styles.css`, `test/analysis.ts` e os testes dessas telas.

**Usa:** `CategoryField` (tarefa 3), as rotas das tarefas 1 e 2, `useUndo`.

**Tela `/classificar`:**

```
Classificar gastos
[ Buscar ____________ ]
[ ] Selecionar os 3 mostrados
[x] Táxi       4 gastos · último em 10/12/2026     R$ 86,00
[ ] Padaria    2 gastos · último em 03/12/2026     R$ 8,00
--- fixo embaixo ---
Categoria [ Transporte v ]   [ Classificar 4 gastos ]
```

**Decisões:**

- A busca usa `descriptionKey` e filtra o que já foi carregado. Trocar a busca mantém a seleção; o botão conta todos os gastos selecionados, inclusive os escondidos pela busca.
- O botão fica desabilitado sem seleção ou sem categoria. Depois de classificar: "4 gastos em Transporte." com Desfazer; `count: 0` usa `unchanged('Esses gastos já tinham categoria.')`. A lista recarrega e a seleção se esvazia.
- Lista vazia: "Todos os gastos têm categoria." com link para a Análise.
- `DefaultCategories`: "Criar as 10 categorias sugeridas", só quando não há categoria de gasto; aparece em `/classificar` e em Cadastros.
- Na Análise, com `uncategorizedCount > 0`, um link acima de "Com o que gastam": "12 gastos sem categoria. Classificar" (singular com 1).
- Cadastros: terceira seção, com adicionar e renomear, sem arquivar nem excluir. O botão do cabeçalho passa a se chamar "Cadastros".
- Valores respeitam "ocultar valores".

- [ ] **1. Testes que falham:** buscar, selecionar os mostrados e classificar envia os ids certos; seleção sobrevive à busca; desfazer recarrega; `count: 0` não oferece desfazer; lista vazia; criar as sugeridas; aviso na Análise com 0, 1 e 12; adicionar e renomear em Cadastros, sem botão Desfazer; nome repetido mostra o erro.
- [ ] **2. Ver falhar:** `pnpm --filter @fluxo/web test`.
- [ ] **3. Implementar, ver passar e commitar:** `feat(web): classifica gastos em lote e cadastra categorias`.

### Tarefa 5: fechamento

- [ ] **1. Verificação:** `pnpm typecheck`, `pnpm exec eslint apps packages`, `pnpm exec prettier --check apps packages docs README.md`, `pnpm test`, `pnpm build`.
- [ ] **2. Navegador,** com banco fictício: 360 px e computador, claro e escuro; criar as sugeridas, classificar em lote, desfazer, gasto novo com sugestão, constante com categoria, e o gráfico da Análise dividido.
- [ ] **3. README:** categorias e sugestão pelo histórico.
- [ ] **4. Revisão** da branch inteira, correções e, com o OK do Samuel, push e um PR com as duas partes.
