# 0002. Datas de calendário sem fuso e instantes em UTC

- Status: Aceita
- Data: 2026-10-26

## Contexto

Fatura, vencimento e data da compra são datas de calendário. Lembretes, prazos
com hora e `createdAt` são instantes. O usuário padrão está em
`America/Manaus` (UTC-4): uma compra às 21h de segunda já é terça em UTC.
O servidor e o celular podem estar em fusos diferentes do usuário.

## Decisão

- Datas de calendário (compra, vencimento, fechamento) são `DATE` no banco, sem
  fuso, e trafegam na API como `YYYY-MM-DD`.
- Instantes (`createdAt`, `dueAt`, `remindAt`) são `timestamptz` e trafegam em
  ISO 8601 com UTC.
- `Invoice.paidAt` é um instante (`timestamptz`); `Settlement.paidOn` é uma data
  de calendário (`DATE`).
- No schema do Prisma, todo campo de instante usa `@db.Timestamptz(3)`; sem isso,
  o Prisma cria `timestamp(3)` sem fuso no PostgreSQL.
- O fuso é uma propriedade do usuário (`User.timezone`, padrão `America/Manaus`).
- "Hoje" e "este mês" são calculados no servidor a partir do fuso do usuário,
  nunca do fuso do servidor ou do aparelho.
- A data da compra é a que o usuário informa; quando ele não informa, usa-se o
  "hoje" do seu fuso. A alocação na fatura usa essa data diretamente, sem
  conversão.

## Alternativas consideradas

- Tudo em UTC: simples, mas "hoje" e "este mês" ficam errados perto da meia-noite.
- Datas locais sem fuso para tudo: perde o instante exato de lembretes.
- Fuso do aparelho: muda quando o usuário viaja e fica diferente entre aparelhos.

## Consequências

- Teste obrigatório: compra às 21h em Manaus cai na data certa (passo 2.1).
- Mudar o fuso do usuário afeta só o cálculo de "hoje", nunca datas já gravadas.
- Consultas como "quanto gastei de Uber este mês" usam o intervalo do mês no
  fuso do usuário.
