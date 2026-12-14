# Análise de gastos e dívidas

Data: 14/12/2026. Status: aprovado em 14/12/2026.

Os nomes e valores deste documento são fictícios.

## Para quê

Responder, numa tela só:

1. Quem me deve, no total e por cartão?
2. Com o que cada pessoa está gastando, eu incluso?
3. O que mudou de um mês para o outro?

Hoje é preciso somar à mão: o Início lista uma dívida por pessoa e fatura, sem total por pessoa, e deixa de fora as faturas vencidas e ainda não pagas.

**Seria um fracasso se** a tela mostrasse um total que não bate com as faturas, ou se ainda fosse preciso somar algo de cabeça.

## Opções consideradas

| Opção                                  | A favor                                    | Contra                                                |
| -------------------------------------- | ------------------------------------------ | ----------------------------------------------------- |
| **Tela única com filtros (escolhida)** | Vê tudo junto e compara pessoas e cartões. | Página mais longa no celular.                         |
| Lista de pessoas, com tela para cada   | Mais limpa no celular.                     | Comparar exige ir e voltar, que é o problema de hoje. |
| Ampliar o Início                       | Sem tela nova.                             | Filtros e tabelas disputam espaço com as faturas.     |

## Regras dos números

- **Mês** é o do vencimento da fatura. Uma compra em 10x aparece com uma parcela em cada mês, igual ao que se cobra.
- **Gasto** é a soma das partes (`Share`) das parcelas do mês. Só gastos no cartão; removidos não contam.
- **Dívida** é a parte menos as quitações, das pessoas que não são "Eu". Pagar a fatura ao banco não quita a dívida dos outros.
- **Cartões e pessoas arquivados** continuam contando e aparecem nos filtros.
- Toda soma, variação e agrupamento é feito na API. A web só mostra.

## 1. Tela Análise (`/analise`)

```
‹ Janeiro 2027 ›    [Cartão ▾] [Categoria ▾] [Pessoa ▾]   Limpar

Te devem ao todo           Gasto do mês
R$ 1.850,00                R$ 2.400,00
Meses anteriores  200,00   +R$ 300,00 (+14%) que em dezembro
Janeiro           650,00
Próximos meses  1.000,00

Quem me deve               (•) Até janeiro  ( ) Com parcelas futuras
             Cartão A   Cartão B    Total
Ana            300,00     150,00   450,00
Bruno          400,00          –   400,00
Total          700,00     150,00   850,00

Com o que gastam           barras por categoria, divididas por pessoa
Maiores gastos do mês      os 10 maiores: descrição, cartão, pessoa, valor
Mês a mês                  colunas de 6 meses, divididas por pessoa
```

- **Mês inicial:** o vencimento mais distante entre as faturas atuais dos cartões (as que o Início mostra), limitado ao mês que vem. Se todas vencerem depois disso, o vencimento mais próximo. Sem faturas, o mês de hoje. As setas andam um mês por vez.
- **Filtros:** um valor por filtro, combináveis, guardados no endereço (`?mes=&cartao=&categoria=&pessoa=`), para o botão voltar funcionar. Valem para a tela toda. Tocar no nome de uma pessoa na tabela filtra por ela.
- **Te devem ao todo:** as três linhas sempre somam o total. Os nomes são relativos ao mês escolhido. Trocam o "atrasado" da conversa, que ficaria errado ao olhar um mês futuro.
- **Quem me deve:** começa em "Até janeiro" (meses anteriores + o mês), que é o que já dá para cobrar. A outra opção soma as parcelas futuras. Da maior dívida para a menor. Com o filtro em "Eu", a tela explica que você não deve a si mesmo.
- **Gasto do mês:** a diferença para o mês anterior em reais e em %. Sem gasto no mês anterior, sem %.
- **Com o que gastam:** as 8 maiores categorias e "Outras". Gasto sem categoria aparece como "Sem categoria".
- **Maiores gastos:** útil desde o primeiro dia, antes de tudo estar classificado. O valor é a parte das pessoas filtradas naquele mês, não a compra inteira.
- **Mês a mês:** o mês escolhido e os 5 anteriores, inclusive os zerados.
- **Pessoas nos gráficos:** "Eu" e as 4 que mais gastaram nos 6 meses têm cor própria; o resto vira "Outras pessoas". A cor de cada pessoa é a mesma nos dois gráficos.
- **Acessibilidade:** cada gráfico tem legenda, valores em texto e uma tabela equivalente em "Ver tabela". A cor nunca é a única pista.
- **Ocultar valores:** esconde também as proporções das barras e o %, como já faz o gráfico do Início.
- **Navegação:** sexto item, "Análise". No celular a barra mostra só ícones, e seis cabem em 360 px.

## 2. Início

"Quem te deve" passa a ter uma linha por pessoa, com o total dela, e um link **Ver análise**. Tocar na pessoa abre as faturas que compõem o valor, cada uma com o **Quitar** que já existe.

O período é o mesmo de "Até janeiro" na Análise, usando o mês inicial. Assim os dois totais são iguais, e as faturas vencidas passam a aparecer.

**Detalhes ao tocar (pedido de 14/12/2026):** tocar numa categoria do gráfico abre os gastos dela no mês, com os filtros da tela (até 200). Tocar num gasto, na Análise ou em Gastos, abre a compra inteira: categoria, loja, observação, divisão e parcelas. "Outras" não abre, porque junta várias categorias.

