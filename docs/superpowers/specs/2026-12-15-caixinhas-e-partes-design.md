# Caixinhas com partes, destino da quitação e aviso de vencimento

## Por quê

O PR #20 criou cofrinhos soltos, cada um com conta e saldo. Na vida real o Samuel tem **uma caixinha por banco** (a da Conta Banco, por exemplo) e separa o dinheiro dela por finalidade: float de cada fatura, emergência, dízimo, reserva. Hoje essa divisão fica escrita na observação de um único cofrinho. Ele quer:

1. ver e mexer nessas **partes** dentro da caixinha;
2. quando alguém paga, **decidir o destino do dinheiro**: guardar no float da fatura (rendendo até o vencimento), adiantar a fatura ao banco, ou só quitar;
3. um **aviso no app** perto do vencimento, para tirar o dinheiro da caixinha e pagar o cartão.

Critério de sucesso: a observação deixa de ser usada para dividir o dinheiro; o "falta guardar" da fatura reflete só o dinheiro que existe para pagá-la; o Início avisa antes do vencimento.

## Objetivos

- **Caixinha**: nome, conta, saldo (o banco manda: digitado olhando o app do banco), data da atualização.
- **Partes** da caixinha: nome, valor, observação, fatura opcional (float). O que sobra do saldo é **não separado**.
- **Destino da quitação**: guardar no float, adiantar a fatura ou só quitar.
- **Adiantamento** de fatura, com ou sem quitação de origem.
- **Aviso no Início** alguns dias antes do vencimento.

## Fora do escopo

- Notificação push no celular (fica para depois, ADR 0005).
- Calcular ou estimar rendimento.
- Histórico de movimentos da caixinha além do que o desfazer já guarda.

## Anti-objetivos

- Contar o mesmo dinheiro duas vezes (quitação e float, ou parte e saldo).
- Mudar os números de hoje na migração: o "falta guardar" de cada fatura em aberto continua o mesmo logo depois do deploy.
- Dado real no repositório: testes, seeds e prints com valores fictícios.

## Caminhos considerados

| Caminho                                                   | A favor                                                     | Contra                                                              |
| --------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------- |
| **A. Caixinha e parte como tabelas próprias (escolhido)** | Nomes do código batem com a tela; regras simples de testar. | Migração refaz a tabela do PR #20.                                  |
| B. Cofrinhos atuais viram partes, caixinha por cima       | Migração menor.                                             | "Cofrinho" passa a significar "parte" no código; regras espalhadas. |
| C. Partes como lista dentro da caixinha                   | Menor ainda.                                                | Sem histórico, sem desfazer por parte, sem ligação com a fatura.    |

O Samuel escolheu A. Antes disso decidiu: **o banco manda no saldo** (não a soma das partes), e o aviso é **no app**, com push para depois.

## Comportamento

### Tela Cofrinhos

```
Total guardado                                      R$ 4.495,64
Conta Banco R$ 4.495,64

Caixinha · Conta Banco · atualizada 15/12          R$ 4.495,64
  Emergência                                       R$ 4.010,87
  Float BB · vence 10/01     falta guardar 30,50   R$   269,50
  Dízimo                                           R$   190,00
  Reserva                                          R$    25,27
  Não separado                                     R$     0,00
[Atualizar saldo] [Nova parte] [Mover entre partes]
```

- Pode haver várias caixinhas (uma por banco ou mais). O total geral e o total por conta somam os **saldos** das caixinhas.
- **Atualizar saldo**: valor e data. Não mexe nas partes; a diferença cai em **não separado**.
- **Não separado** = saldo − soma das partes. Se for negativo, aparece em vermelho "faltam R$ X nas partes" até o Samuel ajustar.
- **Nova parte / editar parte**: nome, valor, observação. Trocar o valor de uma parte só mexe no não separado.
- **Mover entre partes**: de uma parte (ou do não separado) para outra, um valor. O saldo não muda.
- **Arquivar** parte ou caixinha, com desfazer. Arquivar a caixinha arquiva as partes junto. Parte com valor > 0 pode ser arquivada; o valor volta para o não separado.
- Partes em ordem de valor, a maior primeiro; o não separado por último.

