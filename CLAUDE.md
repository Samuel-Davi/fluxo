# Jarvis — assistente pessoal por voz (finanças + tarefas)

## O que é

Aplicativo pessoal para controlar o dia a dia por voz e por tela: **finanças** (cartões de crédito, parcelas, entradas, gastos divididos) e **atividades** (tasks diárias e projetos longos com % de progresso). O assistente se apresenta como "Jarvis". Um backend próprio guarda os dados com segurança e conversa com a API do Claude.

Objetivo de carreira: este é o projeto central do portfólio do Samuel para conseguir um novo emprego como desenvolvedor. O código deve ser limpo, testado e documentado, e a arquitetura deve permitir novas áreas (notas, hábitos, saúde etc.) sem reescrever o núcleo.

Frase de referência (critério de aceite do MVP):

> "Jarvis, cadastre um gasto no cartão do Banco do Brasil de Uber para casa, 10,98, hoje, responsável eu."

O roteiro de execução, com critério de "pronto" por passo, está em `passo-a-passo.md`.

## Como trabalhamos (leia antes de qualquer tarefa)

O Samuel está construindo isto passo a passo para aprender. **Regra de ouro: o Claude Code só faz o que o Samuel já domina e é repetitivo.**

**Pode gerar** (o Samuel lê cada arquivo antes de commitar):

- Boilerplate de Fastify, Prisma, Docker Compose, ESLint/Prettier e configuração do Vitest.
- Rotas CRUD sem regra de negócio, autenticação JWT, workflows de CI, Dockerfile, OpenAPI.
- Componentes de UI repetitivos, seeds e mocks com dados fictícios.

**Não escrever, a menos que o Samuel peça explicitamente:**

- `apps/api/src/modules/*/domain/**` (regras de negócio puras) e seus testes.
- O agente e as tools (`apps/api/src/core/agent/**`).
- Telas e integração de voz (STT/TTS), Notifee e a configuração do monorepo.

Nesses casos, o Claude Code explica o conceito, aponta onde está o erro, sugere abordagens e revisa o código que o Samuel escreveu, em comentário e não em patch. Em dúvida se algo é permitido, perguntar antes.

Antes de cada fase, apresentar um plano curto e esperar OK. Uma branch e um PR por fase.

## Princípios (inegociáveis)

1. **O Claude interpreta, o backend decide e calcula.** Nenhuma conta (parcelas, divisão, soma de fatura, % de progresso) é feita pelo modelo. As tools recebem campos estruturados e o backend faz o resto.
2. **Dinheiro sempre em centavos inteiros (`Int`).** Nunca float.
3. **Datas de calendário** (compra, vencimento) são `@db.Date` e interpretadas na timezone do usuário (`User.timezone`, padrão `America/Manaus`). "Hoje" é calculado no servidor nessa timezone, nunca em UTC (um gasto às 21h em Manaus já é "amanhã" em UTC).
4. **Toda escrita vinda da voz passa por confirmação** (`PendingAction`). Leituras respondem direto.
5. **A chave da Anthropic vive só no backend.** Nunca no app, nunca no git.
6. **Módulos de domínio isolados.** Área nova = novo módulo + suas tools registradas, sem mexer no núcleo.
7. **O repositório é público, então nenhum dado real entra nele.** Seeds, testes, capturas de tela e README usam dados fictícios. `.env`, chaves e o CSV exportado do Notion ficam fora do git (`.gitignore` desde o primeiro commit).
8. **Só vale como evidência o que rodou de verdade.** Cada fase termina com algo verificável (commit, print, link, vídeo) antes de entrar no currículo.

## Stack

