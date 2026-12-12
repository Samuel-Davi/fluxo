# 0013. Índices do resumo da fatura

- Status: aceita
- Data: 2026-12-12

## Contexto

O resumo da fatura (`GET /api/invoices/:id`) e a lista de faturas (`GET /api/invoices`) são as consultas mais pesadas da Fase 3. Cada fatura junta parcelas, gastos, partes, pessoas e quitações. Antes de criar índices, era preciso medir: o Prisma faz uma consulta por relação, e não dá para saber de cabeça qual delas pesa.

Para medir, foi criado o banco `fluxo_bench` (nunca `fluxo` nem `fluxo_test`) com uma carga fictícia gerada por `apps/api/scripts/seed-volume.ts`, com semente fixa:

| Tabela      | Linhas |
| ----------- | ------ |
| Transaction | 10.000 |
| Installment | 39.859 |
| Share       | 79.747 |
| Settlement  | 15.814 |
| Invoice     | 108    |

O script `apps/api/scripts/explain-invoice.ts` chama as mesmas funções do repositório (`listInvoices` e `getInvoice`), captura cada SQL que o Prisma emite, roda `EXPLAIN (ANALYZE, BUFFERS)` em cada uma e tira a mediana de 7 execuções (depois de um aquecimento). A medição é local, em Postgres 18 num container Docker. Não é a Neon nem a Render, então os tempos servem para comparar as opções entre si, não para prever o tempo em produção.

A fatura usada no resumo é a de mais parcelas do banco: 612 parcelas.

## Decisão

Não criar índice novo agora, e por isso não há migration. O único candidato medido, um índice em `Settlement(shareId)`, não melhorou o resumo: a consulta de quitações ficou um pouco mais lenta e o total ficou dentro do ruído. Os índices que já existem (`Installment(invoiceId)`, `Share(installmentId, personId)`, `Invoice(userId, dueDate)`) cobrem as buscas principais.

Ao medir, apareceu um caso em que o índice já existe e o planejador não o usa (ver Medições), e um problema que índice não resolve: `GET /api/invoices` sem filtro falha com este volume (ver Medições). Isso fica como próxima decisão, não resolvido aqui.

## Medições

Comandos, na raiz do repositório, com o `fluxo_bench` já migrado:

```bash
docker compose exec db psql -U fluxo -d fluxo -c 'CREATE DATABASE fluxo_bench;'
DATABASE_URL='postgresql://fluxo:fluxo@localhost:5431/fluxo_bench' pnpm --filter @fluxo/api exec prisma migrate deploy
DATABASE_URL='postgresql://fluxo:fluxo@localhost:5431/fluxo_bench' pnpm --filter @fluxo/api bench:seed
DATABASE_URL='postgresql://fluxo:fluxo@localhost:5431/fluxo_bench' pnpm --filter @fluxo/api bench:explain
```

Saída de `bench:explain` antes de qualquer índice novo (rodada final):

```
GET /api/invoices (lista, todos os cartões)
  FALHOU: Invalid `prisma.invoice.findMany()` invocation in

GET /api/invoices?cardId=BB (lista de um cartão)
  tempo de parede (mediana de 7):    586.74 ms
       3.01 ms  SELECT "public"."Invoice" ...
       0.02 ms  SELECT "public"."Card" ...
      38.62 ms  SELECT "public"."Installment" ...
       3.84 ms  SELECT "public"."Transaction" ...
      48.72 ms  SELECT "public"."Share" ...
       4.50 ms  SELECT "public"."Settlement" ...
       4.21 ms  SELECT "public"."Person" ...
     102.92 ms  soma das consultas do Prisma (mediana por consulta)

GET /api/invoices/:id (resumo)
  tempo de parede (mediana de 7):     57.31 ms
       4.36 ms  SELECT "public"."Invoice" ...
       0.01 ms  SELECT "public"."Card" ...
      13.92 ms  SELECT "public"."Installment" ...
       1.57 ms  SELECT "public"."Transaction" ...
       9.95 ms  SELECT "public"."Share" ...
       0.14 ms  SELECT "public"."Person" ...
       1.71 ms  SELECT "public"."Settlement" ...
      31.66 ms  soma das consultas do Prisma (mediana por consulta)
```

Os tempos são o `Execution Time` do Postgres (mediana por SQL). "Tempo de parede" é o tempo da chamada inteira no Node, com o Prisma.

