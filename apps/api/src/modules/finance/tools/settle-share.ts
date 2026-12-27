import { centsField, settlementDestination, type SettlementDestination } from '@fluxo/shared'
import { z } from 'zod'
import type { ToolOption, WriteTool } from '../../../core/agent/registry.js'
import { matchName } from '../domain/match.js'
import { spreadPayment, type Payment } from '../domain/settle.js'
import { listInvoices } from '../invoices/invoices.repository.js'
import { debtsOf, settlePayments } from '../invoices/settle-person.repository.js'
import { currentInvoices } from '../reports/current-invoices.js'
import { defaultFloatBox } from '../savings/parts.repository.js'
import type { Tx } from '../write.js'

const NAME = 'settle_share'

const args = z.object({
  person: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .describe('Nome ou apelido da pessoa que pagou o que devia'),
  amountCents: centsField
    .optional()
    .describe(
      'Valor em centavos inteiros que a pessoa pagou (ex.: R$ 50 = 5000); omita para quitar tudo o que ela deve nas faturas atuais',
    ),
  card: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .optional()
    .describe('Nome ou apelido do cartão; omita para considerar todos os cartões'),
  destination: settlementDestination
    .optional()
    .describe(
      'Destino do valor pago: FLOAT (guardar no float/caixinha da fatura), ADVANCE (adiantar a fatura) ou NONE (apenas quitar sem mover dinheiro); omita se não mencionado',
    ),
})
type Args = z.infer<typeof args>

type Payload = { payments: Payment[]; destination: SettlementDestination }
type Question = { question: string; options: ToolOption[] }

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brl = (cents: number) => money.format(cents / 100)

const options = (input: Args, field: 'person' | 'card', names: string[]): ToolOption[] =>
  names.map((name) => ({ label: name, tool: NAME, args: { ...input, [field]: name } }))

async function findPerson(
  tx: Tx,
  userId: string,
  input: Args,
): Promise<{ id: string; name: string } | Question> {
  // "Eu" não entra: ninguém paga a si mesmo.
  const people = await tx.person.findMany({
    where: { userId, isSelf: false },
    orderBy: { name: 'asc' },
  })
  const found = matchName(input.person, people)
  if (found.kind === 'one') return found.item

  const choices = found.kind === 'many' ? found.items : people.filter((p) => !p.archivedAt)
  const question =
    found.kind === 'many'
      ? 'Qual deles pagou?'
      : `Não achei a pessoa "${input.person}". Quem pagou?`
  return {
    question,
    options: options(
      input,
      'person',
      choices.map((p) => p.name),
    ),
  }
}

async function findCard(
  tx: Tx,
  userId: string,
  input: Args,
): Promise<{ card?: { id: string; name: string } } | Question> {
  if (!input.card) return {}
  const cards = await tx.card.findMany({
    where: { userId, archivedAt: null },
    orderBy: { name: 'asc' },
  })
  const found = matchName(input.card, cards)
  if (found.kind === 'one') return { card: found.item }

  const choices = found.kind === 'many' ? found.items : cards
  const unknown = found.kind === 'none' ? `Não achei o cartão "${input.card}". ` : ''
  return {
    question: `${unknown}De qual cartão?`,
    options: options(
      input,
      'card',
      choices.map((c) => c.name),
    ),
  }
}

/** Em que caixinha o float de cada fatura vai ficar: a da parte que já existe, senão a padrão. */
async function floatBoxNames(tx: Tx, userId: string, payments: Payment[], defaultId: string) {
  const shares = await tx.share.findMany({
    where: { id: { in: payments.map((payment) => payment.shareId) } },
    select: {
      installment: {
        select: {
          invoice: {
            select: {
              paidAt: true,
              floatPart: {
                select: {
                  archivedAt: true,
                  box: {
                    select: { name: true, archivedAt: true, account: { select: { name: true } } },
                  },
                },
              },
            },
          },
        },
      },
    },
  })
  const names = new Set<string>()
  let usesDefault = false
  for (const { installment } of shares) {
    const invoice = installment.invoice
    // Fatura paga (ou sem fatura) não guarda float: não entra na frase.
    if (!invoice || invoice.paidAt) continue
    const part = invoice.floatPart
    if (part && !part.archivedAt && !part.box.archivedAt) {
      names.add(part.box.account?.name ?? part.box.name)
    } else usesDefault = true
  }
  if (usesDefault) {
    const box = await tx.savingsBox.findFirstOrThrow({
      where: { id: defaultId, userId },
      include: { account: { select: { name: true } } },
    })
    names.add(box.account?.name ?? box.name)
  }
  return [...names].join(' e ')
}

export const settleShareTool: WriteTool<Args, Payload> = {
  kind: 'write',
  name: NAME,
  description: 'Registra que uma pessoa pagou o que devia nas faturas atuais',
  input: args,

  async propose({ tx, userId, today }, input) {
    const person = await findPerson(tx, userId, input)
    if ('question' in person) return person
    const chosen = await findCard(tx, userId, input)
    if ('question' in chosen) return chosen

    const current = currentInvoices(await listInvoices(tx, userId, chosen.card?.id), today)
    const invoiceIds = current.map((invoice) => invoice.id)
    const debts = await debtsOf(tx, userId, person.id, invoiceIds)
    const owed = debts.reduce((total, debt) => total + debt.missingCents, 0)
    const where = chosen.card ? ` no ${chosen.card.name}` : ''
    if (owed === 0) {
      return { question: `${person.name} não deve nada nas faturas atuais${where}.`, options: [] }
    }
    const amount = input.amountCents ?? owed
    if (amount > owed) {
      return {
        question: `${person.name} deve ${brl(owed)} nas faturas atuais${where}, menos que ${brl(amount)}.`,
        options: [
          { label: `Quitar ${brl(owed)}`, tool: NAME, args: { ...input, amountCents: owed } },
        ],
      }
    }

    const fallback = await defaultFloatBox(tx, userId)
    const destination = input.destination ?? (fallback ? 'FLOAT' : 'NONE')
    if (destination === 'FLOAT' && !fallback) {
      return { question: 'Não há caixinha para guardar o float. Crie uma antes.', options: [] }
    }

    const payments = spreadPayment(debts, amount)
    const count = payments.length === 1 ? '1 compra' : `${payments.length} compras`
    const left =
      owed === amount ? 'Não fica nada em aberto.' : `Ficam faltando ${brl(owed - amount)}.`
    const names = fallback ? await floatBoxNames(tx, userId, payments, fallback.id) : ''
    const goes = {
      FLOAT: names ? ` Guardar no float da fatura (caixinha ${names}).` : '',
      ADVANCE: ' Adiantar a fatura.',
      NONE: '',
    }[destination]
    return {
      payload: { payments, destination },
      summary:
        `Registrar ${brl(amount)} pagos por ${person.name}${where}, em ${count}. ` +
        `${left}${goes} Confirma?`,
    }
  },

  async execute({ tx, userId }, { payments, destination }) {
    await settlePayments(tx, userId, payments, { destination })
    return 'Quitação registrada.'
  },
}
