# 0014. A fatura guarda as datas do banco; os dias do cartão são previsão

- Status: aceita
- Data: 2026-12-13

## Contexto

O cartão tem um dia de fechamento e um de vencimento, e a alocação usava só esses dias. Há bancos que mudam as datas todo mês: uma fatura fecha dia 20 e vence dia 2, a seguinte fecha dia 23 e vence dia 4. Com dias fixos, a compra feita entre o fechamento previsto e o real cai na fatura errada.

Opções consideradas:

- **Prever por intervalo** (vencimento = fechamento + N dias): o intervalo também varia, e o fechamento continuaria desconhecido.
- **Guardar as datas reais em cada fatura**: a tabela `Invoice` já tem `closingDate` e `dueDate`.

## Decisão

As datas de cada fatura podem ser ajustadas (`PATCH /api/invoices/:id`) e são elas que decidem em que fatura a compra cai. Os dias do cartão só preveem os meses que ainda não têm fatura.

- Cada cartão tem **uma fatura por mês de vencimento**. O ajuste não pode trocar esse mês.
- Ajustar as datas não move compras. A API devolve as que, pela data, são de outra fatura (também quando as datas salvas são as mesmas, para a pessoa poder voltar à lista), e a pessoa escolhe quais mover (`POST /api/invoices/:id/reallocate`). As duas ações podem ser desfeitas.
- Mudar os dias do cartão atualiza as faturas que ainda não fecharam e seguem a previsão antiga. As fechadas e as ajustadas à mão ficam como estão.

## Consequências

- Não há migration. Uma fatura é considerada "prevista" quando as suas datas são iguais às que os dias do cartão dariam.
- As datas do banco precisam ser digitadas a cada mês, nos cartões que variam.
- Num cartão que vence no fim do mês, se o banco empurrar o vencimento para o dia 1º do mês seguinte, o ajuste é recusado: use o último dia do mês.
- Mudar os dias do cartão não entra no "desfazer", como já era.
