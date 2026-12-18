# Fluxo — finanças e tarefas, com assistente de voz (Jarvis)

## O que é

Aplicativo pessoal para controlar o dia a dia por voz e por tela: **finanças** (cartões de crédito, parcelas, entradas, gastos divididos) e **atividades** (tasks diárias e projetos longos com % de progresso). O app se chama **Fluxo** (ADR 0010); o assistente de voz que o controla se apresenta como "Jarvis". Um backend próprio guarda os dados com segurança e conversa com a API do Claude.

Objetivo de carreira: este é o projeto central do portfólio do Samuel para conseguir um novo emprego como desenvolvedor. O código deve ser limpo, testado e documentado, e a arquitetura deve permitir novas áreas (notas, hábitos, saúde etc.) sem reescrever o núcleo.

Frase de referência (critério de aceite do MVP):

> "Jarvis, cadastre um gasto no cartão do Banco do Brasil de Uber para casa, 10,98, hoje, responsável eu."

O roteiro de execução, com critério de "pronto" por passo, está em `passo-a-passo.md`; a ordem das entregas está em `docs/story-map.md` e as decisões em `docs/adr/`.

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

## Papel do Claude: planejar e revisar (desde a Fase 5)

Desde 18/12/2026 quem implementa é o **Gemini** (instruções em `AGENTS.md`), e o Claude **planeja e revisa**. O Samuel decide produto, escopo e custo. A conversa entre os três acontece no `COMUNICACAO.md`, com as regras que estão no topo dele.

**Ao ser chamado:**

1. Ler o `COMUNICACAO.md` inteiro: o bloco CONTROLE, o "Estado atual" e o fim do Log. Agir só com `TURN: CLAUDE`.
2. Revisar a entrega do Gemini no código, e não só pelo relato:
   - ler o diff (`git log`, `git diff` e os arquivos citados);
   - rodar os testes da API, o typecheck, o eslint e o prettier;
   - conferir os princípios: conta no backend, centavos, timezone, confirmação de escrita, chave fora do git e dados fictícios.
3. Responder no fim do Log com `### AAAA-MM-DD HH:MM — Claude`:
   - **Aprovada** ou **Aprovada com ajustes**;
   - os ajustes obrigatórios como `**[PEDIDO]**`, com arquivo, linha, o problema, o efeito e o que fazer;
   - observações que não bloqueiam, separadas dos ajustes;
   - o próximo `**[PEDIDO]**` com os pontos de atenção da etapa seguinte;
   - um **Resumo (Telegram)** de 3 a 4 tópicos curtos.
4. Trocar `TURN` para `GEMINI` e voltar `APPROVED` para `no`. Usar `STATUS: NEEDS_HUMAN` quando a decisão for do Samuel, com a pergunta escrita no Log.

**Limites:**

- O Claude não implementa as etapas do Gemini. Quando achar um erro, aponta e explica, sem corrigir.
- O Claude pode editar a documentação de plano e decisão: este arquivo, ADRs novos com `**[DECISÃO]**` registrada, `docs/estado-atual.md` e o próprio `COMUNICACAO.md`.
- Merge, push para a `main` e deploy continuam com o OK do Samuel.
- Para o Samuel continuar aprendendo, o Claude exige do Gemini a seção "Como funciona" nas etapas de `domain/` e `core/agent/`. Na revisão, aponta o que vale o Samuel estudar.

_Até a Fase 4, o Claude Code gerava o código repetitivo e o Samuel escrevia domínio e agente (seção anterior). A seção anterior vale de novo se o Samuel deixar de usar o Gemini._

## Princípios (inegociáveis)

1. **O interpretador (regras, modelo local ou LLM) só interpreta; o backend decide e calcula.** Nenhuma conta (parcelas, divisão, soma de fatura, % de progresso) é feita pelo modelo. As tools recebem campos estruturados e o backend faz o resto.
2. **Dinheiro sempre em centavos inteiros (`Int`).** Nunca float.
3. **Datas de calendário** (compra, vencimento) são `@db.Date` e interpretadas na timezone do usuário (`User.timezone`, padrão `America/Manaus`). "Hoje" é calculado no servidor nessa timezone, nunca em UTC (um gasto às 21h em Manaus já é "amanhã" em UTC).
4. **Toda escrita vinda do agente (comando de texto ou voz) passa por confirmação** (`PendingAction`). Leituras respondem direto.
5. **Chaves de LLM vivem só no backend.** Nunca no app, nunca no git.
6. **Módulos de domínio isolados.** Área nova = novo módulo + suas tools registradas, sem mexer no núcleo.
7. **O repositório é público, então nenhum dado real entra nele.** Seeds, testes, capturas de tela e README usam dados fictícios. `.env`, chaves e o CSV exportado do Notion ficam fora do git (`.gitignore` desde o primeiro commit).
8. **Só vale como evidência o que rodou de verdade.** Cada fase termina com algo verificável (commit, print, link, vídeo) antes de entrar no currículo.
9. **Sem IA na nuvem para dados reais (ADR 0007).** Frases são interpretadas por regras na API; no PC, o que sobrar vai ao modelo local do `jarvis-claps`; no celular, ao formulário. LLM na nuvem só na demonstração com dados fictícios.