### Float da fatura

- O float de uma fatura é uma **parte ligada a ela** (no máximo uma parte ativa por fatura), dentro de uma caixinha.
- Na fatura, **Atualizar float** escolhe a caixinha e o valor da parte. Se a fatura ainda não tem parte, ela é criada com o nome "Float <cartão> · vence <dd/mm>" (até 40 caracteres, como hoje). Trocar o valor da parte por aqui também ajusta o saldo da caixinha pela diferença (é dinheiro entrando ou saindo dela).
- **No cofrinho** da fatura = parte de float + adiantamentos. As quitações **deixam de contar sozinhas**.
- **Falta guardar** = total − no cofrinho (mínimo 0); **sobra** quando passa.
- **Paguei a fatura**: tira a parte de float da caixinha (saldo cai pelo valor da parte), arquiva a parte, quita a minha parte como hoje. Desfazer devolve tudo.

### Destino da quitação

Ao quitar a parte de alguém numa fatura em aberto:

```
Ana te pagou R$ 40,00 (fatura BB · vence 10/01)
(•) Guardar no float        caixinha: [Conta Banco ▾]
( ) Adiantar a fatura
( ) Só quitar
```

- **Guardar no float**: soma o valor na parte de float da fatura (cria se não houver) e no saldo da caixinha escolhida. Padrão, com a última caixinha usada.
- **Adiantar a fatura**: cria um **adiantamento** na fatura com o valor e a data da quitação.
- **Só quitar**: só a quitação; o falta guardar não muda.
- Quitação em fatura já paga, ou parte sem fatura: só quitar, sem perguntar.
- Desfazer a quitação desfaz o destino junto.
- Se a parte de float já está numa caixinha, guardar usa essa caixinha (o seletor só aparece quando a fatura ainda não tem parte).

### Adiantamento sem quitação

Na fatura, **Adiantar** registra um valor e uma data pagos ao banco antes do vencimento, e pergunta de onde saiu o dinheiro:

```
Adiantar fatura BB · vence 10/01
Valor [ 200,00 ]   Data [ 15/12 ]
(•) Do float desta fatura   (Conta Banco · R$ 269,50 na parte)
( ) De outro dinheiro
```

- **Do float** (padrão quando a parte de float tem valor): o valor sai da parte e do saldo da caixinha e vira adiantamento. "No cofrinho" e "falta guardar" não mudam (o dinheiro só trocou de lugar); o valor a pagar no vencimento e o valor a tirar da caixinha no aviso diminuem. O valor não pode passar do que está na parte (409).
- **De outro dinheiro**: só o adiantamento; o "falta guardar" diminui.
- A fatura mostra "Adiantado R$ X". Remover o adiantamento ou desfazer devolve tudo (inclusive à parte e à caixinha, no caso "do float"). O adiantamento guarda de onde veio (`fromPartId` opcional) para isso.

### Aviso no Início

- Para cada fatura em aberto com vencimento em até **3 dias** (no fuso do usuário), sem estar paga, o Início mostra no topo:
  - "BB vence em 2 dias: tire R$ 269,50 da caixinha Conta Banco e pague R$ 300,00." (com parte de float)
  - "BB vence amanhã: pague R$ 300,00." (sem parte de float)
  - "BB vence hoje: …"
- Valor a pagar = total − adiantamentos (a fatura do banco inclui as partes dos outros).
- O aviso some quando a fatura é paga.

### Assistente (Fase 4)

O comando de quitação por frase passa a dizer o destino no resumo e usa o padrão: "Quitar R$ 40,00 da Ana e guardar no float da fatura BB (caixinha Conta Banco). Confirma?". Sem caixinha cadastrada, só quita. Quando a quitação por frase cobre várias faturas, cada quitação vai para o float da sua própria fatura. A frase pode pedir outro destino ("e adianta a fatura", "só quita"), se as regras reconhecerem; senão, vale o padrão.

## Modelo