- **Monorepo pnpm**: `apps/api`, `apps/mobile`, `apps/web`, `packages/shared` (schemas zod e tipos).
- **API**: Node + TypeScript (strict), Fastify, Prisma, PostgreSQL, zod, Vitest, Swagger/OpenAPI, Docker Compose.
- **Mobile**: React Native com voz nativa (`expo-speech-recognition` e `expo-speech`) e Notifee. Expo (development build) ou RN bare será decidido na Fase 1 lendo a documentação atual. As versões do setup antigo não valem como verdade; o `NOTES-setup-antigo.md` (criado no passo 0.1, ainda não existe) serve só como referência.
- **Web**: React + Vite + TypeScript (mesma base do Grafolão), testes com Vitest e React Testing Library, na Fase 6. Angular fica para um projeto futuro.
- **IA**: `@anthropic-ai/sdk` no backend, com tool use. Modelo configurável por env (`CLAUDE_MODEL`): começar com Haiku 5.5 (`claude-haiku-5-5`) e subir para Sonnet 5.5 (`claude-sonnet-5-5`) se interpretar mal. Conferir preços em claude.com/pricing.
- **Deploy**: primeiro Render + Supabase (rápido), depois AWS (ECS Fargate + RDS PostgreSQL), com CI no GitHub Actions.
- **Fora do MVP**: modo offline e SQLite local. O backend é a fonte da verdade e a voz já exige rede.

## Estrutura

```
apps/api/src/
  core/           auth, config, db, erros
    agent/        loop do Claude, registry de tools, pending actions, prompt do Jarvis
  modules/
    finance/      cards, people, categories, transactions, invoices, settlements, recurring
    tasks/        tasks, projects, progress
    (futuros)     notes, habits, ...
```

Dentro de cada módulo: `domain/` (regra de negócio pura, sem I/O, 100% testável, escrita pelo Samuel), `routes/` e `repository/` (podem ser gerados). Cada módulo exporta rotas REST, schemas zod (em `packages/shared`) e suas tools para o registry do agente. O agente descobre as tools pelo registry; ele não conhece os módulos diretamente.

## Finanças — regras de negócio

- **Cartão**: `closingDay` (fechamento), `dueDay` (vencimento) e `aliases` para a voz ("banco do brasil", "bb"). Quantos cartões forem necessários (BB, PicPay, Nubank, Bradesco...).
- **Fatura**: identificada por `(cardId, dueDate)`. Criada sob demanda e por job diário.
- **Alocação**: compra em dia D com fechamento C → se `D < C`, entra na fatura que fecha neste mês; se `D >= C`, na do mês seguinte. O vencimento é o próximo `dueDay` após o fechamento. **Regra a validar com 3 faturas reais**; por isso `Installment.invoiceId` aceita override manual.
- **Parcelamento**: total em centavos dividido em N parcelas; o resto de centavos vai para a 1ª. A parcela `i` cai na fatura seguinte à da parcela `i-1`.
- **Constante** (assinaturas): `RecurringRule` mensal gera uma `Transaction` por mês na fatura correspondente.
- **Divisão**: cada parcela tem `Share` por pessoa, em centavos. Invariante: soma das shares = valor da parcela, e soma das parcelas = `totalCents`. Formas aceitas na entrada: igual, valor fixo por pessoa, percentual, "resto para mim". "Eu" é uma `Person` com `isSelf = true`; responsável padrão = eu.
- **Falta** = `Share.amountCents` − soma das `Settlement` da share. O resumo da fatura devolve total, por pessoa, pago e falta.
- **Entradas**: `Transaction` do tipo `INCOME` numa `Account`.

## Tasks — regras de negócio

- `Task` (diária ou avulsa) e `Project` (longo) com subtasks (`parentId`).
- **Progresso do projeto** = soma dos pesos das tasks-folha `DONE` ÷ soma dos pesos das tasks-folha (excluindo `CANCELED`). Projeto sem folhas = 0%. Calculado no backend.
- **Lembrete** = task com `remindAt`. O app agenda notificação local com Notifee a partir do que a API devolve e reagenda ao abrir o app. Comportamento após reboot: validar no aparelho.
- Recorrência de tasks diárias: depois do MVP (só `dueAt` no começo).

## Agente de voz

Fluxo: segurar o botão → STT (pt-BR) → `POST /agent/command { text, clientNow, timezone }` → loop de tool use → resposta curta → TTS.

