# 0003. Multiusuário desde o início e exclusão total da conta

- Status: Aceita
- Data: 2026-10-27

## Contexto

Hoje só existe um usuário, mas amigos e o professor vão testar depois e o produto
pode crescer. Os dados são financeiros. O schema tem `Invoice` sem `userId` e
relações sem `onDelete` explícito.

## Decisão

- Toda tabela de domínio tem `userId`, inclusive `Invoice` (redundante com `Card`,
  para filtrar sem joins). Nenhuma consulta de domínio roda sem filtrar por
  `userId`: o acesso a dados passa por funções que exigem o `userId` como argumento.
- Todo recurso novo ganha um teste de isolamento: o usuário A não lê, altera nem
  apaga dados do usuário B.
- Cadastro só por convite. Na primeira fatia existe um único usuário, criado por seed.
- Excluir a conta apaga tudo do usuário de verdade (hard delete), em uma
  transação: `onDelete: Cascade` a partir de `User` em todas as tabelas de
  domínio, inclusive `AuditLog`, `PendingAction`, sessões e tokens.
- Dentro de uma conta: `Transaction` usa soft delete (`deletedAt`) para permitir
  o desfazer. `Card` e `Person` com movimento não podem ser apagados
  (`onDelete: NoAction`, equivalente a Restrict, mas verificado no fim do comando, o que permite a exclusão em cascata da conta); o caminho é arquivar (`archivedAt`).
- Backups têm retenção curta e documentada; os dados de uma conta excluída saem
  deles quando o backup expira.

## Alternativas consideradas

- Row Level Security do PostgreSQL: forte, mas complica o Prisma e os testes.
  Reavaliar com mais usuários.
- Anonimizar em vez de apagar: descartado.
- Um banco por usuário: exagero para o tamanho do projeto.

## Consequências

- Todo recurso novo nasce com `userId` e teste de isolamento.
- A exclusão da conta é um endpoint com confirmação forte, testado com dados em
  todas as tabelas.
- O índice único parcial de `isSelf` (uma `Person` "eu" por usuário) usa o preview
  `partialIndexes` do Prisma 7; se o preview mudar ou sair, o índice volta para o SQL
  da migration.
- Antes de convidar testadores, é preciso um checklist de LGPD (consentimento,
  exclusão, segurança dos dados).
