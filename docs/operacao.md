# Operação

Produção e tarefas de manutenção. Para rodar localmente, veja o [README](../README.md).

## Produção

- API: <https://fluxo-jkrs.onrender.com> (`GET /health` e `GET /api/health`). Fica no plano gratuito do Render, que dorme após um tempo parado: a primeira chamada pode levar cerca de um minuto. A web chama `GET /api/health` (repassado pela Vercel) na abertura para acordar o servidor antes de renovar a sessão.
- Web: <https://fluxo-web-roan.vercel.app>, na Vercel, repassando `/api/*` para a API ([ADR 0011](adr/0011-web-na-vercel.md)). Publicada pelo job `deploy-web` com os segredos `VERCEL_TOKEN`, `VERCEL_ORG_ID` e `VERCEL_PROJECT_ID`.
- Banco: PostgreSQL no Neon, com a URL direta (sem `-pooler`) em `DATABASE_URL` ([ADR 0009](adr/0009-banco-no-neon.md)). Acrescente `connect_timeout=15` à URL: o Neon desliga o banco quando fica parado, e os 5 segundos padrão do Prisma não bastam para ele acordar no build (`P1001`).
- Deploy: o job `deploy` do GitHub Actions chama o Deploy Hook do Render quando a `main` passa no CI. O build aplica as migrations (`prisma migrate deploy`).
- Variáveis no Render: `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, `APP_ORIGIN`, `TRUST_PROXY` e `LOG_LEVEL` (segredos só no painel, nunca no repositório).
- `TRUST_PROXY=3`: número de proxies na frente da API no Render. Menor que o real, o limite de login conta o IP de um proxy e fica fraco; maior, aceita `X-Forwarded-For` forjado. Para conferir, mande 10 logins errados e depois 10 com o cabeçalho forjado: o esperado, chamando a API direto, é `401` cinco vezes e `429` em todas as seguintes. Pela web o limite por IP não segura (há o proxy da Vercel); quem protege a senha é o limite por conta, de 10 tentativas a cada 15 minutos ([ADR 0012](adr/0012-limite-de-login-por-conta.md)).
- Usuário inicial: `pnpm --filter @fluxo/api db:seed` com `DATABASE_URL`, `SEED_USER_EMAIL` e `SEED_USER_PASSWORD` só no ambiente do comando. O seed também cria cartões e pessoas fictícios.

## Backfill (gastos da Fase 2)

Gastos gravados antes da Fase 3 não têm parcela, divisão nem fatura. Depois do deploy com as migrations, rode uma vez:

```bash
DATABASE_URL='postgresql://...' pnpm --filter @fluxo/api db:backfill
```

O comando só precisa de `DATABASE_URL`. Ele pode rodar mais de uma vez: só olha gastos sem parcela e não duplica nada.

## Carga de volume (medição)

`bench:seed` gera 10 mil gastos fictícios com parcelas, partes e faturas, e `bench:explain` mede o resumo da fatura com `EXPLAIN ANALYZE`. Os dois só rodam no banco `fluxo_bench`; qualquer outro nome é recusado. Os resultados estão no [ADR 0013](adr/0013-indices-do-resumo-da-fatura.md).

```bash
docker compose exec db psql -U fluxo -d fluxo -c 'CREATE DATABASE fluxo_bench;'
DATABASE_URL='postgresql://fluxo:fluxo@localhost:5431/fluxo_bench' pnpm --filter @fluxo/api exec prisma migrate deploy
DATABASE_URL='postgresql://fluxo:fluxo@localhost:5431/fluxo_bench' pnpm --filter @fluxo/api bench:seed
DATABASE_URL='postgresql://fluxo:fluxo@localhost:5431/fluxo_bench' pnpm --filter @fluxo/api bench:explain
```
