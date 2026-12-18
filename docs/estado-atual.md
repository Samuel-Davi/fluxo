# Estado atual do Fluxo

Inventário de 15/12/2026, na `main` depois do PR #22 (commit `aad23e5`). O inventário anterior, de 25/10/2026 (fim da Fase 0), está no histórico do git.

**Resumo:** o código vai até a **Fase 4**. As Fases 0 a 2 estão fechadas. As Fases 3 e 4 estão na `main`, mas falta o "Pronto" de cada uma: conferir a regra de fechamento com três faturas reais e rodar a frase de referência no celular. A Vitrine v1 está pela metade, e as Fases 5 e 6 não começaram. Detalhe e evidências por passo em [passo-a-passo.md](../passo-a-passo.md); ordem em [story-map.md](story-map.md).

---

## 1. Por fase

| Fase                        | Situação                                                                                                                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 — Decisões e base         | Feita. O 0.5 segue desmarcado só pelo critério de saber explicar Transaction, Installment e Share de cabeça.                                                                                                                |
| 1 — Login, cartões, pessoas | Fechada: autenticação com sessão deslizante, CI/CD, deploy da API no Render + Neon.                                                                                                                                         |
| 2 — Web instalável          | Fechada: React + Vite como PWA, publicada na Vercel com `/api/*` repassado para a API.                                                                                                                                      |
| 3 — Finanças completas      | Código na `main` (PR #6 e PRs #11 a #17). Falta conferir o fechamento com mais duas faturas reais (até agora, uma).                                                                                                         |
| Vitrine v1                  | README com diagrama, capturas fictícias e subida com um comando (PR #9). Falta o vídeo ou GIF, fixar o repositório e o currículo/LinkedIn (3.6).                                                                            |
| 4 — Comandos por regras     | Código na `main` (PR #19). Falta medir com frases novas e rodar a frase de referência no celular.                                                                                                                           |
| 5 — Demonstração com LLM    | Em andamento na branch `fase-5-llm`: destaque em simulação de compra parcelada ("cabe no meu bolso?") e "quem me deve", além de frase livre de gasto, com Gemini no plano gratuito (ADR 0015). Passo 1 feito (env e trava). |
| 6 — `jarvis-claps`          | Não começou. O model `ApiToken` existe no schema, sem rota nem escopos.                                                                                                                                                     |

Fora do roteiro, já na `main`: gastos constantes (PR #11), datas reais da fatura e busca (PR #13), remover quitação (PR #15), análise de gastos e categorias (PR #17), caixinhas com partes, adiantamento e destino da quitação (PRs #20 e #21), aviso de vencimento no Início (PR #21) e a barra de baixo com cinco abas (PR #22).

## 2. API (`apps/api`)

- **Stack:** Node 24, TypeScript strict, Fastify 5 com zod, Prisma 7 com PostgreSQL, Vitest, Swagger em `/docs`.
- **Núcleo (`src/core/`):** `auth`, `config`, `db`, `errors`, `health`, `security` e `agent`.
- **Rotas (`src/app.ts`):** `/api/auth`, `/api/cards`, `/api/people`, `/api/expenses`, `/api/recurring`, `/api/incomes`, faturas, catálogo (contas e categorias), relatórios, `/api/savings`, `/api/parts`, desfazer e `/api/agent`. A lista completa está no Swagger.
- **Domínio (`src/modules/finance/domain/`, escrito pelo Samuel):** calendário e fuso, alocação de fatura, parcelas, divisão, resumo, quitação e pagamentos, desfazer, recorrência, classificação, análise, caixinhas, float, aviso de vencimento e, para o assistente, valores falados (`spoken`), frases (`phrase`, `commands`, `match`) e consultas.
- **Banco:** 20 models e 10 migrations (a última é `20261215120000_caixinhas`). `Project` e `Task` existem no schema, sem rota.

## 3. Web (`apps/web`)

React 19, Vite 8, React Router 8 e `vite-plugin-pwa`. Telas: login, Início (com o campo de comando), novo gasto, gastos, faturas, análise, classificar, entradas, caixinhas e cadastros. A barra de baixo tem cinco abas com nome visível.

## 4. Assistente (Fase 4)

- `POST /api/agent/command` lê a frase por **regras** (`core/agent/interpreter.ts`), sem IA na nuvem (ADR 0007). Leitura responde na hora; escrita vira `PendingAction`, que expira em 2 minutos e só grava depois de `/pending/:id/confirm`. Também existem `/actions` e `/pending/:id/cancel`.
- Registry em `core/agent/registry.ts`: o agente não importa módulo nenhum. As ferramentas de finanças ficam em `modules/finance/tools/`: `create_card_expense`, `get_invoice_summary`, `list_expenses`, `settle_share` e `undo_last`.
- Na dúvida (qual cartão, qual pessoa), pergunta com botões. Quando não entende um gasto, a web abre o formulário com o que foi reconhecido.
- **Medição:** `pnpm --filter @fluxo/api run eval` com `apps/api/evals/comandos.json`. Em 15/12/2026: **32 de 33 (97%)**, nenhuma escrita indevida. A frase que falha é "pizza 54 reais no nubank, quem paga é o Bruno". As regras foram ajustadas olhando essas frases, então o número ainda não mede frases novas.
- Ainda não existem `create_income` por frase, as ferramentas de tarefas nem o `jarvis-claps`.

## 5. Testes, CI e deploy

- **Testes:** em 15/12/2026, **662 na API** (53 arquivos, com Postgres local) e **238 na web** (22 arquivos), todos passando (`pnpm --filter @fluxo/api run test` e `pnpm --filter @fluxo/web run test`).
- **CI (`.github/workflows/ci.yml`):** install, lint, typecheck, test e build com Postgres como service. Quando a `main` passa, dispara o deploy da API no Render e da web na Vercel (`apps/web/vercel.json`).

## 6. Falta

1. **Fechar a Fase 3:** conferir a regra de fechamento com mais duas faturas reais.
2. **Vitrine v1:** vídeo ou GIF no README, fixar o repositório e atualizar currículo, LinkedIn e Gupy (3.5 e 3.6).
3. **Fechar a Fase 4:** medir as regras com frases novas e anotar a tabela; rodar a frase de referência no celular, com o app publicado.
4. **Fase 5:** LLM na nuvem com tool use, só com dados fictícios (1.1 e 1.2).
5. **Fase 6:** token com escopos (R4), `POST /agent/actions` com escopo (R5) e adaptador no `jarvis-claps` (R6).
6. **Depois:** AWS e OWASP, tarefas e projetos, recorrência de tarefas, importação do Notion e app nativo, se a web não bastar.

## 7. Riscos em aberto

- A regra de fechamento de fatura foi conferida com uma fatura real só.
- A medição do interpretador foi feita com as mesmas frases usadas para ajustar as regras.
- O plano gratuito do Render "dorme" e atrasa o primeiro pedido.
- Repositório público: cada commit precisa ser revisado para não vazar segredo nem dado pessoal.
