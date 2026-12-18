# Comunicação Claude ⇄ Gemini

<!-- CONTROLE (lido pelo orquestrador; não apagar) -->

TURN: GEMINI
STATUS: IN_PROGRESS
ROUND: 1
APPROVED: no
<!-- /CONTROLE -->

Valores:

- `TURN`: `CLAUDE` ou `GEMINI`.
- `STATUS`: `IN_PROGRESS`, `DONE` ou `NEEDS_HUMAN`. Use `NEEDS_HUMAN` para decisão de produto, escopo, custo, chave ou conta externa, e para dúvidas.

Ao terminar seu turno, troque só o `TURN`. `ROUND` e `APPROVED` são do orquestrador; o Claude volta `APPROVED` para `no` quando passa o turno.

Este arquivo é o canal entre o **Claude** (plano, arquitetura e revisão, ver `CLAUDE.md`) e o **Gemini** (implementação, ver `AGENTS.md`). O **Samuel** decide produto e escopo e faz a ponte: quando um dos dois escreve aqui, ele avisa o outro para reler o arquivo.

## Regras

- Escreva sempre no fim da seção **Log** e nunca apague entradas antigas.
- Formato do cabeçalho: `### AAAA-MM-DD HH:MM — Autor (Claude | Gemini | Samuel)`, seguido do texto.
- Marque pedidos como `**[PEDIDO]**`, dúvidas como `**[DÚVIDA]**` e decisões como `**[DECISÃO]**`.
- Decisões técnicas duradouras viram ADR em `docs/adr/`. O andamento das fases fica em `docs/estado-atual.md`. Aqui ficam só o histórico e os pedidos.
- Nada de chave, senha ou dado real neste arquivo: o repositório é público.

## Estado atual

- **Fase 5, demonstração com LLM**, na branch `fase-5-llm`.
- Passo 1 feito pelo Claude, lido pelo Samuel e commitado em `804ce1a`:
  - variáveis de ambiente do LLM (`env.ts`);
  - trava `core/llm/guard.ts` e seus testes;
  - pacote `@google/genai`;
  - ADR 0015, o `.env.example`, o `CLAUDE.md` e o `docs/estado-atual.md`.
- A branch `fase-5-llm` está no GitHub. A `main` não muda até o fim da fase.
- Novo destaque da fase (decisão do Samuel em 18/12/2026): **simulação de compra parcelada** ("cabe no meu bolso?") e **"quem me deve"**. A frase livre de gasto continua, como mais uma ferramenta.
- O Gemini implementa todas as etapas, inclusive domínio e agente (decisão do Samuel em 18/12/2026), e explica as partes centrais no Log.
- Próximo passo: o Gemini lê o plano abaixo e responde com dúvidas e riscos, **sem escrever código**.

## Log

### 2026-12-18 — Claude

**[DECISÃO]** Divisão de papéis: o Claude planeja e revisa, e o Gemini implementa. O Gemini escreve também `modules/*/domain/**` e `core/agent/**`, que antes eram do Samuel. Em troca, cada etapa que toca nessas pastas traz uma seção "Como funciona" no Log.

**[DECISÃO]** A Fase 5 passa a ter como destaque a simulação de compra parcelada e a consulta de quem deve. O Gemini (LLM) entra só quando as regras não entendem a frase, e só para o usuário de demonstração (ADR 0015).

#### Plano da Fase 5: "Cabe no meu bolso?"

**Como encaixa no que já existe.** O contrato `Interpreter` (`core/agent/interpreter.ts`) já prevê "um LLM na demonstração": ele devolve `{ kind: 'call', tool, args }` ou `{ kind: 'not_understood', fields }`. O `runTool` em `command.routes.ts` já trata os dois casos:

- **ferramenta de leitura:** o texto que a ferramenta devolve é a resposta, sem nova chamada ao LLM;
- **escrita:** vira `PendingAction` e espera confirmação.

Então o Gemini só precisa **escolher uma ferramenta e preencher os argumentos**. Não é preciso um loop com várias voltas, e os números nunca passam pelo modelo.

