// O que as finanças entregam ao assistente: ferramentas, regras e os nomes que a frase pode citar.
import type { Assistant } from '../../core/agent/command.routes.js'
import { createRegistry } from '../../core/agent/registry.js'
import { interpretFinance } from './domain/commands.js'
import { today } from './refs.js'
import { createCardExpense } from './tools/create-card-expense.js'
import { listExpensesTool } from './tools/list-expenses.js'

export const financeAssistant: Assistant = {
  tools: createRegistry([createCardExpense, listExpensesTool]),
  today,
  async context(tx, userId) {
    const active = { where: { userId, archivedAt: null }, select: { name: true, aliases: true } }
    return {
      today: await today(tx, userId),
      cards: await tx.card.findMany(active),
      people: await tx.person.findMany(active),
    }
  },
  interpret: (text, context) => Promise.resolve(interpretFinance(text, context)),
  interpreterName: 'rules',
}