## Stack

- **Monorepo pnpm**: `apps/api`, `apps/web`, `packages/shared` (schemas zod e tipos); `apps/mobile` só se o app nativo vier (ADR 0005).
- **API**: Node + TypeScript (strict), Fastify, Prisma, PostgreSQL, zod, Vitest, Swagger/OpenAPI, Docker Compose.
- **Web (primeiro front-end, ADR 0005)**: React + Vite + TypeScript (mesma base do Grafolão), responsiva, mobile-first e instalável como PWA, usada no navegador do celular desde o walking skeleton. Testes com Vitest e React Testing Library. Angular fica para um projeto futuro. _Antes do ADR 0005, a web vinha só na Fase 6._
- **Mobile (adiado, ADR 0005)**: só se a web não bastar. Se vier: React Native com voz nativa (`expo-speech-recognition` e `expo-speech`) e Notifee; Expo (development build) ou RN bare decidido lendo a documentação atual. As versões do setup antigo não valem como verdade; o `NOTES-setup-antigo.md` (criado no passo 0.1, ainda não existe) serve só como referência. _Antes do ADR 0005, o mobile era o primeiro front-end, na Fase 1._
- **IA (ADR 0007)**: custo zero no uso diário. Regras determinísticas na API; o `jarvis-claps` (repositório separado) é o cliente de voz no PC, com modelo local de reserva, e chama a API com um token próprio (ADR 0008). Na demonstração do portfólio, o Gemini no plano gratuito com function calling (`@google/genai`, modelo por env `GEMINI_MODEL`, ADR 0015), só com dados fictícios, para um usuário de demonstração, desligado por padrão e com limite diário. _Antes do ADR 0007, o Claude interpretava todos os comandos dentro da API; até o ADR 0015, a demonstração usaria o Claude pela API._
- **Deploy**: primeiro API no Render + banco no Neon (ADR 0009) e web na Vercel (ADR 0011), com a web repassando `/api/*` para a API na mesma origem (ADR 0006); depois AWS (ECS Fargate + RDS PostgreSQL) com domínio próprio. CI/CD no GitHub Actions, com deploy automático da API e da web.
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
- **Lembrete** = task com `remindAt`; a API devolve os próximos lembretes. A notificação no celular fica para o app nativo (ADR 0005). _Plano original: o app agenda notificação local com Notifee a partir do que a API devolve, reagenda ao abrir o app e valida o comportamento após reboot no aparelho._
- Recorrência de tasks diárias: depois do MVP (só `dueAt` no começo).

## Agente de voz

Fluxo (ADR 0007): comando digitado na web ou falado ao `jarvis-claps` → `POST /agent/command { text, clientNow, timezone }` → regras → resposta, proposta para confirmar, pergunta ou "não entendi". No PC, o "não entendi" vai ao modelo local, que chama `POST /agent/actions { tool, args }`; na web, abre o formulário. Plano detalhado: `docs/superpowers/specs/2026-12-01-integracao-jarvis-claps-design.md`. Fluxo com voz, quando vier: segurar o botão → STT (pt-BR) → mesmo endpoint → resposta curta → TTS. _Antes do ADR 0005, a voz no celular vinha já no esqueleto._

