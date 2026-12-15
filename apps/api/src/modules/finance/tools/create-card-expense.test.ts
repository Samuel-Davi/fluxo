import { beforeEach, describe, expect, it } from 'vitest'
import { confirmPending, runTool, type AgentDeps } from '../../../core/agent/pending.js'
import { createRegistry } from '../../../core/agent/registry.js'
import { useFinanceApp } from '../../../test/app.js'
import { interpretFinance } from '../domain/commands.js'
import { undoLast } from '../undo/undo.repository.js'
import { createCardExpense } from './create-card-expense.js'

const ctx = useFinanceApp()
const TODAY = '2026-12-14'
const BB = 'Banco do Brasil'

let deps: AgentDeps
let bbId: string
let papaiId: string
beforeEach(async () => {
  deps = {
    prisma: ctx.app.prisma,
    tools: createRegistry([createCardExpense]),
    today: () => Promise.resolve(TODAY),
  }
  bbId = await ctx.me.card(BB, 3, 10)
  await ctx.app.prisma.card.update({ where: { id: bbId }, data: { aliases: ['bb'] } })
  papaiId = await ctx.me.person('Papai')
})

const uber = { card: 'bb', description: 'Uber para casa', amountCents: 1098 }
const call = (args: object) =>
  runTool(deps, ctx.me.user.id, { tool: 'create_card_expense', args }, 'rules')
// O formatador usa espaço sem quebra entre "R$" e o número.
const plain = (text: string) => text.replaceAll(' ', ' ')

async function propose(args: object) {
  const result = await call(args)
  if (result.status !== 'pending') throw new Error(JSON.stringify(result))
  return { id: result.id, summary: plain(result.message) }
}
async function record(args: object) {
  const { id } = await propose(args)
  return confirmPending(deps, ctx.me.user.id, id)
}
async function question(args: object) {
  const result = await call(args)
  if (result.status !== 'clarify') throw new Error(JSON.stringify(result))
  return result
}
const saved = () =>
  ctx.app.prisma.transaction.findFirstOrThrow({
    where: { deletedAt: null },
    include: { installments: { include: { shares: { include: { person: true } } } } },
  })
const owners = async () =>
  (await saved()).installments.flatMap((i) => i.shares.map((s) => s.person.name))