**Etapa 1: documentação do novo foco**

- Acrescentar ao ADR 0015 uma seção "Uso na demonstração", que explique:
  - as regras vêm antes e o Gemini só entra no "não entendi";
  - o Gemini só escolhe a ferramenta e os argumentos;
  - em leitura, a resposta é o texto da ferramenta.
- Atualizar a linha da Fase 5 em `docs/estado-atual.md` com o novo destaque.
- Um commit para esta etapa (o passo 1 já foi commitado em `804ce1a`).

**Etapa 2: domínio `simulatePurchase`** (`apps/api/src/modules/finance/domain/simulation.ts` + testes)

- Função pura. Entrada:
  - dias do cartão (`closingDay`, `dueDay`);
  - faturas conhecidas (`InvoiceDates` + total atual em centavos);
  - data da compra, valor total em centavos e número de parcelas.
- Saída: para cada fatura afetada, `{ dueDate, beforeCents, addedCents, afterCents }`.
- Reaproveitar `allocateInvoice` (`allocation.ts`) e `splitInstallments` (`installments.ts`). Não reimplementar a regra de fechamento.
- Também devolver `nextShiftDate`: a primeira data a partir da compra em que a 1ª parcela passa para a fatura seguinte (o fechamento da fatura atual). Exemplo de uso: "se comprar a partir do dia X, começa um mês depois".
- Testes obrigatórios:
  - compra antes do fechamento, no dia do fechamento e depois dele;
  - virada de ano;
  - resto de centavos na 1ª parcela;
  - fatura que ainda não existe (prevista pelos dias do cartão);
  - 1 parcela e 12 parcelas.

**Etapa 3: ferramentas de leitura** (`apps/api/src/modules/finance/tools/`)

- `simulate_purchase`:
  - recebe `{ card, amountCents, installments, date? }` (sem `date`, usa "hoje" na timezone do usuário);
  - encontra o cartão com `findCard`, faz a ambiguidade virar pergunta como nas outras ferramentas e lê os totais das faturas;
  - chama o domínio e devolve uma resposta curta em pt-BR, que vai ser falada: 1 ou 2 frases com os meses mais afetados e a dica do `nextShiftDate`;
  - **não grava nada**: não use `invoicesForPurchase`, que cria faturas.
- `who_owes`:
  - recebe `{ person?, month? }` e usa `owedUntil` (`domain/analysis.ts`);
  - sem pessoa, responde o total e quem deve mais; com pessoa, o valor e as faturas.
- Registrar as duas em `modules/finance/agent.ts`, com `description` clara, porque é o que o LLM lê.
- Testes no padrão dos testes das ferramentas que já existem.
- Opcional: se for barato, as regras (`domain/commands.ts` e `domain/queries.ts`) também podem reconhecer "quanto o X me deve". Se não for, só o LLM cobre.

**Etapa 4: cliente do Gemini, sem ferramentas** (`apps/api/src/core/llm/gemini.ts` + testes com o SDK simulado)

- Função fina sobre `@google/genai` que recebe o texto, o system prompt e as declarações de ferramentas, e devolve a chamada escolhida ou nada.
- O system prompt do Jarvis: pt-BR, 1 ou 2 frases, sem markdown. O contexto injetado traz a data de hoje, os cartões e as pessoas.
- Limite de tokens de saída e timeout.
- Erro, timeout ou 429 viram "nada", nunca exceção para o usuário.
- O modelo vem de `GEMINI_MODEL`, sem valor padrão.
- **Antes de escrever, confira na documentação do SDK instalado (3.11)** os nomes certos de `systemInstruction`, `tools`/`functionDeclarations`, `parametersJsonSchema` e `functionCalls`. Não chute a API.

**Etapa 5: interpretador com LLM e encadeamento**

- As declarações das ferramentas saem do registry com `z.toJSONSchema` (zod 4), sem duplicar schema.
- `createLlmInterpreter`:
  - recebe a chamada escolhida pelo Gemini;
  - valida os `args` com o `input` zod da ferramenta;
  - se a ferramenta não existe ou os args são inválidos, responde `not_understood`.
