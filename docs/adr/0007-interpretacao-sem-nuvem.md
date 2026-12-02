# 0007. Interpretação de comandos sem IA na nuvem para dados reais

- Status: Aceita
- Data: 2026-12-02

## Contexto

O objetivo é usar o Jarvis todos os dias sem pagar pela IA. O `jarvis-claps`
(repositório separado) já controla o computador por voz e tem um modelo local
(`qwen3.5:4b`) de reserva. O plano anterior usava o Claude, pago, dentro da API
(Fatia 2) e previa um celular "híbrido" com Gemini ou Claude (Fatia 6).

O plano gratuito do Gemini não serve para dados financeiros reais: os termos
pedem para não enviar informação sensível, confidencial ou pessoal aos serviços
não pagos, permitem revisão humana do conteúdo e limitam o uso a fins
profissionais ou comerciais (https://ai.google.dev/gemini-api/terms, consultado
em 2026-12-01).

Padrões consultados: comandos conhecidos tratados primeiro e IA só no que sobrar
(Home Assistant Assist); autorização no sistema de destino, não no modelo, e
aprovação humana em ações de alto impacto (OWASP LLM06:2025).

## Decisão

- A API interpreta as frases comuns por regras determinísticas e devolve uma
  resposta, uma proposta para confirmar, uma pergunta (ambiguidade) ou "não
  entendi".
- No computador, o que as regras não entendem vai ao modelo local do
  `jarvis-claps`, que escolhe uma ferramenta do catálogo da API. A API valida e
  confirma do mesmo jeito.
- No celular, o que as regras não entendem abre o formulário preenchido com o que
  foi reconhecido.
- Com dados reais, nenhuma frase financeira vai a um modelo de linguagem na nuvem.
  Exceção aceita: o Fish Audio recebe o texto das respostas faladas pelo
  `jarvis-claps` (não a frase dita), com reserva no Piper local.
- Um LLM na nuvem (Claude ou Gemini) atende só a demonstração do portfólio, com
  dados fictícios, desligado por padrão e restrito a um usuário de demonstração.

## Alternativas consideradas

- Agente com LLM na API para todos os clientes: um só lugar para as regras, mas
  custa (Claude) ou expõe dados pessoais (Gemini gratuito).
- Dois agentes, um no `jarvis-claps` e outro na web: duplica descrições de
  ferramentas, validação de frases e testes.
- Celular falando com o `jarvis-claps` pelo notebook (rede privada): um agente só
  e local, mas exige o notebook ligado e não tem link público.

## Consequências

- Custo zero de IA no uso diário.
- O celular entende menos variações de frase; o formulário cobre o resto.
- O modelo local erra mais na escolha de ferramentas; a confirmação e o resumo
  falado são a proteção.
- O `jarvis-claps` precisa garantir que turnos financeiros não usem o Gemini, não
  entrem no histórico ou na memória enviados depois e não apareçam no log.
- O princípio "a chave da Anthropic vive só no backend" passa a valer para
  qualquer chave de LLM.
- A Fatia 6 (celular híbrido) do story map deixa de valer.