describe('create_card_expense', () => {
  it('resume valor, cartão, data e responsável sem gravar', async () => {
    const { summary } = await propose(uber)

    expect(summary).toBe(
      'Gasto de R$ 10,98 no Banco do Brasil: Uber para casa, hoje, responsável eu. Confirma?',
    )
    expect(await ctx.app.prisma.transaction.count()).toBe(0)
  })

  it('fala as parcelas, a data passada e a outra pessoa', async () => {
    const args = { ...uber, amountCents: 10000, installments: 3, date: '2026-12-05' }

    const { summary } = await propose({ ...args, person: 'papai' })

    expect(summary).toBe(
      'Gasto de R$ 100,00 em 3 vezes no Banco do Brasil: Uber para casa, em 05/12, responsável Papai. Confirma?',
    )
  })

  it('fala o ano quando não é o atual', async () => {
    const { summary } = await propose({ ...uber, date: '2025-12-30' })

    expect(summary).toContain('em 30/12/2025')
  })

  it('confirmar grava o gasto em meu nome, na data de hoje', async () => {
    await expect(record(uber)).resolves.toEqual({ message: 'Gasto lançado.' })

    const expense = await saved()
    expect(expense).toMatchObject({ cardId: bbId, totalCents: 1098, installmentCount: 1 })
    expect(expense.purchaseDate.toISOString()).toBe('2026-12-14T00:00:00.000Z')
    expect(await owners()).toEqual(['Eu'])
  })

  it('confirmar grava as parcelas na pessoa citada', async () => {
    await record({ ...uber, amountCents: 10000, installments: 3, person: 'Papai' })

    const expense = await saved()
    expect(expense.installments.map((i) => i.amountCents).sort()).toEqual([3333, 3333, 3334])
    expect(await owners()).toEqual(['Papai', 'Papai', 'Papai'])
  })

  it('grava a data que foi resumida, mesmo confirmando no dia seguinte', async () => {
    const { id } = await propose(uber)
    deps.today = () => Promise.resolve('2026-12-15')

    await confirmPending(deps, ctx.me.user.id, id)

    expect((await saved()).purchaseDate.toISOString()).toContain('2026-12-14')
  })

  it('desfazer remove o gasto confirmado', async () => {
    await record(uber)

    await undoLast(ctx.app.prisma, ctx.me.user.id)

    expect(await ctx.app.prisma.transaction.count({ where: { deletedAt: null } })).toBe(0)
  })

  it.each([
    ['sem cartão na frase', undefined, 'Em qual cartão?'],
    ['com um cartão desconhecido', 'picpay', 'Não achei o cartão "picpay". Em qual cartão?'],
  ])('pergunta o cartão %s, sem escolher sozinho', async (_, card, message) => {
    const result = await question({ ...uber, card })

    expect(result.message).toBe(message)
    expect(result.options.map((o) => o.label)).toEqual([BB, 'Cartão Fictício'])
    expect(await ctx.app.prisma.pendingAction.count()).toBe(0)
  })

  it('a opção escolhida vira a proposta completa', async () => {
    const [option] = (await question({ ...uber, card: undefined, person: 'papai' })).options

    const { summary } = await propose(option!.args as object)

    expect(summary).toContain('no Banco do Brasil')
    expect(summary).toContain('responsável Papai')
  })

  it('usa o único cartão ativo quando a frase não cita nenhum', async () => {
    await ctx.app.prisma.card.update({
      where: { id: ctx.me.cardId },
      data: { archivedAt: new Date() },
    })

    const { summary } = await propose({ ...uber, card: undefined })

    expect(summary).toContain('no Banco do Brasil')
  })

  it('avisa quando não há cartão cadastrado', async () => {
    await ctx.app.prisma.card.updateMany({ data: { archivedAt: new Date() } })

    const result = await question(uber)

    expect(result).toMatchObject({ message: 'Você ainda não tem cartão cadastrado.', options: [] })
  })

  it('pergunta quem é quando não conhece a pessoa', async () => {
    const result = await question({ ...uber, person: 'Zeca' })

    expect(result.message).toBe('Não achei a pessoa "Zeca". Quem é o responsável?')
    expect(result.options.map((o) => o.label)).toEqual(['Eu', 'Papai'])
    const { summary } = await propose(result.options[0]!.args as object)
    expect(summary).toContain('responsável eu')
  })

  it('pergunta quem é quando o apelido serve a duas pessoas', async () => {
    await ctx.me.person('Juan')
    await ctx.app.prisma.person.updateMany({
      where: { id: { not: papaiId }, name: 'Juan' },
      data: { aliases: ['pai'] },
    })
    await ctx.app.prisma.person.update({ where: { id: papaiId }, data: { aliases: ['pai'] } })

    const result = await question({ ...uber, person: 'pai' })

    expect(result.message).toBe('Qual deles é o responsável?')
    expect(result.options.map((o) => o.label)).toEqual(['Juan', 'Papai'])
  })

  it.each([
    ['valor zero', { amountCents: 0 }],
    ['sem descrição', { description: ' ' }],
    ['data que não existe', { date: '2026-02-30' }],
    ['parcelas demais', { installments: 49 }],
  ])('recusa %s', async (_, args) => {
    await expect(call({ ...uber, ...args })).rejects.toMatchObject({ code: 'INVALID_ARGS' })
  })
})

describe('categoria pelo histórico', () => {
  const classify = async (description: string, name: string) => {
    const userId = ctx.me.user.id
    const category = await ctx.app.prisma.category.create({
      data: { userId, name, kind: 'EXPENSE' },
    })
    await ctx.me.expense({ description, categoryId: category.id })
    return category.id
  }
  const newest = async () =>
    ctx.app.prisma.transaction.findFirstOrThrow({ orderBy: { createdAt: 'desc' } })

  it('sugere a da última compra igual, diz no resumo e grava com ela', async () => {
    const categoryId = await classify('uber para CASA', 'Transporte')

    const { id, summary } = await propose(uber)
    expect(summary).toContain('Uber para casa, categoria Transporte, hoje')
    await confirmPending(deps, ctx.me.user.id, id)

    expect((await newest()).categoryId).toBe(categoryId)
  })

  it('sem histórico, não fala em categoria nem grava uma', async () => {
    await classify('Pizza', 'Comer fora')

    const { id, summary } = await propose(uber)
    expect(summary).not.toContain('categoria')
    await confirmPending(deps, ctx.me.user.id, id)

    expect((await newest()).categoryId).toBeNull()
  })
})

describe('da frase ao gasto', () => {
  it('a frase de referência grava depois de confirmar', async () => {
    const cards = await ctx.app.prisma.card.findMany()
    const people = await ctx.app.prisma.person.findMany()
    const phrase =
      'Jarvis, cadastre um gasto no cartão do Banco do Brasil de Uber para casa, 10,98, hoje, responsável eu.'

    const read = interpretFinance(phrase, { today: TODAY, cards, people })
    if (read.kind !== 'call') throw new Error('não entendeu')
    await record(read.args as object)

    expect(await saved()).toMatchObject({
      cardId: bbId,
      description: 'Uber para casa',
      totalCents: 1098,
    })
    expect(await owners()).toEqual(['Eu'])
  })
})
