# 0015. Gemini no plano gratuito para a demonstração com LLM

- Status: aceita
- Data: 2026-12-17

## Contexto

O ADR 0007 deixa um LLM na nuvem (Claude ou Gemini) atender só a demonstração do
portfólio, com dados fictícios, desligado por padrão e restrito a um usuário de
demonstração. Faltava escolher o provedor.

A cota do plano de assinatura do Claude não serve para um backend: a API do
Claude é cobrada à parte, por uso, com créditos pré-pagos no Claude Console e uma
recarga mínima. A demonstração gastaria centavos, mas exigiria essa recarga.

O plano gratuito da API do Gemini não tem custo. Os limites valem por projeto do
Google, em pedidos por minuto, tokens por minuto e pedidos por dia, e mudam com
frequência (https://ai.google.dev/gemini-api/docs/rate-limits, consultado em
2026-12-17). Nesse plano, o Google pode usar o conteúdo enviado, o que o ADR 0007
já trata ao proibir dados reais.

## Decisão

A demonstração usa o Gemini no plano gratuito, pelo SDK oficial `@google/genai`,
com function calling. O modelo vem do env (`GEMINI_MODEL`), sem valor padrão no
código. Uma trava na API só chama o Gemini quando `LLM_ENABLED=true`, para o
usuário de `LLM_DEMO_EMAIL` e até `LLM_DAILY_LIMIT` chamadas por dia.

## Consequências

- Custo zero; a chave é criada no Google AI Studio e fica só no `.env` e nas
  variáveis do Render.
- Os limites do plano gratuito podem cair ou mudar: a resposta 429 do Gemini vira
  "não entendi" com o formulário, como acontece quando as regras não entendem.
- O contador do limite diário fica em memória e zera quando a API reinicia. Basta,
  porque passar do limite só gasta cota gratuita.
- As ferramentas continuam as do registry, e toda escrita proposta pelo Gemini
  passa pela confirmação (`PendingAction`), como as das regras.

## Uso na demonstração

- As regras determinísticas vêm sempre antes; o Gemini só entra quando as regras
  respondem "não entendi" e a trava libera a chamada.
- O Gemini só escolhe uma ferramenta do registry e preenche os argumentos. O
  backend valida a chamada, decide e calcula tudo — nenhum número mostrado ao
  usuário sai do texto do modelo.
- Em ferramentas de leitura (destaque: simulação de compra parcelada e "quem me
  deve"), o texto devolvido pela própria ferramenta já é a resposta final, sem
  nova chamada ao Gemini.
- Em ferramentas de escrita (como frase livre de gasto), a chamada vira
  `PendingAction` e só grava depois da confirmação do usuário.
