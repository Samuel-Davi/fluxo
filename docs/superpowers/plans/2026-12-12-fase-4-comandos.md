# Fase 4: comandos por regras, prontos para a demonstração com IA

- Status: aprovado em 12/12/2026
- Desenho: `docs/superpowers/specs/2026-12-01-integracao-jarvis-claps-design.md` (ADRs 0007 e 0008)

**Entrega:** na web, digitar um comando, ver o resumo, confirmar e o dado ser gravado.

**Pronto quando:** "Jarvis, cadastre um gasto no cartão do Banco do Brasil de Uber para casa, 10,98, hoje, responsável eu." grava o gasto pelo celular depois do "Confirmar", e a tabela de acerto das regras está anotada.

**Quem escreve:** **VOCÊ** = Samuel escreve e o Claude Code revisa em comentário. **CC** = o Claude Code pode gerar e Samuel lê antes do commit. É a regra do `CLAUDE.md`; só muda se Samuel pedir.

## Restrições

- O interpretador só devolve `{ tool, args }`. Quem resolve nomes, calcula, confere o dono e grava é o backend.
- Dinheiro em centavos inteiros; "hoje" no fuso do usuário.
- Toda escrita passa por `PendingAction`, com validade de 2 minutos. Leitura responde direto.
- `args` usam **nomes e apelidos**, nunca UUID. É o que permite trocar regras por LLM sem mudar o resto.
- Frases de teste são fictícias (repositório público).
- Branch `fase-4`, um PR.

## Contratos

```ts
// packages/shared/src/agent.ts
commandInput = { text: string /* 1..300 */ }
actionInput = { tool: string; args: unknown }
commandResponse = // discriminado por status
  | { status: 'answer'; message: string }
  | { status: 'pending'; id: string; message: string; expiresAt: Date }
  | { status: 'clarify'; message: string; options: { label: string; tool: string; args: unknown }[] }
  | { status: 'not_understood'; message: string; fields: { card?: string; description?: string; amountCents?: number; date?: string } }

// apps/api/src/core/agent
type Context = { today: string; cards: Named[]; people: Named[] } // Named = { name; aliases }
type Interpretation =
  | { kind: 'call'; tool: string; args: unknown }
  | { kind: 'not_understood'; fields: object }
type Interpreter = (text: string, context: Context) => Promise<Interpretation>

type ReadTool<A> = { kind: 'read'; name; description; input: ZodType<A>; run(ctx, args: A): Promise<string> }
type WriteTool<A, P> = {
  kind: 'write'; name; description; input: ZodType<A>
  propose(ctx, args: A): Promise<{ payload: P; summary: string } | { question: string; options }>
  execute(ctx, payload: P): Promise<string>
}
// ctx = { tx, userId, today }
```

Rotas, todas com a sessão atual, sob `/api` (o repasse da Vercel só cobre `/api/*`):

| Rota                                  | Faz                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| `POST /api/agent/command`             | interpreta e devolve um `commandResponse`                                       |
| `POST /api/agent/actions`             | recebe `{ tool, args }` pronto (opções do `clarify`; na Fase 6, o modelo local) |
| `POST /api/agent/pending/:id/confirm` | executa uma vez só                                                              |
| `POST /api/agent/pending/:id/cancel`  | descarta                                                                        |

## Tarefas

### 0. Roteiro (CC)

- [ ] Em `CLAUDE.md`, `docs/story-map.md` e `passo-a-passo.md`, pôr a demonstração com LLM antes do `jarvis-claps`, com o motivo: quem avalia consegue testar um link, não a voz no PC.

### 1. Valores e datas faladas (VOCÊ)

`modules/finance/domain/spoken.ts`: `parseCents(text): number | null`, `parseDate(text, today): string | null`.

| Entrada                                                  | Esperado   |
| -------------------------------------------------------- | ---------- |
| `10,98`, `10.98`, `dez e noventa e oito`                 | 1098       |
| `R$ 1.234,56`                                            | 123456     |
| `cinquenta reais e dois centavos`                        | 5002       |
| `mil e duzentos`                                         | 120000     |
| `vinte e cinco`                                          | 2500       |
| `dez e noventa` (não é um número só: reais e centavos)   | 1090       |
| `zero`, `abc`                                            | null       |
| `ontem` com today 2026-03-01                             | 2026-02-28 |
| `dia 5` com today 2026-01-15 (o último dia 5 que passou) | 2026-01-05 |

- [ ] Testes falhando, implementação, testes passando, commit.

### 2. Resolver cartão e pessoa (VOCÊ)

`modules/finance/domain/match.ts`: `matchName(text, list): { kind: 'one'; item } | { kind: 'many'; items } | { kind: 'none' }`.

- [ ] Testes: ignora maiúsculas e acentos; nome e apelido valem; dois cartões com o apelido "bb" dão `many`; "nu" não casa dentro de "menu".
- [ ] Sem cartão na frase: um cartão cadastrado usa esse; vários viram `clarify`.

### 3. Registry e confirmação (VOCÊ; o refactor é CC)

