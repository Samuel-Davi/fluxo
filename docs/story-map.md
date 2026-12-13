# Fluxo — Story map

Baseado em docs/produto.md e no passo-a-passo.md (os números entre parênteses são passos do roteiro). As estimativas são em horas e serão recalibradas depois da Fatia 1.

## Decisões tomadas

- Esqueleto digitado, sem voz.
- Começar do zero, sem importar o histórico do Notion.
- 20 h por semana.
- A vitrine vem antes do Fluxo em casa, porque o objetivo principal agora é emprego (portfólio e currículo).
- Web responsiva (mobile-first, instalável como PWA) antes do app nativo (ADR 0005).
- Sem IA na nuvem para dados reais: regras na API, modelo local no `jarvis-claps`, formulário no celular; LLM na nuvem só na demonstração (ADR 0007).
- Terminar as finanças antes de integrar o `jarvis-claps`, que ganha consultar, adicionar, alterar e remover (ADR 0008).

## Backbone (jornada)

Entrar → Registrar gasto → Acompanhar faturas → Consultar → Planejar tarefas → Revisar o dia → Falar com o Jarvis

Ordem desde 01/12/2026 (ADRs 0007 e 0008). As fatias antigas, com a IA paga dentro da API (antiga Fatia 2) e o celular híbrido (antiga Fatia 6), deixaram de valer. Detalhes em `docs/superpowers/specs/2026-12-01-integracao-jarvis-claps-design.md`.

Em 12/12/2026, a demonstração com LLM passou à frente do `jarvis-claps`: quem avalia o portfólio consegue testar um link, mas não a voz no PC.

## Fase 0: decisões e base (~15–20 h)

- ADRs 0001 a 0008, schema, migration e seed fictício (0.5), app antigo arquivado (0.1).

## Fase 1: login, cartões e pessoas

- Login com sessão deslizante, rate limit e helmet (0.6); cartões e pessoas (1.5); CI/CD no GitHub Actions (0.7); deploy da API em Render + Neon (3.2).
- Pronto: login pela URL pública da API.

## Fase 2: web instalável

- Scaffold em `apps/web`, login e cliente HTTP (6.1); gasto à vista por formulário e lista, mobile-first e PWA (6.5); testes de componente e deploy da web com repasse `/api/*` (6.4, ADR 0006).
- Pronto: gasto registrado pelo navegador do celular, em produção; cronometrar o tempo.

## Fase 3: finanças completas (~40 h)

- Datas, fatura por vencimento, parcelas, divisão, resumo (2.1 a 2.6), índices (2.7), quitação e desfazer (2.8), entradas e listagens (2.9), alterar e remover (R1), faturas com filtros na web (6.2).
- Nova consulta: total gasto por estabelecimento, categoria e período.
- Pronto: uma fatura real batendo com a do banco.

## Vitrine v1 (~15 h)

- README com diagrama e vídeo (3.5), currículo e LinkedIn (3.6).

## Fase 4: comandos por regras

- Interpretador por regras (R2), registry (1.3), confirmação (1.4), resolução de apelidos (1.6), consultas (2.10), comando na web (R3).
- Pronto: a frase de referência grava o gasto pelo celular após confirmar.

## Fase 5: demonstração com LLM

- LLM na nuvem com tool use (1.1, 1.2), só com dados fictícios e usuário de demonstração.

## Fase 6: integração com o `jarvis-claps`

- Token com escopos e catálogo de ferramentas (R4), `POST /agent/actions` (R5), adaptador e skill de finanças no `jarvis-claps` (R6).
- Pronto: consultar, adicionar, alterar e remover por voz no PC; "quanto gastei de Uber este mês?" correto.

## Depois

AWS e checklist OWASP (3.1, 3.3, 3.4), tarefas (4.1 a 4.4, 6.3), vitrine v2, app nativo ou Capacitor se a web não bastar (1.7 a 1.9, 5.1 a 5.5), recorrência (7.2), importação de CSV do Notion (opcional, 7.1), controle do celular.

Convidar testadores: cadastro por convite e checklist de LGPD (consentimento, exclusão de conta, segurança dos dados).
