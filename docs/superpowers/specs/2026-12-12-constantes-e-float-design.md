# Gastos constantes e float

Data: 12/12/2026. Status: aprovado em 12/12/2026.

## Para quê

- **Constantes:** assinaturas e outros gastos que se repetem todo mês, sem parcelas, sem lançar à mão.
- **Float:** saber quanto do valor de cada fatura já está guardado (rendendo num cofrinho), quanto falta guardar e quanto rendeu até o pagamento.

Entregas separadas, cada uma no seu PR: primeiro os constantes, depois o float.

## 1. Gastos constantes

### Comportamento

- No formulário de gasto no cartão, a opção **Repete todo mês**. Com ela ligada, o campo de parcelas some (é sempre 1).
- O gasto de cada mês é lançado **no dia dele**, na fatura que a data indicar. Meses sem o dia (31 em fevereiro) usam o último dia.
- Se a data inicial for passada, o app lança todos os meses desde ela até hoje.
- Cada mês vira um gasto normal: dá para editar o valor, a divisão ou remover só aquele. Removido, não volta.
- Na tela Gastos, uma lista **Constantes** mostra as regras ativas, com **Editar** e **Encerrar**.
  - Editar muda valor, descrição, cartão e divisão **dos próximos lançamentos**.
  - Encerrar para de lançar. O que já foi lançado fica.
- Cartão arquivado: a regra para de lançar.
- **Desfazer** logo depois de criar remove a regra e o que ela lançou. Os lançamentos mensais automáticos não entram no "desfazer".

### Quando o app lança

| Opção                          | A favor                                                                 | Contra                                                     |
| ------------------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| **Ao abrir o app (escolhida)** | Sem infraestrutura nova; funciona com a API dormindo no plano gratuito. | Só lança quando há uma leitura.                            |
| Job diário agendado            | Lança sozinho.                                                          | Precisa de um agendador e de um segredo para chamar a API. |

Antes de responder às leituras de gastos, faturas e Início, a API lança o que venceu. Roda dentro do lock por usuário (`inUserTransaction`), então duas telas abertas não lançam em dobro.

### Dados

`RecurringRule` já existe. Migration: acrescentar `nextDate` (`@db.Date`), a próxima data a lançar. Ela avança a cada lançamento, por isso um gasto removido ou com a data editada não é relançado. `template` guarda cartão, descrição, valor e divisão, validado com zod. Os gastos gerados têm `source = RECURRING`.

## 2. Float

### Comportamento

Em cada fatura:

```
BB · vence 10/01 · total 1.200,00
No cofrinho 800,00 · falta guardar 400,00
[Guardar]  [Paguei a fatura]
```

- **No cofrinho** = quitações da fatura + valores que você guardou.
  - Quando alguém te paga (**Quitar**), o valor conta sozinho no cofrinho.
  - **Guardar** anota dinheiro seu (valor e data), limitado ao que falta guardar. Dá para remover.
- **Falta guardar** = total − no cofrinho. Se um gasto for removido e sobrar dinheiro, aparece **sobra**.
- **Paguei a fatura** pede a data (padrão hoje) e o **rendimento** (opcional), que você copia do banco. Ao confirmar:
  - a fatura fica **paga** e o cofrinho dela zera, mostrando "Paga em 10/01 · rendeu 6,40";
  - as suas partes em aberto (pessoa "Eu") são quitadas junto;
  - o que os outros te devem **continua em aberto**.
- **Desfazer** reverte o pagamento, incluindo as quitações que ele criou.
- O Início mostra, na fatura atual de cada cartão, quanto está no cofrinho e quanto falta.

Se um gasto entrar depois numa fatura já paga, ela continua paga e o novo valor aparece como em aberto, para você quitar na própria linha.

Isso também resolve parcelas antigas: numa fatura passada, "Paguei a fatura" sem rendimento fecha a sua parte.

### Modelo

| Opção                                         | A favor                           | Contra                                          |
| --------------------------------------------- | --------------------------------- | ----------------------------------------------- |
| **Lista de depósitos por fatura (escolhida)** | Tem histórico e permite desfazer. | Uma tabela nova.                                |
| Um campo "guardado" na fatura                 | Menor.                            | Perde datas e não dá para desfazer um depósito. |
| Um cofrinho único, sem fatura                 | Parecido com o banco.             | Não diz quanto falta para cada vencimento.      |

Tabela nova `FloatDeposit` (fatura, valor em centavos, data). Em `Invoice`: `paidAt` e `status` já existem; acrescentar `yieldCents`.

O rendimento só é anotado: o app não calcula, não estima e não o trata como entrada.

## Regras de domínio

Escritas em `domain/`, com testes antes (aprovar este desenho autoriza, como exceção à regra do `CLAUDE.md`):

- `recurrence.ts`: datas a lançar entre `nextDate` e hoje, e a próxima.
- `float.ts`: no cofrinho, falta guardar e sobra, em centavos.

## Fora do escopo

Constante fora do cartão, frequência semanal ou anual, estimativa de rendimento, relatório de rendimento acumulado e tools do agente.
