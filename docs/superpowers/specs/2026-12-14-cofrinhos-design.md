# Cofrinhos

## Por quê

Hoje o Fluxo só guarda dinheiro para a fatura (depósitos do float, PR #12). O Samuel controla no Notion uma tabela de cofrinhos com descrição, data atualizada, valor, banco e observação: emergência, dízimo, reserva, dinheiro para dívidas e o float de cada fatura, guardado às vezes num banco diferente do cartão (float do BB guardado no PicPay). Ele quer ver no app, de um jeito simples, **quanto tem guardado e para quê**, e parar de usar o Notion para isso.

Critério de sucesso: a tabela do Notion pode ser abandonada; a tela mostra o total, o total por conta e cada cofrinho; o float da fatura continua dizendo quanto falta guardar.

## Objetivos

- Cofrinho com descrição, conta, valor (centavos), data da última atualização e observação livre.
- Tela **Cofrinhos** com total geral, total por conta e a lista.
- O float de uma fatura é um cofrinho ligado a ela; ele entra no total e diz em que conta está.
- Criar e arquivar contas em Cadastros (hoje elas só são listadas).

## Fora do escopo

- Histórico de movimentos: o cofrinho é uma **foto do saldo** (escolha do Samuel). A observação é o lugar para anotar o que mudou.
- Rendimento automático, meta de valor, gráfico, comando de voz ou tool do agente.
- Importar a tabela do Notion (os valores são digitados à mão).

## Anti-objetivos

- Lançar o mesmo dinheiro duas vezes (um cofrinho geral e um float separado).
- Dado real no repositório: seeds, testes e prints usam valores fictícios.

## Caminhos considerados

| Caminho                                            | A favor                                                                     | Contra                                                                   |
| -------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **A. Um cofrinho só, fatura opcional (escolhido)** | Um lugar para "quanto tenho e onde"; o float sabe a conta e entra no total. | Troca depósitos por saldo: migração, mudança em `floatOf` e no desfazer. |
| B. Cofrinhos à parte, float como hoje              | Não mexe no que funciona.                                                   | Dois jeitos de guardar; o float não tem conta e fica fora do total.      |
| C. Cofrinhos sem ligação com a fatura              | Menor.                                                                      | O float sai do total ou é lançado duas vezes.                            |

O Samuel escolheu A depois de ver os protótipos dos dois.

## Comportamento

### Tela Cofrinhos (`/cofrinhos`, novo item no menu)

```
Cofrinhos                                   [Novo]
R$ 6.120,00
PicPay 3.320,00 · BB 2.800,00

Emergência   [PicPay]                     3.000,00
  atualizado 04/12 · usei 200 no mercado
Float BB · vence 10/01 [PicPay]             170,00
  fatura · falta guardar 330,00
...
```

- Ordem: maior valor primeiro. Cofrinho com valor 0 continua na lista até ser arquivado.
- Tocar num cofrinho abre a edição: descrição, conta, valor, data (padrão hoje, no fuso do usuário) e observação. Salvar troca o saldo (foto), não soma.
- **Arquivar** tira da lista e do total; dá para desfazer.
- O valor obedece ao "esconder valores" que já existe.

### Cofrinho da fatura

- No painel da fatura, o **Guardar** vira **Atualizar cofrinho**: valor, conta e data. Se a fatura ainda não tem cofrinho, ele é criado com a descrição "Float <cartão> · vence <dd/mm>".
- Cada fatura tem no máximo um cofrinho (`invoiceId` único).
- **No cofrinho** da fatura = quitações da fatura + saldo do cofrinho ligado. **Falta guardar** e **sobra** seguem a regra atual. O limite "não passa do que falta guardar" deixa de existir: se passar, aparece sobra.
- **Paguei a fatura**: além do que já faz, zera o cofrinho ligado e o arquiva. Desfazer o pagamento devolve o saldo e tira do arquivo.
- Se o cofrinho ligado for arquivado à mão, a fatura volta a mostrar só as quitações.

### Início

A linha "No cofrinho X · falta guardar Y" de cada cartão continua igual, agora lendo o saldo do cofrinho ligado.

## Modelo

Tabela nova `SavingsBox`:

| Campo                     | Tipo              | Nota                                                                   |
| ------------------------- | ----------------- | ---------------------------------------------------------------------- |
| `id`, `userId`            |                   |                                                                        |
| `name`                    | `String`          | descrição                                                              |
| `accountId`               | `String?`         | conta onde o dinheiro está; nulo só nos migrados ("sem conta" na tela) |
| `amountCents`             | `Int`             | ≥ 0                                                                    |
| `updatedOn`               | `@db.Date`        | data da última atualização                                             |
| `note`                    | `String?`         | observação                                                             |
| `invoiceId`               | `String? @unique` | só no float                                                            |
| `archivedAt`, `createdAt` |                   |                                                                        |

`FloatDeposit` sai do schema.

**Migração:** para cada fatura **em aberto** com depósitos, cria um `SavingsBox` com a soma, `updatedOn` = data do último depósito, sem conta. Faturas pagas já tinham o cofrinho zerado: seus depósitos são descartados. Depois, a tabela `FloatDeposit` é removida.

Desfazer: entradas antigas do `AuditLog` com `entityType = 'FloatDeposit'` deixam de ser desfeitas (o desfazer as ignora, como faz com ações que não reconhece). Criar, atualizar e arquivar um cofrinho geram auditoria com o estado anterior, para o "desfaz". O pagamento da fatura passa a guardar no payload o saldo anterior do cofrinho ligado.

## Regras de domínio

Em `domain/`, com testes antes. Aprovar este desenho autoriza escrever essas regras como exceção à regra do `CLAUDE.md`, como nos desenhos anteriores:

- `float.ts`: `depositedCents` vira `boxCents` (saldo do cofrinho ligado); o resto da regra não muda.
- `savings.ts`: total geral e total por conta dos cofrinhos ativos, em centavos.

## Entregas

Um PR, branch `feat/cofrinhos`:

1. Contas em Cadastros (criar, arquivar).
2. Schema, migração, domínio e rotas de cofrinhos (`/api/savings`), troca dos depósitos pelo cofrinho da fatura, desfazer.
3. Tela Cofrinhos e painel da fatura.

## Decisões tomadas na revisão (chamadas do Claude, a conferir)

- **Cofrinho da fatura arquivado à mão:** "Atualizar cofrinho" tira o mesmo cofrinho do arquivo e troca o saldo. A vaga de `invoiceId` continua única.
- **Contas:** o formulário em Cadastros pede nome e tipo (`kind`), com "Poupança" (`SAVINGS`) como padrão. Arquivar uma conta com cofrinhos ativos é bloqueado, com uma mensagem que diz quais cofrinhos usam a conta. Entradas antigas não bloqueiam.
- **Conta obrigatória:** criar ou editar um cofrinho exige uma conta, inclusive um migrado que for editado. Os migrados ficam "sem conta" até lá. Sem nenhuma conta cadastrada, o painel da fatura e a tela Cofrinhos mostram um link para cadastrar a primeira.
- **API de depósitos:** `POST /invoices/:id/deposits`, `DELETE /deposits/:id` e o campo `deposits` do detalhe saem direto. Nenhum outro cliente usa (a integração com o `jarvis-claps` é a Fase 6, ainda não feita).
- **Desfazer a criação** de um cofrinho apaga o cofrinho. O vínculo com a fatura usa `onDelete: Cascade`.

## Deixado para quem constrói

Nomes de rotas e componentes, o layout da edição (folha ou página), mensagens de erro e o texto exato dos botões, desde que siga o comportamento acima.