- `SavingsBox` (do PR #20) vira **caixinha**: `name`, `accountId` (obrigatório nas novas), `amountCents` (saldo do banco), `updatedOn`, `note`, `archivedAt`. Sai `invoiceId`.
- Nova `SavingsPart`: `boxId`, `name`, `amountCents ≥ 0`, `note`, `invoiceId? @unique` (só entre ativas, como hoje), `archivedAt`, `createdAt`.
- Nova `InvoiceAdvance`: `invoiceId`, `amountCents`, `paidOn @db.Date`, `settlementId?` (a quitação que a originou), `fromPartId?` (a parte de float de onde o dinheiro saiu), `createdAt`.
- `Settlement` ganha `destination` (`FLOAT` | `ADVANCE` | `NONE`), padrão `NONE`.

### Migração (sem mudar os números de hoje)

1. Os cofrinhos ativos de cada conta viram **uma caixinha por conta** (nome "Caixinha", saldo = soma, data = a mais recente). Os sem conta viram uma caixinha "Sem conta".
2. Cada cofrinho antigo vira uma **parte** da sua caixinha, com o mesmo nome, valor, observação e fatura.
3. Quitações das partes de outras pessoas (não "Eu") em faturas **não pagas** (decisão do Samuel):
   - fatura **aberta** (hoje antes do fechamento, no fuso do usuário): o dinheiro está na caixinha. A quitação vira `destination = FLOAT` e o valor soma na parte de float da fatura (criada se não houver). O **saldo da caixinha não muda**, porque já inclui esse dinheiro; o não separado diminui (e pode ficar negativo, com o aviso em vermelho). A caixinha é a da parte de float da fatura; sem parte, a única caixinha ativa; com várias, a de atualização mais recente; sem nenhuma, uma caixinha "Sem conta" criada para isso.
   - fatura **fechada** (fechamento já passou) e não paga: o dinheiro já foi pago ao banco. Vira `destination = ADVANCE` com um adiantamento por quitação.
   - Quitações de faturas pagas e da parte "Eu" ficam `NONE`.
     Assim "no cofrinho" de cada fatura não paga continua com o mesmo valor de antes.
4. Cofrinhos arquivados viram caixinhas e partes arquivadas.

## Regras de domínio

Em `domain/`, com testes antes. Aprovar este desenho autoriza escrevê-las, como nos desenhos anteriores:

- `float.ts`: `floatOf({ totalCents, advancedCents, partCents, paid })`.
- `savings.ts`: não separado de uma caixinha; totais por conta pelos saldos.
- `due-reminder.ts`: quais faturas avisar (dias até o vencimento no fuso, limite de 3) e o texto do valor a tirar e a pagar.

## Entregas

Um PR, branch `feat/caixinhas`, nesta ordem:

1. Modelo, migração e regras de domínio.
2. API de caixinhas, partes, adiantamentos, destino da quitação e desfazer.
3. Telas: Cofrinhos com caixinhas e partes, painel da fatura, diálogo da quitação.
4. Aviso no Início.
5. Assistente: destino no resumo da quitação.
6. README.

## Decisões tomadas na revisão (chamadas do Claude, a conferir)

- **Nada fica negativo:** toda subtração automática (pagar a fatura, remover ou desfazer uma quitação guardada no float, tirar valor da parte) para em zero, tanto na parte quanto no saldo da caixinha. Como o banco manda, o Samuel corrige com "Atualizar saldo".
- **Remover uma quitação à mão** desfaz o destino dela pelo valor: tira da parte e do saldo (parando em zero) ou apaga o adiantamento ligado. O desfazer de ações segue a ordem de sempre (a última primeiro), então ele reverte pelo estado guardado.
- **Trocar a caixinha no "Atualizar float"** move a parte: o saldo da caixinha antiga cai pelo valor da parte e o da nova sobe.
- **Padrão do destino:** a caixinha da última parte de float criada; sem nenhuma, a única caixinha ativa; com várias, a de atualização mais recente. Sem campo novo no banco. O assistente usa a mesma regra.
- **Fatura vencida e não paga** continua no aviso: "BB venceu há 2 dias: …", até ser paga.

## Deixado para quem constrói

Nomes de rotas e componentes, layout de "mover entre partes", textos exatos de botões e erros, desde que siga o comportamento acima.
