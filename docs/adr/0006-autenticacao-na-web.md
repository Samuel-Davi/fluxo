# 0006. Autenticação na web: cookie httpOnly e mesma origem por proxy

- Status: Aceita (complementa o 0004)
- Data: 2026-10-27

## Contexto

O ADR 0005 colocou a web antes do app nativo. O ADR 0004 definiu sessão
deslizante com refresh token, mas guardava o refresh token no `expo-secure-store`,
que não existe no navegador. No navegador, um token acessível por JavaScript
(`localStorage`) fica exposto a XSS.

A hospedagem do esqueleto é o Render (passo 3.2). Os subdomínios
`*.onrender.com` (e também `*.vercel.app`) estão na Public Suffix List, então
`web.onrender.com` e `api.onrender.com` são sites diferentes para o navegador, e
um cookie `SameSite=Strict` ou `Lax` não é enviado de um para o outro.

## Decisão

- Na web, o refresh token fica em cookie `httpOnly`, `Secure`, `SameSite=Strict`,
  sem atributo `Domain` e com `Path` restrito às rotas de autenticação. O access
  token fica só em memória; ao recarregar a página, a web pede um novo access
  token usando o cookie.
- Web e API ficam na mesma origem:
  - no esqueleto, por proxy: a hospedagem da web repassa `/api/*` para a API
    (rewrite), e o navegador só fala com a origem da web;
  - em desenvolvimento, o mesmo papel é do proxy do servidor do Vite;
  - na AWS, com domínio próprio; revisar então se o proxy ainda é necessário.
- Proteção contra CSRF nas rotas que leem o cookie (renovar e sair):
  `SameSite=Strict` e conferência do cabeçalho `Origin`; token anti-CSRF só se
  algum dia o cookie precisar ser enviado entre sites.
- CORS: com mesma origem, a API não precisa liberar a web. Se uma origem
  diferente precisar acessar a API, ela entra numa lista explícita com
  `credentials: true`, nunca `*`.
- A API lê cookies com o plugin de cookies do Fastify (confirmar na documentação
  atual) e responde às rotas de autenticação com `Cache-Control: no-store`, para
  que nenhum proxy ou CDN guarde respostas com `Set-Cookie`.

## Alternativas consideradas

- `SameSite=None` com web e API em origens diferentes: descartada. O cookie vira
  cookie de terceiro, que Safari e Firefox já bloqueiam ou isolam por padrão, e o
  login quebraria nesses navegadores; além disso, a proteção contra CSRF passaria
  a depender só de token anti-CSRF e da conferência de `Origin`.
- Refresh token em `localStorage`: descartada, por exposição a XSS.
- Domínio próprio desde o esqueleto: resolve sem proxy, mas tem custo e
  configuração que não cabem na Fatia 1; fica para a AWS.

## Consequências

- A documentação do Render confirma que o destino de um rewrite pode ser uma URL
  pública externa, mas não diz se o `Set-Cookie` é repassado nem qual é o tempo
  limite do repasse. Isso precisa ser validado no deploy da Fatia 1, com um teste
  de login, renovação e saída pela URL publicada. Relatos na comunidade citam um
  tempo limite até o primeiro byte (30 s, em relato antigo), o que importa para
  as chamadas ao modelo na Fatia 2.
- Se o rewrite do Render não repassar o cookie, as alternativas são outra
  hospedagem para a web com proxy documentado ou adiantar o domínio próprio; a
  escolha vira um novo ADR.
- O app nativo, se vier, segue o ADR 0004 (refresh token no `expo-secure-store`).

## Fontes

- Public Suffix List (entradas `onrender.com` e `vercel.app`):
  https://publicsuffix.org/list/public_suffix_list.dat
- Render, redirects e rewrites de static sites:
  https://render.com/docs/redirects-rewrites
- Render Community, tempo limite em rewrite de static site:
  https://community.render.com/t/15-second-request-timeout/568
- Vercel, rewrites para origens externas: https://vercel.com/docs/rewrites