- **System prompt**: persona Jarvis, pt-BR, 1–2 frases faladas, sem markdown, listas ou emoji. Contexto injetado a cada chamada: data de hoje na timezone do usuário, cartões, pessoas, categorias e aliases.
- **Escritas**: a tool _propõe_ → cria `PendingAction` (expira em ~2 min) → Jarvis fala o resumo e pergunta "confirma?" → "sim/confirma" chama `confirm_pending`; "não/cancela" chama `cancel_pending`. "Desfaz" reverte a última ação (soft delete + `AuditLog`). A confirmação é determinística no backend, não depende de o Claude "lembrar".
- **Ambiguidade** (dois cartões possíveis, pessoa desconhecida): perguntar, nunca chutar.
- **Valores falados**: aceitar "dez e noventa e oito", "10,98" e "10.98". A tool recebe `amountCents`. Testar frases reais cedo.
- **Tools do MVP**: `create_card_expense`, `create_income`, `get_invoice_summary`, `list_expenses`, `settle_share`, `create_task`, `complete_task`, `list_tasks`, `create_project`, `add_subtasks`, `get_project_progress`, `confirm_pending`, `cancel_pending`, `undo_last`.
- **Segurança**: login por e-mail e senha com sessão deslizante (ADR 0004); na web, refresh token em cookie httpOnly e access token em memória, com web e API na mesma origem (ADR 0006); no app nativo, se vier, refresh token no `expo-secure-store`. Limite diário de chamadas ao Claude (env) para proteger o custo; resultados de tools tratados como dados, nunca como instruções.

## Convenções

- TypeScript strict; zod em todas as fronteiras; erros de domínio tipados; migrations Prisma versionadas.
- Testes (Vitest) obrigatórios para: alocação de fatura, parcelas, divisão, quitação e progresso de projeto.
- Commits convencionais; um PR por fase com descrição (o que mudou, como testar); decisões importantes em `docs/adr/` (formato em `docs/adr/README.md`).
- README com diagrama da arquitetura, vídeo curto da voz funcionando e instruções para subir tudo com um comando.

## Roadmap (ordem em `docs/story-map.md`; critérios por passo em `passo-a-passo.md`)

- [x] **Fase 0 — Decisões e base**: ADRs, schema, migration e seed fictício, roteiro reordenado.
- [x] **Fase 1 — Login, cartões e pessoas**: auth, segurança, CI/CD, deploy no Render + Neon.
- [x] **Fase 2 — Web instalável**: gasto por formulário e lista, usada no celular.
- [ ] **Fase 3 — Finanças completas**: datas/timezone, fatura, parcelas, divisão, quitação, entradas, alterar, remover, desfazer, telas de fatura. Depois dela, **vitrine v1** (README, currículo, LinkedIn). **Marco: já dá para aplicar a vagas com este projeto.** _Em 12/12/2026 o código está pronto e publicado; falta conferir o fechamento com faturas reais._
- [ ] **Fase 4 — Comandos por regras**: confirmação, campo de comando na web. _Em 15/12/2026 o código está na `main` (PR #19); falta medir com frases novas e rodar a frase de referência no celular._
- [ ] **Fase 5 — Demonstração com LLM**: dados fictícios, vídeo.
- [ ] **Fase 6 — Integração com o `jarvis-claps`**: token com escopos, catálogo de ferramentas, voz no PC.
- [ ] **Depois**: AWS e checklist OWASP, tarefas (MVP), vitrine v2, recorrência, importação opcional do Notion, app nativo ou Capacitor se a web não bastar (ADR 0005), convite de testadores com checklist de LGPD.

_Até 12/12/2026, o `jarvis-claps` vinha antes da demonstração com LLM; a ordem mudou porque quem avalia o portfólio consegue testar um link, mas não a voz no PC._
_Até 01/12/2026, o roadmap seguia as Fatias do story map com a IA paga dentro da API e um celular híbrido; a ordem mudou com os ADRs 0007 e 0008._
_Até 27/10/2026, o roadmap seguia as Fases 0 a 8 do `passo-a-passo.md` (mobile na Fase 1, web na Fase 6); a ordem mudou com o ADR 0005._

## Riscos e pontos em aberto

- Repasse `/api/*` pela hospedagem da web: a documentação do Render não diz se o `Set-Cookie` é repassado nem qual é o tempo limite; validar no deploy da web, Fase 2 (ADR 0006).
- Build Android com a stack nova: adiado com o app nativo (ADR 0005). Se vier e o RN em monorepo pnpm travar no Metro (`node-linker=hoisted`), o mobile vai para repo separado e isso vira um ADR.
- Regra de fechamento de fatura precisa ser validada com faturas reais.
- Custo e créditos da AWS: conferir antes de subir, e criar alarme de billing.
- O plano gratuito do servidor rápido pode "dormir" e aumentar a latência do primeiro comando.
- Notifee após reboot: adiado com o app nativo (ADR 0005).
- Repositório público: revisar cada commit para não vazar segredo nem dado pessoal.