**Falha da lista sem filtro.** Com os 39.859 parcelas do usuário, `listInvoices` sem `cardId` devolve `P2029`: "The query parameter limit supported by your database is exceeded." A lista carrega as parcelas de todas as faturas e depois, em `IN (...)`, as partes e quitações delas, e isso passa do limite de parâmetros. Com um cartão (cerca de 13 mil parcelas) a consulta passa. Essa falha é do volume de dados, não de índice, e já aparece com um usuário de uso pessoal depois de alguns anos.

**Plano do resumo** (`EXPLAIN ANALYZE` no `GET /api/invoices/:id`, sem índice novo):

- `Installment`: usa `Installment_invoiceId_idx` (bitmap), 612 linhas. Já está bem indexado.
- `Share`: `Seq Scan` nas 79.747 partes para devolver 1.246 (a consulta usa `installmentId = ANY(...)` com as 612 parcelas). O índice único `Share_installmentId_personId_key` já cobre a busca, mas o planejador escolhe a varredura. Em um teste de diagnóstico com `SET enable_seqscan = off` (só para ver o caso, não é configuração), a mesma consulta caiu de 12,1–12,8 ms para 6,3–6,7 ms. Um índice novo não resolveria isso: o que falta é o planejador escolher o índice que já existe (custo estimado, configuração do Postgres), o que fica para depois.
- `Settlement`: `Seq Scan` nas 15.814 quitações para devolver 277. Não há índice em `shareId`.

**Teste do índice em `Settlement(shareId)`.** Índice criado com `CREATE INDEX` direto no `fluxo_bench`, medido e removido, três rodadas alternadas com e sem ele:

| Rodada | Soma das consultas, sem índice | Soma, com índice | Parede, sem | Parede, com | Consulta de Settlement, sem | com     |
| ------ | ------------------------------ | ---------------- | ----------- | ----------- | --------------------------- | ------- |
| 1      | 32,84 ms                       | 30,92 ms         | 56,05 ms    | 52,17 ms    | 1,94 ms                     | 2,08 ms |
| 2      | 31,13 ms                       | 29,68 ms         | 51,42 ms    | 48,50 ms    | 1,64 ms                     | 2,11 ms |
| 3      | 29,04 ms                       | 31,90 ms         | 49,12 ms    | 53,93 ms    | 1,64 ms                     | 2,13 ms |
| Média  | 31,0 ms                        | 30,8 ms          | 52,2 ms     | 51,5 ms     |                             |         |

A diferença de soma e de parede fica dentro do ruído das rodadas (a mesma configuração variou de 29 a 33 ms). Na consulta de quitações o índice piorou um pouco (de cerca de 1,7 ms para cerca de 2,1 ms): o Postgres lê pouco com a varredura sequencial, e o acesso pelo índice custa mais. Por isso o índice não entra.

## Consequências

- Nenhuma migration nova, nenhuma mudança no schema por causa desta medição.
- O resumo de uma fatura grande leva cerca de 30 ms no Postgres e cerca de 50 a 57 ms na chamada inteira, neste volume. Isso é aceitável para uso pessoal; não é motivo para índice.
- O custo de `GET /api/invoices?cardId=...` (cerca de 590 ms de parede, 103 ms no Postgres) está sobretudo fora do Postgres: a montagem dos objetos no Node e o trabalho do Prisma. Não foi medido separadamente. A otimização indicada é deixar a lista de faturas sem as parcelas, com os totais calculados no banco, e não criar índices.
- **Pendente, planejador:** a consulta de partes do resumo ignora o índice único `Share_installmentId_personId_key` e varre a tabela. Com varredura desligada, a consulta cai de cerca de 12 ms para cerca de 6,5 ms no Postgres. Ajustar o custo (`random_page_cost`) ou a forma da consulta é decisão separada, e não foi feito aqui.
- **Resolvido depois desta medição (revisão da Fase 3):** `GET /api/invoices` sem filtro falhava com 39.859 parcelas. A lista deixou de carregar itens e soma total e pago no banco, assim como o relatório por pessoa. Os tempos da lista acima são os de antes da mudança.
- Se o volume crescer, reavaliar com `bench:explain` antes de criar índice. A regra para criar um índice é a mesma: medir antes e depois, no `fluxo_bench`, e só criar migration se o tempo melhorar além do ruído.
