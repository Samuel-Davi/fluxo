# Fluxo

[![CI](https://github.com/Samuel-Davi/fluxo/actions/workflows/ci.yml/badge.svg)](https://github.com/Samuel-Davi/fluxo/actions/workflows/ci.yml)

App pessoal de finanças para o dia a dia: cartões de crédito, compras parceladas, gastos divididos com outras pessoas e entradas. É uma web instalável no celular, com API própria. Já aceita comandos por texto, lidos por regras e sempre com confirmação antes de gravar; depois vêm a voz (o assistente **Jarvis**) e as tarefas e projetos.

<p>
  <img src="docs/img/fluxo-comando.gif" width="300" alt="Comando digitado: a frase vira um gasto de R$ 10,98 no cartão BB, que só é gravado depois de Confirmar; em seguida, a pergunta sobre a fatura do BB já mostra o novo total">
</p>

<p>
  <img src="docs/img/celular-inicio.png" width="260" alt="Tela Início no celular: total a pagar, cartões deslizantes e quem te deve">
  <img src="docs/img/celular-fatura.png" width="260" alt="Fatura filtrada por cartão e responsável, com botão de quitar">
  <img src="docs/img/celular-gastos.png" width="260" alt="Gastos em linha do tempo">
</p>

<p>
  <img src="docs/img/desktop-inicio.png" width="400" alt="Tela Início no computador, tema claro">
  <img src="docs/img/desktop-inicio-escuro.png" width="400" alt="Tela Início no computador, tema escuro">
</p>

_Todos os dados das capturas são fictícios._

## O que faz hoje

- **Comandos por texto**: "cadastre um gasto no cartão do BB de Uber para casa, 10,98, hoje" vira uma proposta que só grava depois de Confirmar; perguntas como "quanto falta na fatura do BB?" respondem na hora. As frases são lidas por regras, sem IA na nuvem.
- **Fatura certa pela data da compra**, respeitando o dia de fechamento e o de vencimento de cada cartão. Se o banco muda as datas em um mês, dá para ajustar só aquela fatura.
- **Parcelamento** sem perder centavo: o resto da divisão vai para a 1ª parcela e cada parcela cai na fatura seguinte.
- **Divisão** de cada parcela entre pessoas, por igual, por valor, por percentual ou "resto para mim".
- **Gastos constantes**: lançados a cada mês no dia certo, com edição dos próximos (inclusive a data) e encerramento.
- **Caixinhas com partes**: cada caixinha tem conta, saldo, data e observação, dividida em partes, e o total geral e por conta. A parte da fatura (o float) mostra quanto falta guardar e anota o rendimento no pagamento.
- **Destino da quitação**: ao quitar uma pessoa, o dinheiro pode ser guardado no float da caixinha, adiantado na fatura ou só quitado. **Quitar tudo** faz isso com todas as compras da pessoa na fatura de uma vez, e **Quitar parte** paga da compra mais antiga para a mais nova até o valor acabar.
- **Adiantamento da fatura**, do float ou de outro dinheiro, que reduz o que falta guardar e pagar ao banco.
- **Aviso de vencimento** no Início: faltando até 3 dias, ou vencida e não paga, diz quanto tirar da caixinha e quanto pagar.
- **Busca de gastos** por texto, cartão e período, sem ligar para acento.
- **Ordem dos cartões** no Início escolhida por você, igual em todos os aparelhos.
- **Análise**: quem te deve no total e por cartão, com o que cada pessoa gasta, os maiores gastos e a mudança mês a mês, com filtros por cartão, pessoa e categoria.
- **Categorias**: cada gasto novo recebe a do último gasto de mesma descrição, e os antigos são classificados em lote, sem IA.
- **Quem te deve** no Início, com o total de cada pessoa, quitação parcial, que pode ser removida, e atalho que abre a fatura já filtrada.
- **Alterar, remover e desfazer** a última ação, com registro de auditoria.
- **Cadastros**: cartões e pessoas podem ser adicionados, editados e arquivados pela própria web; categorias, adicionadas e renomeadas.
- **Entradas** (renda) e relatório de gastos por estabelecimento, categoria ou pessoa em um período (o relatório ainda só na API).
- Web responsiva e instalável (PWA), com tema claro e escuro e opção de ocultar valores.

## Arquitetura

```mermaid
flowchart LR
  web["Web (React + Vite, PWA)"] -->|"/api/* na mesma origem"| api
  jarvis["jarvis-claps (voz no PC)"] -.->|"planejado"| api
  subgraph api["API (Node + Fastify)"]
    routes["rotas + validação zod"] --> domain["domain: regras puras, sem I/O"]
    routes --> repo["repository"]
  end
  repo -->|Prisma| db[("PostgreSQL")]
  shared["packages/shared: schemas zod e tipos"] -.- web
  shared -.- routes
```

Em produção, a web está na Vercel, a API no Render e o banco na Neon. O CI do GitHub Actions publica os dois quando a `main` passa. Detalhes em [docs/operacao.md](docs/operacao.md).

Monorepo [pnpm](https://pnpm.io/workspaces):

```
apps/
  api/          API (Node + TypeScript strict, Fastify 5, Prisma 7)
  web/          web instalável (React 19 + Vite)
packages/
  shared/       schemas e tipos usados pelos dois lados
```

## Decisões principais

| Decisão                                                                                                         | Por quê                                                            |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Dinheiro em centavos inteiros ([ADR 0001](docs/adr/0001-dinheiro-em-centavos.md))                               | `float` erra em soma e divisão.                                    |
| Datas de calendário no fuso do usuário ([ADR 0002](docs/adr/0002-datas-e-fuso.md))                              | Um gasto às 21h em Manaus já é "amanhã" em UTC.                    |
| O backend calcula; a tela e o interpretador de comandos não fazem conta                                         | Parcela, divisão e total têm um só lugar, testado.                 |
| Access token em memória e refresh token em cookie `HttpOnly` ([ADR 0006](docs/adr/0006-autenticacao-na-web.md)) | O token não fica ao alcance de um script na página.                |
| Sem IA na nuvem para dados reais ([ADR 0007](docs/adr/0007-interpretacao-sem-nuvem.md))                         | Privacidade e custo zero no uso diário.                            |
| Medir antes de criar índice ([ADR 0013](docs/adr/0013-indices-do-resumo-da-fatura.md))                          | Com 10 mil gastos fictícios, o índice candidato não melhorou nada. |

Todas em [docs/adr](docs/adr/README.md).

## Qualidade e segurança

- Testes com Vitest: regras de domínio, rotas contra um PostgreSQL real e componentes com React Testing Library.
- O CI roda formatação, lint, checagem de tipos, testes e build em cada push.
- Senhas com Argon2id, cabeçalhos com helmet, limite de requisições por IP e de tentativas de login por conta ([ADR 0012](docs/adr/0012-limite-de-login-por-conta.md)).
- Os dados são separados por usuário desde o schema ([ADR 0003](docs/adr/0003-multiusuario-e-exclusao.md)).

## Como rodar

Precisa de Node.js 24, pnpm 12 (`corepack enable`) e Docker.

```bash
node scripts/subir.js
```

O comando instala as dependências, cria o `apps/api/.env` com segredos aleatórios (se não existir), sobe o PostgreSQL, aplica as migrations, cria um usuário de demonstração num banco vazio e liga a API e a web. O e-mail e a senha ficam em `SEED_USER_EMAIL` e `SEED_USER_PASSWORD`, no `apps/api/.env`.

- Web: <http://localhost:5173>
- API: <http://localhost:3333> (documentação OpenAPI em `/docs`)

Portas ocupadas:

```bash
PORT=3334 WEB_PORT=5174 node scripts/subir.js
```

Se já houver um servidor web deste projeto aberto, feche-o antes: o Vite não liga um segundo.

Para rodar os testes, com o banco no ar:

```bash
pnpm test
```

Outros comandos: `pnpm typecheck`, `pnpm lint`, `pnpm format`, `pnpm build` e `pnpm db:down`.

## Limitações

- Voz ainda não existe. Os comandos por texto entendem um conjunto de frases (32 de 33 na medição com frases fictícias) e, quando não entendem um gasto, abrem o formulário com o que reconheceram.
- Tarefas e projetos estão só no schema do banco.
- A regra de fechamento da fatura foi conferida com uma fatura real só. A fatura de uma parcela pode ser mudada à mão.
- Gastos constantes valem só para cartão, uma vez por mês, e são lançados quando o app é aberto.
- Pagar a fatura quita a sua parte, e gasto com parte quitada não pode ser alterado nem removido antes de remover a quitação, em Faturas.
- O rendimento da caixinha é só anotado: o app não calcula nem estima.
- Cartão ou pessoa arquivada não pode ser desarquivada.
- Mudar os dias de um cartão atualiza só as faturas que ainda não fecharam, sem mover as compras já lançadas.
- Não há cadastro de usuário nem recuperação de senha.
- Não funciona sem internet.
- A API usa o plano gratuito do Render, que dorme: a primeira chamada pode levar cerca de um minuto.

## Próximos passos

1. Demonstração com um LLM, só com dados fictícios.
2. Integração com o `jarvis-claps`, para consultar e lançar por voz no PC.
3. Tarefas e projetos com percentual de progresso.

A ordem completa está no [story map](docs/story-map.md). Os critérios de cada passo estão no [roteiro](passo-a-passo.md).
