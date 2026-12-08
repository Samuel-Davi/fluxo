# 0010. O app se chama Fluxo; Jarvis é o assistente

- Status: Aceita
- Data: 2026-12-04

## Contexto

O projeto nasceu com o nome "Jarvis", que é o nome do assistente de voz. Com o
ADR 0007, o assistente passou a morar no `jarvis-claps` (repositório separado),
e este repositório virou o app de finanças e tarefas que ele controla pela API.
O nome antigo não dizia o que o app faz e, por vir de um personagem conhecido,
não ajudava num portfólio público.

Nomes considerados: Centavo, Rateio, Quitado, Saldo e FluxoAI. O sufixo "AI" foi
descartado porque o app interpreta comandos por regras, sem IA na nuvem para
dados reais (ADR 0007), e o nome prometeria o que o projeto não faz.

## Decisão

O app se chama **Fluxo**, de fluxo de caixa. "Jarvis" continua sendo o nome do
assistente de voz (`jarvis-claps`, persona, frase de referência e token do
ADR 0008).

## Consequências

- Repositório, pasta local, pacotes (`@fluxo/api`, `@fluxo/shared`), cookie
  (`fluxo_refresh`), bancos (`fluxo`, `fluxo_test`) e usuário do Postgres local
  passam a usar `fluxo`. O Compose fixa `name: fluxo`, então o nome do volume não
  depende mais do nome da pasta.
- ADRs aceitos antes deste não são editados; onde dizem "Jarvis" falando do app,
  leia "Fluxo".
- Os serviços de produção (Neon e Render, ADR 0009) já nascem com o nome novo.
- O cookie mudou de nome antes de existir sessão em produção, então ninguém é
  deslogado.
