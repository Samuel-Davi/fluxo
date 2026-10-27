# 0001. Dinheiro em centavos inteiros, só em reais

- Status: Aceita
- Data: 2026-10-26

## Contexto

O app registra gastos, parcelas, divisões e receitas. O schema já guarda valores
como `Int` em centavos, sem campo de moeda. Erros de arredondamento em parcelas e
divisões são o defeito mais provável do domínio.

## Decisão

- Todo valor monetário é um inteiro em centavos de real (R$ 10,98 = 1098).
- Não há campo de moeda: o app é só em reais. Compra em moeda estrangeira é
  registrada pelo valor já convertido que aparece na fatura.
- Na divisão em N parcelas, o resto dos centavos vai para a primeira parcela, e a
  soma das parcelas é sempre igual ao total.
- A soma das divisões (shares) de uma parcela é sempre igual ao valor da parcela.
- A API troca valores como inteiros em centavos. Só as telas e a voz convertem
  para "R$ 10,98" ou "dez e noventa e oito".
- Todo valor é positivo (> 0) e abaixo do limite do `Int` (cerca de
  R$ 21 milhões) em `Transaction` (gastos e receitas), `Installment`, `Share` e
  `Settlement`. Isso é validado na API (zod) e no banco (CHECK).
- Pessoa sem parte numa parcela não tem `Share`; não existe `Share` de valor zero.
- Estorno fica fora da v1.

## Alternativas consideradas

- `Decimal` do Prisma: exato, mas mais pesado de trafegar e de testar, e o
  problema do resto de centavos continua.
- `BigInt`: remove o limite de R$ 21 milhões, que não é um problema real aqui.
- Ponto flutuante: descartado, por erro de arredondamento.
- Campo de moeda: descartado agora; custo alto e nenhum uso previsto.

## Consequências

- Somas e comparações ficam exatas, e testes de unidade cobrem as regras de
  parcela e divisão.
- Conversão de entrada ("10,98", "dez e noventa e oito") é feita em um só lugar
  e testada.
- Passar a aceitar outra moeda exigiria um novo ADR e uma migration.
- O Prisma não declara CHECK no schema; as restrições entram como SQL na
  migration (confirmar na documentação atual do Prisma).