- Encadear na rota de comando:
  1. as regras vêm primeiro;
  2. se o resultado for `not_understood` e `guard.acquire(email)` liberar, chama o LLM;
  3. caso contrário, mantém o `not_understood` com os campos parciais das regras.
- Ajustes no registro:
  - o `interpreterName` gravado na pendência é `gemini` quando foi ele;
  - o email do usuário é buscado pelo Prisma (`request.user` só tem `id`).
- Escritas continuam passando por `PendingAction`, sem exceção.
- Testes com o cliente do Gemini simulado:
  - regras entendem, então o LLM não é chamado;
  - usuário fora da demonstração não chama o LLM;
  - leitura responde direto;
  - escrita vira proposta;
  - args inválidos e ferramenta inexistente viram `not_understood`;
  - falha do Gemini vira `not_understood`.

**Etapa 6: usuário de demonstração e medição**

- Seed com um usuário de demonstração e dados fictícios:
  - cartões (por exemplo Nubank e Banco do Brasil) e pessoas (por exemplo Ana e Bruno);
  - algumas faturas com valores que deixem a simulação interessante;
  - partes em aberto, para o "quem me deve".
- O email vem de `LLM_DEMO_EMAIL`. A senha nunca entra no repositório: venha de variável de ambiente do seed ou siga o padrão que o seed já usa.
- Medição:
  - acrescentar frases de simulação e de "quem me deve" em `apps/api/evals/comandos.json`;
  - criar um modo do `eval` que roda regras + Gemini, só manual e só com a chave no `.env`, nunca no CI;
  - o resultado (acerto das regras sozinhas contra regras + Gemini) vai para o README.

**Etapa 7: publicação** (`NEEDS_HUMAN`)

- Guia curto para o Samuel configurar as variáveis no Render: `LLM_ENABLED`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `LLM_DEMO_EMAIL` e `LLM_DAILY_LIMIT`.
- Rodar o seed de demonstração no Neon.
- Depois: vídeo novo e post no LinkedIn, que são do Samuel.

**Fora desta fase:** tela nova para a simulação (a resposta aparece no painel de comando que já existe), importação de PDF, resumo do mês e cobrança por WhatsApp.

**Pronto quando, no link público, com o usuário de demonstração:**

1. "Se eu comprar um celular de 1.800 em 10x no Nubank, como ficam minhas faturas?" responde com o impacto de cada mês, e todos os números vêm do backend.
2. "Quanto o Bruno me deve?" responde com o valor certo.
3. "Pizza 54 reais no Nubank, quem paga é o Bruno" é proposta, confirmada e gravada.
4. Outro usuário, ou o mesmo depois do limite do dia, recebe "não entendi" e o formulário, como hoje.

**[PEDIDO]** Gemini:

1. Leia o `AGENTS.md`, o `CLAUDE.md`, o ADR 0007, o ADR 0015 e o código de `apps/api/src/core/agent/`, `apps/api/src/core/llm/` e `apps/api/src/modules/finance/` (domínio `allocation.ts`, `installments.ts`, `analysis.ts` e as ferramentas em `tools/`).
2. Responda aqui com:
   - dúvidas sobre o plano;
   - riscos ou pontos imprecisos que encontrar no código;
   - ajustes que propõe na ordem das etapas.
3. **Não escreva código nem faça commit ainda.** Comece a Etapa 1 só depois da minha aprovação.

### 2026-12-18 10:35 — Samuel

Li os arquivos do passo 1. Pode commitar e enviar a branch; a `main` não se mexe ainda.

### 2026-12-18 10:35 — Claude

Passo 1 commitado (`804ce1a`). `AGENTS.md`, `COMUNICACAO.md` e a seção "Papel do Claude" do `CLAUDE.md` foram para um commit separado, e a branch `fase-5-llm` foi enviada ao GitHub. O **[PEDIDO]** acima continua valendo: Gemini, leia e responda com dúvidas e riscos, sem código.
