# Fluxo — passo a passo

## Como usar

- Uma branch e um PR por fase. O PR tem descrição decente (o que mudou e como testar): isso treina o item "Git além do commit" da Trilha de Portfólio.
- **VOCÊ** escreve sozinho; traga dúvidas e o código para revisão no chat. **CC** é algo que o Claude Code pode gerar, e você lê cada arquivo antes de commitar.
- Marque `[x]` só no que rodou de verdade e anote a evidência (commit, print, link). Entrevista pergunta.
- A fase só fecha quando o "Pronto" do passo final for verdade.

---

## Fase 0 — Decisões e base

Antes (até 01/12/2026): fases da IA paga dentro da API. A ordem mudou com os ADRs 0007 e 0008; o plano está em `docs/superpowers/specs/2026-12-01-integracao-jarvis-claps-design.md`.

- [x] **0.1 VOCÊ — Arquivar o app antigo.** Renomeie a pasta (ou crie a branch/tag `archive/rn-setup-v1`) e guarde um `NOTES-setup-antigo.md` com as versões fixadas e o bloco `<queries>` do manifest. _Pronto:_ nada do app antigo no repositório novo.
- [x] **0.2 VOCÊ — Criar o repo `jarvis` (hoje `fluxo`, ADR 0010).** `git init`, `.gitignore` (`.env`, `*.db`, `node_modules`, builds, CSVs), README mínimo. Público serve ao portfólio, mas nunca com segredo nem dado real. _Evidência:_ commits `4cad73a` (README) e `742bc1d` (`.gitignore`).
- [x] **0.3 VOCÊ — Monorepo pnpm.** `pnpm-workspace.yaml`, `apps/api`, `packages/shared`, `tsconfig.base.json`, scripts na raiz. _Estudar:_ workspaces e o protocolo `workspace:*`. _Pronto:_ `apps/api` importa algo de `packages/shared`. _Evidência:_ `apps/api/src/app.ts` importa `AppName` de `@fluxo/shared`; commit `742bc1d`.
- [x] **0.4 CC — Boilerplate da API.** Fastify + TS strict, validação de env com zod, Prisma, docker-compose com Postgres, Swagger, Vitest, ESLint/Prettier. _Pronto:_ `pnpm dev` sobe e `/health` responde. _Evidência:_ em 26/10/2026, `pnpm dev` subiu e `GET /health` devolveu `{"status":"ok"}`; `pnpm test` verde (3 testes); commit `742bc1d`.
- [ ] **0.5 VOCÊ — Schema e migration.** Leia o `schema.prisma` inteiro e anote dúvidas; rode `prisma migrate dev`; abra no Prisma Studio; faça seed com dados FICTÍCIOS. _Pronto:_ você explica de cabeça a diferença entre Transaction, Installment e Share.

## Fase 1 — Login, cartões e pessoas

- [x] **0.6 CC + VOCÊ — Login e segurança básica.** CC: login por e-mail e senha com JWT e sessão deslizante (ADRs 0004 e 0006), hook de autenticação, refresh token em cookie `httpOnly`, `Secure` e `SameSite=Strict`, proteção contra CSRF nas rotas que leem o cookie (`SameSite` e conferência de `Origin`), CORS com credenciais e lista explícita de origens só para origens diferentes da web (no esqueleto, mesma origem por proxy), rate limit, helmet. VOCÊ: escreve o teste "rota protegida devolve 401 sem token". _Pronto:_ teste verde. _Evidência:_ commits `9f2edd1` e `0f6be8d`; teste de 401 em `apps/api/src/core/auth/auth.routes.test.ts`; PR #2.
- [x] **0.7 CC + VOCÊ — CI e CD.** CC: workflow do GitHub Actions com install, lint, typecheck, test e build, usando Postgres como service, e deploy automático da API e da web quando a `main` passa (ADR 0005). Validar o repasse do `Set-Cookie` pelo rewrite com a API publicada, antes do fluxo de login (ADR 0006). VOCÊ: quebra um teste de propósito e confirma que o pipeline fica vermelho e não publica. _Pronto:_ badge no README e deploy disparado por merge. _Evidência:_ commits `52da5f2` e `04f0446`; badge no README; deploy da API e da web a cada merge na `main`.
- [x] **1.5 CC — Cartões e pessoas.** CRUD de Card e Person + seed fictício (BB, Nubank; "Eu", "Ana"). _Evidência:_ commit `ddf6cda`; telas na web no PR #10.
- [x] **3.2 CC ou VOCÊ — Deploy rápido** em Render + Neon (ADR 0009): da API. _Pronto:_ login pela URL pública da API. O repasse `/api/*` pela web (ADR 0006) é validado na Fase 2. _Evidência:_ commits `3733b2f` e `77af23d`; PRs #3 e #4.

