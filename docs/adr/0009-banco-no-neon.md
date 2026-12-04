# 0009. Banco de produção no Neon

- Status: Aceita
- Data: 2026-12-04

## Contexto

O plano da fase 1 publicava a API no Render com o banco no Supabase, ambos no
plano gratuito. Ao criar o projeto, a conta do Supabase já estava no limite de
dois projetos ativos do plano gratuito. Além disso, o Supabase gratuito pausa o
projeto depois de uma semana com pouca atividade. Até a fase 2, o app quase não
terá uso diário, então o link público do portfólio ficaria fora do ar quando
alguém o abrisse.

O Jarvis usa só o PostgreSQL do Supabase. Autenticação, isolamento por usuário e
migrations estão na API (ADRs 0003, 0004 e 0006). Nenhum recurso próprio do
Supabase entra no código.

Opções consideradas:

- **Pausar outro projeto do Supabase** para abrir a vaga: mantém o plano, mas o
  próprio Jarvis continuaria sujeito à pausa por inatividade.
- **Usar um schema separado num projeto Supabase existente:** mistura dados e
  senha com outro projeto e mantém a pausa.
- **Neon:** PostgreSQL gerenciado, com até 100 projetos no plano gratuito, 1 GB
  por projeto e 100 horas de computação por mês por projeto (limites conferidos
  em 04/12/2026). Não pausa: depois de 5 minutos parado, desliga a computação e
  volta na próxima conexão. Aceita IPv4, que o Render gratuito exige.

## Decisão

O banco de produção fica no Neon, plano gratuito, na mesma região da API no
Render. A API continua dependendo só do `DATABASE_URL`, sem nenhum recurso
específico do provedor.

## Consequências

- O `DATABASE_URL` de produção usa a URL **direta** do Neon (sem `-pooler` no
  host). Ela serve para a API e para o `prisma migrate deploy`, que não funciona
  bem pelo pooler em modo de transação.
- A primeira consulta depois de um período parado é um pouco mais lenta, enquanto
  a computação volta. O atraso maior continua sendo o do Render gratuito, que
  dorme e leva perto de um minuto para acordar.
- Os 100 CU-horas por mês bastam para um usuário. Se o uso crescer, o plano pago
  do Neon é cobrado por uso.
- Como o banco é agnóstico ao provedor, a ida para a AWS (RDS PostgreSQL) prevista
  no roadmap é uma troca de `DATABASE_URL` e de onde rodam as migrations, sem
  mudança no código.
- `CLAUDE.md`, `docs/story-map.md` e o plano da fase 1 passam a citar o Neon no
  lugar do Supabase.
