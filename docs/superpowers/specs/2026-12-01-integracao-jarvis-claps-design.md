# Plano de refatoração: finanças completas e `jarvis-claps` como cliente

- Status: proposta, aguardando aprovação
- Data: 2026-12-01
- Itens marcados com **[proposta]** não foram discutidos na conversa; confira cada um.

## Intenção e motivo

Terminar o app de finanças e depois controlá-lo por voz no computador, pelo
`jarvis-claps` (repositório separado), para consultar, adicionar, alterar e
remover dados. No celular, usar uma web instalável. O motivo é não pagar pela IA
no uso diário. O app continua sendo o projeto central do portfólio.

## Objetivos

- Finanças utilizáveis no celular e no computador.
- Custo zero de IA no uso diário.
- Regras, permissões e confirmação em um só lugar: a API.
- Com dados reais, nenhuma frase financeira vai para um modelo de linguagem na
  nuvem, pelo app nem pelo `jarvis-claps`. Exceção aceita: o Fish Audio recebe o
  texto das respostas faladas.
- O agente com LLM continua no portfólio, como demonstração com dados fictícios.

## Não-objetivos

- App nativo ou empacotado agora. A web vem primeiro; Capacitor fica como opção
  se faltar voz, lembrete ou atalho (mantém o ADR 0005).
- Celular entender qualquer frase.
- Celular depender do notebook ligado.
- Servidor MCP no app agora; REST basta.
- Modo offline.
- **[proposta]** Recorrência e importação do Notion fora desta entrega.
- **[proposta]** Tarefas e projetos depois da integração.

## Seria um fracasso se

- um comando de texto ou voz gravasse, alterasse ou apagasse um dado sem
  confirmação;
- uma frase financeira real chegasse a um modelo na nuvem;
- a mesma regra existisse na API e no `jarvis-claps`;
- o app só funcionasse com o notebook ligado.

## Restrições

- Valem o `CLAUDE.md` (dinheiro em centavos, datas na timezone do usuário, backend
  decide e calcula, repositório público sem dado real) e os ADRs 0001 a 0006.
- Domínio, agente, telas e voz são escritos pelo Samuel. O Claude Code gera
  apenas o que o `CLAUDE.md` permite, uma branch e um PR por fase.
- "Sem custo" vale para a IA. A hospedagem pode cobrar: confirmar os planos
  atuais antes de publicar, em especial na AWS.
- O `jarvis-claps` tem regras próprias (por exemplo, quem faz os commits).

## Estado atual (01/12/2026)

- `jarvis-app`: monorepo, API Fastify com `/health`, schema Prisma com migration,
  seed fictício e hash de senha. Não há login, rotas de finanças, web nem agente.
  Há documentação sem commit na branch `fase-0`.
- `jarvis-claps`: roteador determinístico de skills, lista fechada de ferramentas
  validada em Python, confirmação falada, Gemini com reserva no `qwen3.5:4b`
  local. A interface `FonteDeDados` e o adaptador `meu_sistema` estão só
  desenhados. Há alterações em andamento sem commit.

## Abordagens

| Abordagem            | Como é                                               | Troca                                                                     |
| -------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------- |
| A. Um cérebro na API | PC e celular enviam a frase à API                    | Regras uma vez; funciona sem o notebook; o agente é escrito em TypeScript |
| B. Dois agentes      | `jarvis-claps` chama o REST; a web tem outro agente  | Reaproveita o PC; descrições e testes em dois lugares                     |
| C. Pelo notebook     | O celular fala com o `jarvis-claps` por rede privada | Um agente só e local; exige o notebook ligado                             |