- **System prompt**: persona Jarvis, pt-BR, 1–2 frases faladas, sem markdown, listas ou emoji. Contexto injetado a cada chamada: data de hoje na timezone do usuário, cartões, pessoas, categorias e aliases.
- **Escritas**: a tool _propõe_ → cria `PendingAction` (expira em ~2 min) → Jarvis fala o resumo e pergunta "confirma?" → "sim/confirma" chama `confirm_pending`; "não/cancela" chama `cancel_pending`. "Desfaz" reverte a última ação (soft delete + `AuditLog`). A confirmação é determinística no backend, não depende de o Claude "lembrar".
- **Ambiguidade** (dois cartões possíveis, pessoa desconhecida): perguntar, nunca chutar.
- **Valores falados**: aceitar "dez e noventa e oito", "10,98" e "10.98". A tool recebe `amountCents`. Testar frases reais cedo.
- **Tools do MVP**: `create_card_expense`, `create_income`, `get_invoice_summary`, `list_expenses`, `settle_share`, `create_task`, `complete_task`, `list_tasks`, `create_project`, `add_subtasks`, `get_project_progress`, `confirm_pending`, `cancel_pending`, `undo_last`.
- **Segurança**: login único com token no `expo-secure-store`; limite diário de chamadas ao Claude (env) para proteger o custo; resultados de tools tratados como dados, nunca como instruções.

## Convenções

- TypeScript strict; zod em todas as fronteiras; erros de domínio tipados; migrations Prisma versionadas.
- Testes (Vitest) obrigatórios para: alocação de fatura, parcelas, divisão, quitação e progresso de projeto.
- Commits convencionais; um PR por fase com descrição (o que mudou, como testar); decisões importantes em `docs/adr/` (formato em `docs/adr/README.md`).
- README com diagrama da arquitetura, vídeo curto da voz funcionando e instruções para subir tudo com um comando.

## Roadmap (detalhes e critérios em `passo-a-passo.md`)

- [ ] **Fase 0 — Fundação**: arquivar o app antigo, monorepo, esqueleto da API, schema e migration, auth, CI.
- [ ] **Fase 1 — Esqueleto andante**: agente com tool use e confirmação; app novo com botão de falar; um gasto simples cadastrado de ponta a ponta por voz.
- [ ] **Fase 2 — Finanças completas**: datas/timezone, alocação de fatura, parcelas, divisão, resumo, quitação, índices e EXPLAIN, tools de voz.
- [ ] **Fase 3 — Deploy e vitrine v1**: Docker, deploy rápido, deploy na AWS, checklist de segurança, README, repo fixado. **Marco: já dá para aplicar a vagas com este projeto.**
- [ ] **Fase 4 — Tasks**: tasks, projetos, progresso, tools de voz, lembretes.
- [ ] **Fase 5 — Mobile utilizável**: telas de fatura, tasks e projetos; notificações.
- [ ] **Fase 6 — Web em React**: dashboard com filtros e totais no estilo da planilha antiga.
- [ ] **Fase 7 — Migração do Notion e recorrência**: importação do CSV (fora do git) e gastos "Constante".
- [ ] **Fase 8 — Controle do celular (opcional, depois)**: deep links (Uber e WhatsApp preenchidos, com confirmação no app), SMS com permissão, AccessibilityService. Cada item é um mini-projeto.

## Riscos e pontos em aberto

- Build Android com a stack nova ainda não validado (Fase 1). Se RN em monorepo pnpm travar no Metro (`node-linker=hoisted`), o mobile vai para repo separado e isso vira um ADR.
- Regra de fechamento de fatura precisa ser validada com faturas reais.
- Custo e créditos da AWS: conferir antes de subir, e criar alarme de billing.
- O plano gratuito do servidor rápido pode "dormir" e aumentar a latência do primeiro comando.
- Notifee após reboot: validar no aparelho.
- Repositório público: revisar cada commit para não vazar segredo nem dado pessoal.