`core/agent/registry.ts`, `core/agent/pending.ts`.

- [ ] **CC:** em `expenses.repository.ts` e `invoices.repository.ts`, separar `createExpenseIn(tx, userId, input)` e `settleShareIn(tx, …)` das funções atuais, sem mudar comportamento (testes atuais verdes). Assim confirmar e gravar ficam na mesma transação (`inUserTransaction`).
- [ ] Testes: confirmar grava uma vez, mesmo com duas chamadas juntas; expirada responde 409 e não grava; cancelada não grava; pendência de outro usuário dá 404; cartão arquivado entre propor e confirmar não grava; uma proposta nova cancela a anterior.

### 4. Tool `create_card_expense` (VOCÊ)

`modules/finance/tools/`. `args = { card?, description, amountCents, date?, person?, installments? }`; `person` ausente = eu.

- [ ] Testes: resumo com valor, cartão, data e responsável; confirmar cria o gasto com as parcelas; "desfaz" o remove.

### 5. Regras (VOCÊ)

`modules/finance/domain/commands.ts`: `interpretFinance(text, context): Interpretation`.

- [ ] Teste da frase de referência: `create_card_expense` com `{ card: 'banco do brasil', description: 'Uber para casa', amountCents: 1098, date: today, person: 'eu' }`.
- [ ] `não cadastre…` e `não quero…` viram `not_understood`.
- [ ] `100 em 3 vezes` = total 10000, 3 parcelas; `3 vezes de 100` vira `not_understood` (total ambíguo).
- [ ] Sem valor: `not_understood` com os campos reconhecidos.

### 6. Rotas (VOCÊ)

`core/agent/command.routes.ts`, registrada em `app.ts`.

- [ ] Testes: 401 sem sessão; 301 caracteres dão 400; ferramenta inexistente em `actions` dá 404; `args` fora do schema dão 400; comando às 21h de Manaus usa a data local, não a de UTC.

### 7. Medição (a estrutura é CC; as frases são VOCÊ)

`apps/api/evals/comandos.jsonl`, `apps/api/evals/run.ts`, script `eval`.
Linha: `{"text": "…", "expect": {"tool": "…", "args": {…}}}` ou `{"text": "…", "expect": null}`. A data de hoje e os cartões são fixos e fictícios.

- [ ] O relatório separa: acerto, ferramenta errada, argumento errado, não entendeu e **propôs escrita que não devia** (o pior erro).
- [ ] 20 frases de início; anotar o resultado no README. O executor recebe qualquer `Interpreter`.

### 8. Demais tools (VOCÊ)

| Tool                  | `args`                         | Observação                                                                                             |
| --------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `get_invoice_summary` | `card?, month?`                | sem mês: a fatura atual, como na tela inicial                                                          |
| `list_expenses`       | `merchant?, card?, from?, to?` | busca em estabelecimento **e** descrição; o total soma tudo, não só os 50 primeiros                    |
| `settle_share`        | `person, amountCents?, card?`  | **proposta:** na fatura atual, da compra mais antiga para a mais nova; sem valor, quita tudo da pessoa |
| `undo_last`           | nenhum                         | escrita: também pede confirmação                                                                       |

- [ ] Para cada uma: testes da tool, da regra e 3 frases em `comandos.jsonl`.

### 9. Comando na web (VOCÊ)

- [ ] Campo de comando; cartão Confirmar/Cancelar; botões das opções do `clarify`; `not_understood` abre `ExpenseForm` preenchido.
- [ ] Testar no celular e anotar a frase de referência funcionando.

## Situações para conferir

1. Negação na frase não pode gerar proposta (tarefa 5).
2. Dois números na frase não podem trocar parcela por valor (tarefa 5).
3. Gasto à noite em Manaus não cai no dia seguinte (tarefa 6).
4. Confirmar duas vezes, ou depois de expirar, não duplica nem grava (tarefa 3).
5. Total de gastos não pode ser cortado pelo limite da listagem (tarefa 8).

## Decisões que tomei (mude se discordar)

- "confirma" digitado não é interpretado: na web são botões, e o `jarvis-claps` chama a rota de confirmar.
- `POST /agent/actions` vem já nesta fase (era da integração), porque o `clarify` da web precisa dele. O token e os escopos continuam na Fase 6.
- Sem migration: quem interpretou a frase vai dentro de `PendingAction.payload`.
- Alterar e remover gasto, e lançar entrada (`create_income`), por comando ficam para a Fase 6.

## Fase 5, logo depois: demonstração com IA (plano próprio)

Ficam prontos aqui o tipo `Interpreter`, os `args` por nome, o schema zod de cada tool (vira JSON Schema com `z.toJSONSchema`) e a medição. A demonstração acrescenta um segundo `Interpreter` com o Claude, usado só quando as regras não entendem, para um usuário de demonstração, desligado por padrão e com limite diário. `ANTHROPIC_API_KEY` e `CLAUDE_MODEL` já existem em `env.ts`. O mesmo arquivo de frases mede os dois.
