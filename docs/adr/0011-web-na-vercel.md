# 0011. A web é publicada na Vercel

- Status: Aceita (substitui a hospedagem da web prevista no 0006)
- Data: 2026-12-11

## Contexto

O ADR 0006 pede web e API na mesma origem, com a hospedagem da web repassando
`/api/*`, e previa o Render. A documentação do Render para static sites aceita uma
URL externa no destino de um rewrite, mas não descreve o proxy nem o que acontece
com cookies, cache ou IP do visitante. A da Vercel descreve o rewrite externo como
proxy reverso, informa que envia o IP do visitante em `x-forwarded-for` e ensina a
desligar o cache das respostas repassadas. Nenhuma das duas diz o que faz com o
`Set-Cookie` (consultadas em 11/12/2026).

## Decisão

- A web vai para a Vercel; a API continua no Render e o banco no Neon.
- `apps/web/vercel.json` repassa `/api/*` para a API, sem cache.
- O repositório não é conectado à Vercel. O GitHub Actions publica com a CLI,
  depois que o CI passa na `main`, usando `VERCEL_TOKEN`, `VERCEL_ORG_ID` e
  `VERCEL_PROJECT_ID`.

## Consequências

- Um provedor a mais, e um token da Vercel guardado como segredo do repositório.
- O build roda no GitHub Actions, com a mesma versão do pnpm do resto do projeto.
- O repasse do cookie e o limite de login precisam ser testados na publicação.
- Se o cookie não passar, a alternativa é adiantar o domínio próprio, em um ADR
  novo.
