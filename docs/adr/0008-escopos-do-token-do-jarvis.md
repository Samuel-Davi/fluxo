# 0008. Escopos do token do Jarvis

- Status: Aceita (substitui a parte "Token do Jarvis" do 0004)
- Data: 2026-12-02

## Contexto

O ADR 0004 criou um token de longa duração para o `jarvis-claps`, com escopos
mínimos (leitura, registrar gasto, tarefas) e proibido de excluir dados. Agora o
`jarvis-claps` deve consultar, adicionar, alterar e remover gastos e entradas por
voz (ADR 0007). O enum atual é `READ`, `CREATE_EXPENSE`, `TASKS`.

## Decisão

- Escopos: `READ`, `CREATE_EXPENSE`, `UPDATE_EXPENSE`, `DELETE_EXPENSE`, `TASKS`.
  "Expense" cobre gastos e entradas.
- `DELETE_EXPENSE` só faz soft delete (`deletedAt`), reversível pelo "desfaz" e
  registrado no `AuditLog`.
- Toda escrita pelo token passa por `PendingAction` e confirmação.
- O token continua sem acesso a conta, senha, sessões, outros tokens e exclusão
  definitiva.
- Cartões e pessoas: só leitura pelo token; mudanças pela tela.
- Guardado só como hash, mostrado uma vez, revogável (como no 0004).

## Alternativas consideradas

- Manter o token sem alterar e excluir: o pedido de controle completo por voz
  ficaria pela metade.
- Um escopo único de escrita: mais simples, mas um token vazado poderia apagar
  sem que o dono tenha escolhido isso.

## Consequências

- Migration do enum `ApiTokenScope` na fase de integração com o `jarvis-claps`.
- Quem tiver o token pode propor e confirmar; as proteções são escopo, soft
  delete, `AuditLog`, desfazer e revogação.
- Testes de autorização por escopo em cada ferramenta.