## Fase 2 — Web instalável

- [x] **6.1 CC + VOCÊ — App React** em `apps/web`. CC gera o scaffold (Vite, TypeScript, roteador); VOCÊ escreve o login, a rota protegida e o cliente HTTP com o token JWT. _Estudar:_ onde guardar o token no navegador (localStorage ou cookie httpOnly) e os riscos de cada opção. _Decidido pelo ADR 0006:_ refresh token em cookie httpOnly e access token em memória.
- [x] **6.5 VOCÊ — Gasto pela web.** Formulário responsivo (mobile-first) de gasto à vista e lista dos gastos, instalável como PWA. _Pronto:_ um gasto registrado pelo navegador do celular aparece na lista.
- [x] **6.4 VOCÊ — Testes de componente** (Vitest + React Testing Library) **e deploy.** _Pronto:_ dashboard publicado, com login funcionando.

## Fase 3 — Finanças completas (o coração; você escreve)

Em 14/12/2026, o código da fase está na `main` (PR #6, depois os PRs #11 a #17). Falta o "Pronto" do story map: conferir a regra de fechamento com três faturas reais (até agora, uma).

- [x] **2.1 VOCÊ — Datas e timezone.** Funções para "hoje" e para converter instante em data de calendário na timezone do usuário. _Pronto:_ teste cobrindo 21h em Manaus (já é o dia seguinte em UTC). _Evidência:_ `apps/api/src/modules/finance/domain/calendar.test.ts`; commit `37757f0`.
- [x] **2.2 VOCÊ — Alocação de fatura.** Função pura `allocateInvoice(purchaseDate, closingDay, dueDay)`. _Pronto:_ testes tabelados com virada de mês, fevereiro, dia 31 e `dueDay <= closingDay`. _Evidência:_ `allocation.test.ts`; commit `37757f0`. Datas reais por fatura no ADR 0014 (PR #13).
- [x] **2.3 VOCÊ — Parcelamento.** Divide em N, resto de centavos na 1ª parcela, cada parcela na fatura seguinte. _Pronto:_ a soma das parcelas é sempre igual ao total, em vários casos. _Evidência:_ `installments.test.ts`; commit `37757f0`.
- [x] **2.4 VOCÊ — Divisão.** Igual, valor fixo, percentual e "resto para mim". _Pronto:_ a soma das shares é sempre igual à parcela; entrada inválida é rejeitada. _Evidência:_ `split.test.ts`; commit `37757f0`.
- [x] **2.5 VOCÊ — `createCardExpense`.** Orquestra 2.2 a 2.4 dentro de `prisma.$transaction`, criando a fatura sob demanda (upsert por cartão + vencimento). _Pronto:_ um gasto em 10x com divisão cria 10 parcelas, as shares e as faturas certas. _Evidência:_ `installments.routes.test.ts`; commit `5542117`.
- [x] **2.5b VOCÊ — Gastos da Fase 2.** A tela da Fase 2 grava só a `Transaction`, sem parcela nem share (`invoiceId` nulo). Gere a parcela e a share "eu" para os gastos já gravados, com um script único ou migration de dados. _Pronto:_ todo gasto antigo tem 1 parcela e 1 share somando o total, e entra na fatura certa. _Evidência:_ `apps/api/scripts/backfill.ts` e `backfill.test.ts`; commit `5542117`.
- [x] **2.6 VOCÊ — Resumo da fatura.** Total, por pessoa, pago e falta. _Pronto:_ teste com um exemplo fictício conferido na mão. _Evidência:_ `summary.test.ts`; commit `37757f0`.
- [x] **2.7 VOCÊ — Índices e EXPLAIN.** Script de seed com 10 mil+ transações fictícias; meça o resumo com `EXPLAIN ANALYZE` antes e depois de um índice e registre num ADR. _Pronto:_ números antes/depois documentados. _Evidência:_ `apps/api/scripts/seed-volume.ts` e `explain-invoice.ts`; ADR 0013; commit `0dd5d7f`.
- [x] **2.8 VOCÊ — Quitação e desfazer.** `settle_share` e `undo_last` com `AuditLog`. _Pronto:_ desfazer devolve o estado anterior em teste. _Evidência:_ `undo.routes.test.ts`; commit `5542117`. Remover quitação no PR #15.
- [x] **2.9 CC — Entradas e leituras.** `create_income` e rotas REST de listagem com filtros. _Evidência:_ `incomes.routes.test.ts` e `expenses.routes.test.ts`; commit `5542117`.
- [x] **R1 VOCÊ — Alterar e remover gastos e entradas.** Soft delete com `AuditLog`; alterar valor ou remover gasto com quitação fica bloqueado até desfazer as quitações. _Pronto:_ testes cobrem o bloqueio e o desfazer. _Evidência:_ `expenses.routes.test.ts` e `undo.routes.test.ts`; commit `5542117`.
- [x] **6.2 VOCÊ — Faturas com filtros** (cartão, fatura, responsável) e totais, como a planilha do Notion fazia. Cuide do estado vindo do servidor (cache, loading, erro) e do carregamento sob demanda das rotas. _Evidência:_ `apps/web/src/invoices/InvoicesPage.test.tsx`; commit `b96e4e3`; PR #6.

### Vitrine v1

- [ ] **3.5 VOCÊ — Vitrine.** README com diagrama de arquitetura, vídeo ou GIF, como rodar com um comando, decisões e limitações; capturas com dados fictícios; repositório fixado no GitHub. _Feito no PR #9:_ README com diagrama, capturas fictícias e subida com `node scripts/subir.js`. _Falta:_ o vídeo ou GIF e fixar o repositório.
- [ ] **3.6 VOCÊ — Currículo, LinkedIn e Gupy.** Atualize só com o que existe e rodou. **Marco: já dá para aplicar a vagas com este projeto.**

## Fase 4 — Comandos por regras (sem IA na nuvem, ADR 0007)

Em 15/12/2026, o código da fase está na `main` (PR #19, commit `7802b89`). Falta o "Pronto" do story map: a frase de referência gravando o gasto pelo celular, com o app publicado, e a medição com frases novas (ver R2).

- [x] **R2 VOCÊ — Interpretador por regras.** Frases comuns viram `{ tool, args }`; valores falados ("dez e noventa e oito", "10,98", "10.98"); apelidos de cartões e pessoas. _Pronto:_ 20 frases fictícias medidas, com o acerto anotado. _Evidência:_ `apps/api/src/core/agent/interpreter.ts`; medição em `apps/api/evals/comandos.json` (`pnpm --filter @fluxo/api run eval`): 32 de 33 em 15/12/2026, nenhuma escrita indevida; commits `ae98354` e `fa54957`. _Falta:_ as regras foram ajustadas olhando essas frases; medir com frases novas e anotar a tabela.
- [x] **1.3 VOCÊ — Registry de tools.** Interface `Tool { name, description, schema, handler }`; o agente só conhece o registry. _Pronto:_ adicionar uma tool nova não mexe no loop. _Evidência:_ `apps/api/src/core/agent/registry.ts` (ferramentas de leitura e de escrita; o agente não importa módulo nenhum) e `apps/api/src/modules/finance/tools/`; commit `ede87ef`.
- [x] **1.4 VOCÊ — Confirmação.** A tool de escrita _propõe_ e grava a `PendingAction`; `confirm_pending` e `cancel_pending` executam ou descartam; a pendência expira. _Pronto:_ testes cobrem confirmar, cancelar e expirar. _Evidência:_ `apps/api/src/core/agent/pending.ts` (expira em 2 minutos) e `pending.test.ts`; commits `ede87ef` e `1aaaa5d`.
- [x] **1.6 VOCÊ — Gasto simples de verdade.** Resolver "banco do brasil" para o cartão (aliases) e a pessoa; ambíguo → perguntar. Gravar 1 parcela com responsável "eu" e `invoiceId` nulo (a Fase 2 preenche). _Pronto:_ o gasto aparece no banco após "confirma". _Evidência:_ `create-card-expense.ts` e `find-card.ts` em `apps/api/src/modules/finance/tools/`; como a Fase 3 já existia, o gasto entra com parcelas, responsável e fatura certa, e não com `invoiceId` nulo; commits `30dac1e` e `406250a`.
- [x] **2.10 VOCÊ — Tools de voz restantes.** `get_invoice_summary`, `list_expenses`, `settle_share`, `undo_last`. Teste números falados ("dez e noventa e oito"). _Pronto:_ "quanto falta na fatura de novembro do BB?" responde certo com o seed. _Evidência:_ `invoice-summary.ts`, `list-expenses.ts`, `settle-share.ts` e `undo-last.ts`, cada um com teste; commits `7b98ded`, `39a3d4d`, `dbfd9ac` e `a6ab8ec`.
- [ ] **R3 VOCÊ — Comando na web.** Campo de comando, cartão Confirmar/Cancelar e formulário preenchido quando a regra não entende. _Pronto:_ a frase de referência grava o gasto pelo celular após confirmar. _Feito no PR #19:_ `apps/web/src/command/CommandBox.tsx` na tela inicial, com Confirmar/Cancelar, pergunta com botões e formulário preenchido; conferido no app local com dados fictícios; commit `2f2dc79`. _Falta:_ rodar a frase de referência no celular, com o app publicado.

## Fase 5 — Demonstração com LLM (dados fictícios)

- [ ] **1.1 VOCÊ — Chamar o LLM (só demonstração, dados fictícios).** `POST /agent/command` usando `@anthropic-ai/sdk`, sem tools; system prompt do Jarvis; chave em env. _Estudar:_ Messages API, system prompt, `max_tokens`, erros e timeout. _Pronto:_ um curl com "oi" devolve resposta do Jarvis em 1–2 frases.
- [ ] **1.2 VOCÊ — Tool use com uma tool.** `create_card_expense`, por enquanto só devolvendo os argumentos. Converta o schema zod em JSON Schema e escreva o loop: resposta com `stop_reason: "tool_use"` → executar → devolver `tool_result` → resposta final, com limite de iterações. _Pronto:_ "gasto de 10,98 no BB" devolve os campos extraídos.

## Fase 6 — Integração com o `jarvis-claps`

- [ ] **R4 CC — Token do Jarvis.** Criar e revogar `ApiToken` com os escopos do ADR 0008 (migration do enum) e `GET /assistant/tools`.
- [ ] **R5 VOCÊ — `POST /agent/actions`** com autorização por escopo e os mesmos estados do `/agent/command`. _Pronto:_ testes de escopo em cada ferramenta.
- [ ] **R6 VOCÊ — Adaptador no `jarvis-claps`.** Skill de finanças, modelo local quando a regra não entende, turno financeiro sem Gemini, fora do histórico e do log; Fish Audio com reserva no Piper. _Pronto:_ consultar, adicionar, alterar e remover por voz; vídeo de 30 segundos.

## Depois

### AWS e segurança

- [ ] **3.1 CC — Docker.** Dockerfile multi-stage da API e compose que sobe tudo com um comando. _Pronto:_ `docker compose up` em máquina limpa funciona.
- [ ] **3.3 VOCÊ — Deploy na AWS.** ECS Fargate + RDS PostgreSQL. Antes, confira custo e créditos e crie um alarme de billing. _Estudar:_ VPC básica, security groups, IAM role da task, Secrets Manager, load balancer. Desenhe a arquitetura e anote o custo mensal no README. _Pronto:_ a API pública na AWS responde `/health` e o app usa essa URL.
- [ ] **3.4 VOCÊ — Segurança.** Passe o OWASP Top 10 pela API: o que já está coberto e o que falta, num ADR. _Pronto:_ checklist escrito e lacunas corrigidas ou registradas.

### Tasks

- [ ] **4.1 CC — CRUD** de Task, Project e subtasks.
- [ ] **4.2 VOCÊ — Progresso do projeto.** Pesos, folhas, `CANCELED` fora da conta, projeto sem folhas = 0%. _Pronto:_ testes cobrindo cada caso.
- [ ] **4.3 VOCÊ — Tools de voz.** `create_task`, `complete_task`, `list_tasks`, `create_project`, `add_subtasks`, `get_project_progress`.
- [ ] **6.3 VOCÊ — Projetos com barra de progresso** e CRUD de cartões e pessoas.
- [ ] **4.4 VOCÊ — Lembretes.** `remindAt` e `GET /reminders/upcoming`.

### App nativo ou Capacitor (só se a web não bastar)

- [ ] **1.7 VOCÊ — App mobile do zero** _Adiado (ADR 0005)._ em `apps/mobile`. Decida Expo (development build) ou RN bare lendo a documentação atual e valide o build no Moto G54 com uma tela "olá". Se pnpm + Metro travar, o mobile vai para repo separado (registre num ADR). _Pronto:_ o app abre no aparelho.
- [ ] **1.8 VOCÊ — Segurar para falar.** _Adiado (ADR 0005)._ Botão + STT pt-BR (`expo-speech-recognition`) mostrando o texto na tela. Atenção às permissões de microfone e ao bloco `<queries>`. _Pronto:_ o que você fala aparece escrito.
- [ ] **1.9 VOCÊ — Ligar tudo.** _Adiado (ADR 0005)._ App → API → resposta falada com `expo-speech`; token no `expo-secure-store`. Para o celular alcançar a API local via USB, use `adb reverse tcp:3333 tcp:3333` (porta padrão da API; ajuste se mudar `PORT` no `.env`). _Pronto:_ a frase de referência grava o gasto após "confirma". Grave um vídeo de 30 segundos.
- [ ] **5.1 VOCÊ — Estrutura do app** _Adiado (ADR 0005)._ e cliente da API tipado com `packages/shared`.
- [ ] **5.2 CC — Componentes de UI repetitivos** _Adiado (ADR 0005)._ (cards, listas, barra de progresso, estados de loading e erro).
- [ ] **5.3 VOCÊ — Telas:** _Adiado (ADR 0005)._ fatura (resumo + lista), tasks de hoje, projetos com %.
- [ ] **5.4 VOCÊ — Notifee.** _Adiado (ADR 0005)._ Agendar a partir de `/reminders/upcoming`, reagendar ao abrir o app, testar reboot no aparelho.
- [ ] **5.5 VOCÊ — Erros de voz:** _Adiado (ADR 0005)._ sem rede, transcrição vazia, comando ambíguo.

### Migração do Notion e recorrência

- [ ] **7.1 VOCÊ — Importador do CSV do Notion** (script fora do git; o CSV nunca é commitado). Cada linha antiga é uma parcela: importe como "parcela X de N" e gere as restantes.
- [x] **7.2 VOCÊ — Gastos "Constante".** `RecurringRule` com geração mensal. _Pronto:_ testes cobrindo virada de mês e regra encerrada. _Evidência:_ `recurrence.test.ts` e `recurring.routes.test.ts`; PRs #11 e #14. Adiantado para antes da Fase 4.
- [ ] **7.3 CC — Relatórios e exportações simples.**

### Controle do celular (opcional, depois da busca por vaga)

Cada item é um mini-projeto: deep links do Uber e do WhatsApp já preenchidos (você confirma no app), SMS com permissão e AccessibilityService para operar outros apps.

---

## O que o Fluxo adiciona à sua Trilha de Portfólio

A trilha avisa para marcar só o que rodou de verdade; esta tabela segue a mesma regra.

| Item da trilha                | O Fluxo fecha?                    | Como, e o que mostrar                                                                                                |
| ----------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Um projeto com LLM            | **Sim, por inteiro**              | Fases 1 e 2: loop de tool use, confirmação determinística, vídeo do comando de texto funcionando.                    |
| Pipeline no GitHub Actions    | **Sim**                           | Passo 0.7 (lint, typecheck, teste, build) + 3.1 (imagem Docker e `docker compose up`).                               |
| Segurança básica de aplicação | **Sim**                           | Passos 0.6 e 3.4: JWT, CORS, rate limit, validação com zod, segredos, checklist OWASP em ADR.                        |
| Git além do commit            | **Sim, se praticar**              | Um PR por fase; marque só depois de fazer um rebase e resolver um conflito de verdade.                               |
| SQL com índices e EXPLAIN     | **Parcial**                       | Passo 2.7 gera a evidência, mas o item pede o Grafolão. Marque só se aceitar trocar o projeto do exemplo.            |
| Deploy real na AWS            | **Parcial**                       | Passo 3.3 prova a mesma habilidade; o item cita Grafolão ou Roxyall. Sem S3 por obrigação: só se houver motivo real. |
| Angular mais a fundo          | Não (fica para um projeto futuro) | O dashboard do Fluxo é em React.                                                                                     |
| Quatro repositórios fixados   | **Parcial**                       | O Fluxo vira um dos quatro, com README e capturas de dados fictícios.                                                |
| Perfil da Gupy completo       | **Parcial, depois**               | Depois que existir: tool use com a API do Claude, Fastify, Prisma, Docker, CI/CD, Vitest.                            |
| Testes no Grafolão            | **Não como escrito**              | Prova Vitest, mas o item é do Grafolão (com Playwright). Marque só quando fizer lá.                                  |
| API em Java com Spring Boot   | Não                               | Fora do escopo do Fluxo.                                                                                             |
| Lógica toda semana            | Não                               | Hábito separado.                                                                                                     |
| Inglês sobre o Grafolão       | Não                               | O item é o pitch falado do Grafolão.                                                                                 |
| AWS Cloud Practitioner        | Não                               | Só depois do deploy estar no ar.                                                                                     |

**Resumo honesto:** o Fluxo fecha 4 itens por inteiro e ajuda em 4. Angular, Spring Boot, lógica, inglês e os testes do Grafolão continuam pedindo trabalho à parte.