**Escolhida: A ajustada.** Regras e confirmação na API. O que as regras não
entendem vai, no PC, ao modelo local e, no celular, ao formulário. Nuvem só na
demonstração. O ajuste veio dos
[termos do Gemini](https://ai.google.dev/gemini-api/terms), que pedem para não
enviar informação pessoal ou sensível ao serviço gratuito.

## Desenho

### Peças

| Peça           | Responsabilidade                                                                  |
| -------------- | --------------------------------------------------------------------------------- |
| API            | Interpreta frases por regras, valida, calcula, autoriza, confirma, grava e audita |
| Web (PWA)      | Telas, campo de comando, cartão de confirmação, formulários                       |
| `jarvis-claps` | Voz, envio à API, fala da resposta, modelo local como segunda tentativa           |

### Contrato da API

Nomes de rota são **[proposta]**; os schemas zod ficam em `packages/shared`.

- `POST /agent/command` com `{ text, clientNow, timezone }`. Resposta em um destes
  estados:
  - `answer`: consulta respondida, com a frase pronta;
  - `pending`: proposta gravada em `PendingAction`, com id, resumo e validade;
  - `clarify`: ambiguidade, com a pergunta e as opções;
  - `not_understood`: com os campos reconhecidos, se houver.
- `POST /agent/actions` com `{ tool, args }`, para chamadas já estruturadas (modelo
  local). Passa pela mesma validação e pelos mesmos estados.
- `POST /agent/pending/:id/confirm` e `/cancel`. Confirmar duas vezes grava uma só.
- `GET /assistant/tools`: catálogo das ferramentas permitidas ao token, com nome,
  descrição e JSON Schema.
- REST comum para as telas, usando as mesmas funções de domínio.

As ferramentas são registradas por módulo no registry. Interpretadores (regras,
modelo local, LLM na nuvem) produzem o mesmo `{ tool, args }`; o resto do caminho
não sabe quem interpretou. As regras recebem os apelidos de cartões e pessoas.

### Fluxos

- **PC, regras entendem:** fala → `command` → resumo falado → "confirma" →
  `confirm`.
- **PC, regras não entendem:** `not_understood` → modelo local escolhe ferramenta
  do catálogo → `actions` → resumo → confirmação. Se o modelo também falhar, o
  Jarvis diz que não entendeu e nada é gravado.
- **Celular:** texto ou ditado do teclado → `command` → cartão Confirmar/Cancelar,
  ou formulário preenchido com o que foi reconhecido.

### Operações

| Dado              | Consultar  | Adicionar              | Alterar                                        | Remover                          |
| ----------------- | ---------- | ---------------------- | ---------------------------------------------- | -------------------------------- |
| Gastos e entradas | voz e tela | voz e tela             | voz e tela                                     | voz e tela, com soft delete      |
| Quitações         | voz e tela | voz e tela             | **[proposta]** desfazer e lançar de novo       | desfazer                         |
| Faturas           | voz e tela | criadas pela API       | **[proposta]** só override de parcela, na tela | não                              |
| Cartões e pessoas | voz e tela | **[proposta]** só tela | **[proposta]** só tela                         | **[proposta]** arquivar, só tela |

**[proposta]** Alterar o valor ou remover um gasto que já tem quitação é
bloqueado até as quitações serem desfeitas.

- **Alterar ou remover por voz:** o comando descreve o alvo ("apaga o último
  Uber"). **[proposta]** A API busca; com mais de um candidato responde
  `clarify`, e cada opção traz `{ tool, args }` completos para o cliente enviar a
  `actions`.

### Segurança e privacidade

- O ditado do teclado no celular segue a política de privacidade do teclado; o app
  não controla isso.

- O `jarvis-claps` usa um `ApiToken` revogável, guardado no `.env` dele, e só fala
  com a API por HTTPS (HTTP apenas em `localhost`).
- Alterar e remover exigem rever os escopos. O ADR 0004 proíbe o token de excluir
  e o enum atual é `READ`, `CREATE_EXPENSE`, `TASKS`. **[proposta]** Criar escopos
  separados para alterar e remover gastos e entradas, em um ADR novo. O token
  continua sem acesso a conta, sessões e exclusão definitiva.
- Limite conhecido: quem tiver o token pode propor e confirmar. As proteções são
  escopo, soft delete, `AuditLog`, desfazer e revogação.
- No `jarvis-claps`, turno financeiro:
  - nunca usa a nuvem para interpretar a frase (Gemini fica de fora);
  - a resposta pode ser falada pelo Fish Audio, com reserva no Piper. Decisão do
    Samuel: o Fish Audio recebe o texto da resposta (valores, cartões, pessoas),
    mas não a frase dita;
  - não entra no histórico nem na memória enviados em turnos futuros;
  - não aparece no log;
  - respeita a regra de uma pendência por vez e a de negação ("não").
- Uma frase financeira que o roteador não reconhecer seguiria para a nuvem. Por
  isso a skill de finanças vem com testes de frases reais anonimizadas.
  **[proposta]** Se isso não bastar, desligar a nuvem do `jarvis-claps`.

### Erros

- API dormindo ou sem rede: avisar, não gravar e não repetir sozinho a proposta.
  A confirmação pode ser repetida, por ser idempotente.
- Pendência expirada (cerca de 2 minutos): avisar e pedir o comando de novo.
- Ambiguidade: perguntar, nunca chutar.

## Ordem das fases

Cada fase tem especificação ou plano próprio, um PR e algo verificável.

Desde 12/12/2026, as fases 5 e 6 trocaram de lugar no roteiro (`docs/story-map.md`): a demonstração com LLM vem antes do `jarvis-claps`. A tabela e as notas abaixo usam a numeração antiga.

| Fase | Entrega                                                                                              | Passos antigos      | Pronto quando                                   |
| ---- | ---------------------------------------------------------------------------------------------------- | ------------------- | ----------------------------------------------- |
| 0    | Documentação: commit do pendente, ADRs novos, story map                                              | 0.5                 | Decisões registradas                            |
| 1    | Login, segurança, CI/CD; cartões e pessoas                                                           | 0.6, 0.7, 1.5, 3.2  | Login pela URL publicada                        |
| 2    | Web instalável: gasto por formulário e lista                                                         | 6.1, 6.4, 6.5       | Gasto registrado pelo celular                   |
| 3    | Finanças completas: fatura, parcelas, divisão, quitação, entradas, alterar, remover, desfazer, telas | 2.1–2.9, 6.2        | Uma fatura real confere com a do banco          |
| 4    | Comandos por regras e confirmação; campo de comando na web                                           | 1.3, 1.4, 1.6, 2.10 | Frase de referência grava após "confirma"       |
| 5    | Integração com o `jarvis-claps`: token, catálogo, adaptador, skill                                   | Fatia 5             | Consultar, adicionar, alterar e remover por voz |
| 6    | Demonstração com LLM na nuvem e dados fictícios                                                      | 1.1, 1.2            | Vídeo da demonstração                           |

**[proposta]** Na fase 6, o LLM fica desligado por padrão e só atende um usuário
de demonstração, marcado na configuração do servidor.

**[proposta]** Vitrine (README, currículo) logo após a fase 3. AWS e checklist de
segurança depois da fase 5, para não atrasar a integração. Tarefas depois.

## Testes e aceite

- Vitest para alocação, parcelas, divisão, quitação, regras de frases, confirmação
  e isolamento entre usuários e escopos.
- No `jarvis-claps`, testes com API falsa e microfone falso, incluindo "turno
  financeiro não chama a nuvem".
- Aceite: "Jarvis, cadastre um gasto no cartão do Banco do Brasil de Uber para
  casa, 10,98, hoje, responsável eu." grava o gasto após a confirmação.
- **[proposta]** Antes da fase 5, medir 20 frases fictícias nas regras e no modelo
  local, e registrar o acerto.

## Documentos a atualizar na fase 0

- ADR novo: interpretação sem nuvem (regras, modelo local, nuvem só na
  demonstração). Muda o "IA" da stack e o princípio da chave Anthropic no
  `CLAUDE.md`.
- ADR novo: escopos do token do Jarvis, substituindo essa parte do 0004.
- `CLAUDE.md`, `docs/story-map.md` (a Fatia 6, celular híbrido, deixa de valer),
  `passo-a-passo.md` e `docs/produto.md`.

## Fica para quem implementa

- Gramática das regras de frases e leitura de valores falados.
- Formato das mensagens e nomes finais das rotas.
- Organização das telas.
- Nomes dos módulos no `jarvis-claps`.
