// O que as finanças entregam ao assistente: ferramentas, regras e os nomes que a frase pode citar.
import type { Assistant } from '../../core/agent/command.routes.js'
import { createRegistry } from '../../core/agent/registry.js'
import { interpretFinance } from './domain/commands.js'
import { launchDue } from './recurring/recurring.repository.js'
import { today } from './refs.js'
import { createCardExpense } from './tools/create-card-expense.js'
import { invoiceSummary } from './tools/invoice-summary.js'
import { listExpensesTool } from './tools/list-expenses.js'
import { settleShareTool } from './tools/settle-share.js'
import { simulatePurchaseTool } from './tools/simulate-purchase.js'
import { undoLastTool } from './tools/undo-last.js'
import { whoOwesTool } from './tools/who-owes.js'

export const financeAssistant: Assistant = {
  tools: createRegistry([
    createCardExpense,
    listExpensesTool,
    invoiceSummary,
    settleShareTool,
    undoLastTool,
    simulatePurchaseTool,
    whoOwesTool,
  ]),
  today,
  // Sem job agendado: o gasto constante que venceu é lançado antes de o assistente responder.
  refresh: launchDue,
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