## 3. Categorias

A API já aceita categoria no gasto; falta a web, e nenhum gasto tem uma.

- **No gasto e no gasto constante:** campo Categoria, opcional, com "Nova categoria…" ali mesmo. Editar uma constante hoje regrava o modelo inteiro; a resposta da API passa a trazer a categoria, para a edição não apagá-la.
- **Sugestão pelo histórico:** num gasto novo, o campo se preenche com a categoria da compra mais recente de mesma descrição. Maiúsculas, acentos e espaços a mais não contam. A escolha feita à mão nunca é trocada, e sem histórico o campo fica vazio. Ao editar, nada é sugerido.
- **Classificar gastos (`/classificar`):** lista os gastos sem categoria agrupados por descrição, com busca, seleção de vários (ou de todos os mostrados) e a categoria a aplicar. Chega-se por um aviso na Análise, "12 gastos sem categoria". Mudar a categoria não mexe em parcelas nem quitações.
- **Desfazer** reverte a classificação em lote de uma vez.
- **Cadastros:** lista de categorias, com adicionar e renomear.
- **Categorias iniciais:** enquanto não houver nenhuma de gasto, um botão cria as dez sugeridas: Transporte, Comer fora, Mercado, Casa, Assinaturas, Educação, Eletrônicos, Lazer, Pessoal e Dívidas. Dívidas separa parcelamento de fatura, que paga gasto antigo, do consumo novo.
- **Gráfico:** mostra até 12 categorias antes de juntar o resto em "Outras" (eram 8), para caberem as dez e "Sem categoria".

Classificar um gasto lançado por uma constante não muda a constante. Para os próximos meses, a categoria é escolhida nela.

**Alternativas para o gasto novo (decisão de 14/12/2026):** escolher sempre à mão é mais simples, mas pede um toque em todo gasto; regras fixas por palavra erram quando a mesma marca vende coisas diferentes e pedem outra tela. O Samuel escolheu o histórico, que não usa IA nem pede manutenção.

## Como fica por dentro

| Rota                                 | O que faz                                                                                      |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `GET /api/reports/analysis`          | `month`, `cardId`, `categoryId` (ou `none`), `personId`, todos opcionais. Devolve a tela toda. |
| `GET /api/reports/analysis/expenses` | Gastos de uma categoria (ou `none`) num mês, com os mesmos filtros.                            |
| `GET /api/overview`                  | `owed` agrupado por pessoa, com as faturas dentro.                                             |
| `GET /api/categories/suggestions`    | Categoria mais recente de cada descrição.                                                      |
| `GET /api/expenses/uncategorized`    | Gastos sem categoria, agrupados por descrição.                                                 |
| `POST /api/expenses/categorize`      | Aplica uma categoria a vários gastos sem categoria, numa transação.                            |
| `POST /api/categories/defaults`      | Cria as categorias sugeridas que faltam.                                                       |
| `PATCH /api/categories/:id`          | Renomeia.                                                                                      |

- **Consulta:** uma só, que soma parte e quitado por mês, cartão, categoria e pessoa no Postgres, como `listInvoices` já faz. Os maiores gastos são uma segunda consulta. Todas filtram por `userId`.
- **Cálculo:** `domain/analysis.ts`, puro, recebe essas linhas e devolve os números da tela. O Início usa a mesma função para a dívida.
- **Desfazer em lote:** um registro de auditoria só, com os gastos alterados; todos voltam a ficar sem categoria.
- **Gráficos:** CSS e HTML, como o do Início, sem biblioteca nova.
- **Banco:** nenhuma migration prevista. Índice novo, só medindo antes (ADR 0013).

Cada rota recusa cartão, categoria, pessoa ou gasto de outro usuário. Erro de rede mostra a mensagem com "Tentar de novo" e mantém os filtros na tela. Sem dados, cada bloco diz isso em vez de mostrar um gráfico vazio.

## Testes

- **Domínio:** as três faixas somam o total; "Eu" fora da dívida e dentro do gasto; quitação parcial; variação com mês anterior zerado; virada de ano; agrupamento em "Outras".
- **API:** cada filtro e a combinação deles; parcela no mês certo; gasto removido; dados de outro usuário; total do Início igual ao da Análise; classificar em lote e desfazer; editar constante sem perder a categoria.
- **Web:** filtros no endereço, tocar numa pessoa, alternar o período da tabela, valores ocultos e classificar vários.
- **Navegador:** conferir em 360 px e no computador, nos temas claro e escuro.

## Entregas

Um PR só (decisão de 14/12/2026), feito em duas partes:

1. **Análise e Início.** Já responde quem deve e o que mudou. Categoria aparece como "Sem categoria".
2. **Categorias.** Campo, classificação em lote e cadastro.

## Regras de domínio

Aprovar este desenho autoriza escrever `domain/analysis.ts`, `domain/classification.ts` e seus testes, como exceção à regra do `CLAUDE.md`, do mesmo jeito que no desenho de constantes e float.

## Fora do escopo

Orçamento por categoria, previsão de gastos, exportação, entradas na análise, gasto fora do cartão, sugestão de categoria por IA ou por regras, subcategorias, excluir categoria, quitar direto na Análise e tools do agente.
