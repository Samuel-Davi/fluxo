import { createExpenseInput } from '@fluxo/shared'
import { z } from 'zod'
import type { ToolOption, WriteTool } from '../../../core/agent/registry.js'
import { categorySuggestions } from '../catalog/catalog.repository.js'
import { descriptionKey } from '../domain/classification.js'
import { matchName, resolveCard } from '../domain/match.js'
import { createExpenseIn } from '../transactions/expenses.repository.js'
import type { Tx } from '../write.js'

const NAME = 'create_card_expense'
const { shape } = createExpenseInput

// Cartão e pessoa chegam por nome ou apelido, nunca por id.
const args = z.object({
  card: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .optional()
    .describe('Nome ou apelido do cartão; omita se não mencionado'),
  description: shape.description.describe('Descrição curta do gasto (ex.: Uber para casa, Pizza)'),
  amountCents: shape.totalCents.describe(
    'Valor TOTAL da compra em centavos inteiros, não da parcela (ex.: R$ 54 = 5400; R$ 10,98 = 1098)',
  ),
  date: shape.purchaseDate.describe(
    'Data da compra em YYYY-MM-DD; omita se for hoje ou não mencionada',
  ),
  person: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .optional()
    .describe(
      'Nome ou apelido do responsável pelo gasto; omita se for o próprio usuário ou não mencionado',
    ),
  installments: shape.installmentCount
    .removeDefault()
    .optional()
    .describe('Número de parcelas de 1 a 48; omita ou use 1 para compra à vista'),
})
type Args = z.infer<typeof args>

type Payload = {
  cardId: string
  description: string
  totalCents: number
  purchaseDate: string
  installmentCount: number
  personId?: string // sem pessoa: "Eu"
  categoryId?: string
}

type Question = { question: string; options: ToolOption[] }

const SELF = ['eu', 'mim']
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

const options = (input: Args, field: 'card' | 'person', values: string[]): ToolOption[] =>
  values.map((value) => ({
    label: value === 'eu' ? 'Eu' : value,
    tool: NAME,
    args: { ...input, [field]: value },
  }))

async function findCard(
  tx: Tx,
  userId: string,
  input: Args,
): Promise<{ card: { id: string; name: string } } | Question> {
  const cards = await tx.card.findMany({
    where: { userId, archivedAt: null },
    orderBy: { name: 'asc' },
  })
  const found = resolveCard(input.card, cards)
  if (found.kind === 'one') return { card: found.item }

  if (cards.length === 0) {
    return { question: 'Você ainda não tem cartão cadastrado.', options: [] }
  }
  const choices = found.kind === 'many' ? found.items : cards
  const unknown = found.kind === 'none' ? `Não achei o cartão "${input.card}". ` : ''
  return {
    question: `${unknown}Em qual cartão?`,
    options: options(
      input,
      'card',
      choices.map((c) => c.name),
    ),
  }
}

async function findPerson(
  tx: Tx,
  userId: string,
  input: Args,
): Promise<{ name: string; personId?: string } | Question> {
  const { person } = input
  // Sem pessoa, o gasto é meu: o "Eu" é resolvido (ou criado) só na gravação.
  if (person === undefined || SELF.includes(person.toLowerCase())) return { name: 'eu' }

  const people = await tx.person.findMany({
    where: { userId, archivedAt: null },
    orderBy: { name: 'asc' },
  })
  const found = matchName(person, people)
  if (found.kind === 'one') {
    const { id, name, isSelf } = found.item
    return isSelf ? { name: 'eu' } : { name, personId: id }
  }

  const names =
    found.kind === 'many'
      ? found.items.map((p) => p.name)
      : ['eu', ...people.filter((p) => !p.isSelf).map((p) => p.name)]
  const question =
    found.kind === 'many'
      ? 'Qual deles é o responsável?'
      : `Não achei a pessoa "${person}". Quem é o responsável?`
  return { question, options: options(input, 'person', names) }
}

/** A categoria da última compra com a mesma descrição, como o formulário sugere. */
async function suggestCategory(tx: Tx, userId: string, description: string) {
  const key = descriptionKey(description)
  const id = (await categorySuggestions(tx, userId)).find((s) => s.key === key)?.categoryId
  return id ? tx.category.findFirst({ where: { id, userId } }) : null
}

function spokenDate(date: string, today: string) {
  if (date === today) return 'hoje'
  const [year, month, day] = date.split('-')
  return year === today.slice(0, 4) ? `em ${day}/${month}` : `em ${day}/${month}/${year}`
}

export const createCardExpense: WriteTool<Args, Payload> = {
  kind: 'write',
  name: NAME,
  description: 'Lança um gasto no cartão de crédito',
  input: args,

  async propose({ tx, userId, today }, input) {
    const card = await findCard(tx, userId, input)
    if ('question' in card) return card
    const person = await findPerson(tx, userId, input)
    if ('question' in person) return person

    const category = await suggestCategory(tx, userId, input.description)

    // A data vai resolvida: confirmar depois da meia-noite não muda o dia do gasto.
    const purchaseDate = input.date ?? today
    const installmentCount = input.installments ?? 1
    const parts = installmentCount > 1 ? ` em ${installmentCount} vezes` : ''

    return {
      payload: {
        cardId: card.card.id,
        description: input.description,
        totalCents: input.amountCents,
        purchaseDate,
        installmentCount,
        ...(person.personId && { personId: person.personId }),
        ...(category && { categoryId: category.id }),
      },
      summary:
        `Gasto de ${money.format(input.amountCents / 100)}${parts} no ${card.card.name}: ` +
        `${input.description}, ${category ? `categoria ${category.name}, ` : ''}` +
        `${spokenDate(purchaseDate, today)}, ` +
        `responsável ${person.name}. Confirma?`,
    }
  },

  async execute({ tx, userId }, { personId, ...payload }) {
    const data = createExpenseInput.parse({
      ...payload,
      ...(personId && { split: { mode: 'equal', personIds: [personId] } }),
    })
    await createExpenseIn(tx, userId, data)
    return 'Gasto lançado.'
  },
}
