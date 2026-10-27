# Jarvis — Story map

Baseado em docs/produto.md e no passo-a-passo.md (os números entre parênteses são passos do roteiro). As estimativas são em horas e serão recalibradas depois da Fatia 1.

## Decisões tomadas

- Esqueleto digitado, sem voz.
- Começar do zero, sem importar o histórico do Notion.
- 20 h por semana.
- A vitrine vem antes do Jarvis em casa, porque o objetivo principal agora é emprego (portfólio e currículo).

## Backbone (jornada)

Entrar → Registrar gasto → Acompanhar faturas → Consultar → Planejar tarefas → Revisar o dia → Falar com o Jarvis

## Fatia 0: decisões e base (~15–20 h)

- ADRs: dinheiro e moeda, datas e fuso, multiusuário (userId em tudo, inclusive Invoice), LLMProvider híbrido, autenticação, propostas e confirmação, o que apagar em cascata (onDelete), regras de fatura, parcelas e divisão.
- Schema: Invoice.userId, estabelecimento pesquisável em Transaction (0.5). Migration e seed fictício.
- Arquivar o app antigo (0.1).
- Spike do mobile: build "olá" no aparelho (1.7 antecipado), porque é o maior risco técnico. Se travar, registrar um ADR e mover o mobile para outro repositório, como o passo 1.7 prevê.

## Fatia 1: walking skeleton (~40 h)

- Entrar: login JWT de um usuário, com CORS, rate limit e helmet (0.6).
- Registrar gasto: cartões e pessoas com seed (1.5); gasto à vista por formulário no celular, sem IA.
- Acompanhar: lista dos gastos registrados.
- Deploy rápido em Render + Supabase (3.2) e CI mínimo (0.7).
- Pronto: gasto registrado pelo celular, em produção, visível na lista; cronometrar o tempo.

## Checkpoint de vitrine (~4 h)

- README básico: como rodar, link do deploy, uma captura com dados fictícios.
- Currículo e LinkedIn com o projeto marcado como em desenvolvimento, só com o que já rodou.

## Fatia 2: voz e IA (~30 h)

- LLMProvider com Claude primeiro (1.1), tools (1.2, 1.3), propostas e confirmação (1.4).
- Voz no celular: segurar para falar (1.8), resposta falada (1.9).
- Pronto: gasto por voz com confirmação em menos de 10 s.

## Fatia 3: finanças completas (~40 h)

- Datas, fatura por vencimento, parcelas, divisão, resumo da fatura (2.1 a 2.6), desfazer (2.8), receitas e listagens (2.9), tools de leitura (2.10).
- Nova tool: total gasto por estabelecimento, categoria e período.
- Pronto: "quanto gastei de Uber este mês?" correto; uma fatura real batendo com a do banco.

## Vitrine v1 (~15 h)

- Segurança com checklist OWASP (3.4), README com diagrama e vídeo (3.5), currículo e LinkedIn (3.6).

## Fatia 4: tarefas (MVP, ~25 h)

- CRUD, progresso e tools de tarefas (4.1 a 4.3); telas de fatura, tarefas de hoje e projetos (5.3).
- Revisar o dia: tarefas de hoje e fatura do mês na mesma tela.

## Fatia 5: Jarvis em casa

- GET /assistant/tools, token do Jarvis com escopo limitado, adaptador meu_sistema no jarvis-claps.

## Fatia 6: celular híbrido

- /assistant/interpretar com Gemini ou Claude, tetos de gasto, rota para o PC pelo Tailscale.

## Vitrine v2

- Atualizar README e currículo com o que for entregue.

## Depois

Deploy na AWS (3.3), lembretes (4.4, 5.4), web em React (6), recorrência (7.2), importação de CSV do Notion (opcional, 7.1), controle do celular (8).

Convidar testadores: cadastro por convite e checklist de LGPD (consentimento, exclusão de conta, segurança dos dados).
