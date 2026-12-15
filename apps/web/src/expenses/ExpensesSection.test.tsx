import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { card, openApp, people } from '../test/fake-finance.js'

const expense = {
  id: 'e1',
  cardId: 'c1',
  cardName: 'BB',
  description: 'Mercado',
  merchant: null,
  totalCents: 5000,
  purchaseDate: '2026-12-10',
  note: null,
  installmentCount: 2,
  categoryId: null,
  categoryName: null,
  createdAt: '2026-12-10T12:00:00.000Z',
}
const detail = (shares: object[]) => ({
  status: 200,
  body: { ...expense, shares, installments: [] },
})
const list = { status: 200, body: [expense] }
const conflict = {
  status: 409,
  body: { error: { code: 'HAS_SETTLEMENTS', message: 'O gasto já tem quitação.' } },
}

async function fill(user: ReturnType<typeof userEvent.setup>, amount = '10,98') {
  await user.type(await screen.findByLabelText('Descrição'), 'Uber para casa')
  await user.type(screen.getByLabelText('Valor (R$)'), amount)
}
const splitBy = (user: ReturnType<typeof userEvent.setup>, label: string) =>
  user.click(screen.getByRole('radio', { name: label }))
const LABELS: Record<string, string> = {
  amounts: 'Valor por pessoa',
  percent: 'Percentual',
  rest: 'Resto para mim',
}
const save = () => screen.getByRole('button', { name: 'Salvar' })

afterEach(() => vi.unstubAllGlobals())

describe('gastos', () => {
  it('mostra os gastos existentes com o número de parcelas', async () => {
    openApp('/gastos', { 'GET /api/expenses': list })
    expect(await screen.findByText('Mercado')).toBeDefined()
    expect(screen.getByRole('listitem').textContent).toContain('2x')
  })

  it('tocar num gasto mostra a compra, e a falha deixa tentar de novo', async () => {
    let fail = true
    openApp('/gastos', {
      'GET /api/expenses': list,
      'GET /api/expenses/e1': () =>
        Promise.resolve(
          fail
            ? { status: 500, body: { error: { code: 'X', message: 'Falhou.' } } }
            : detail([{ personId: 'p2', personName: 'Ana', amountCents: 5000 }]),
        ),
    })
    const user = userEvent.setup()
    await user.click(await screen.findByText('Mercado'))
    expect((await screen.findByRole('alert')).textContent).toBe('Falhou.')
    fail = false
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Ana')).toBeDefined()
    expect(screen.getByText('Sem categoria')).toBeDefined()
  })

  it('editar fecha o detalhe aberto, que teria o dado antigo', async () => {
    openApp('/gastos', {
      'GET /api/expenses': list,
      'GET /api/expenses/e1': detail([{ personId: 'p1', personName: 'Eu', amountCents: 5000 }]),
      'PATCH /api/expenses/e1': { status: 200, body: {} },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByText('Mercado'))
    await screen.findByText('Divisão da compra')
    await user.click(screen.getByRole('button', { name: 'Editar' }))
    await user.click(await screen.findByRole('button', { name: 'Salvar' }))
    await screen.findByText('Gasto alterado.')
    expect(screen.queryByText('Divisão da compra')).toBeNull()
  })

  it('na linha do tempo, cada dia aparece uma vez', async () => {
    const at = (id: string, purchaseDate: string) => ({ ...expense, id, purchaseDate })
    openApp('/gastos', {
      'GET /api/expenses': {
        status: 200,
        body: [at('a', '2026-12-10'), at('b', '2026-12-10'), at('c', '2026-11-02')],
      },
    })
    const items = await screen.findAllByRole('listitem')
    expect(items.map((li) => li.querySelector('.day')?.textContent)).toEqual(['10dez', '', '02nov'])
    expect(items[1]!.textContent).toContain('10/12/2026')
  })

  const page = (from: number, size: number) => ({
    status: 200,
    body: Array.from({ length: size }, (_, i) => ({
      ...expense,
      id: `n${from + i}`,
      description: `Gasto ${from + i}`,
    })),
  })
  const more = () => screen.findByRole('button', { name: 'Ver mais' })

  it('Ver mais traz os próximos 50 e some quando acabam', async () => {
    openApp('/gastos', {
      'GET /api/expenses': page(0, 50),
      'GET /api/expenses?offset=50': page(50, 3),
    })
    await userEvent.setup().click(await more())
    expect(await screen.findByText('Gasto 52')).toBeDefined()
    expect(screen.getAllByRole('listitem')).toHaveLength(53)
    expect(screen.queryByRole('button', { name: 'Ver mais' })).toBeNull()
  })

  it('busca por texto e cartão em todos os gastos, com Ver mais, e limpa', async () => {
    const found = (id: string) => ({ ...expense, id, description: `Feira ${id}` })
    const { calls } = openApp('/gastos', {
      'GET /api/expenses': list,
      'GET /api/expenses?q=feira': { status: 200, body: [found('f1')] },
      'GET /api/expenses?q=feira&cardId=c1': {
        status: 200,
        body: Array.from({ length: 50 }, (_, i) => found(`g${i}`)),
      },
      'GET /api/expenses?q=feira&cardId=c1&offset=50': { status: 200, body: [found('h1')] },
    })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Buscar'), 'feira')
    expect(await screen.findByText('Feira f1')).toBeDefined()
    expect(screen.queryByText('Mercado')).toBeNull()
    expect(calls.filter((path) => path.startsWith('/api/expenses?'))).toHaveLength(1)

    await user.selectOptions(screen.getByLabelText('Cartão'), 'c1')
    await user.click(await more())
    expect(await screen.findByText('Feira h1')).toBeDefined()

    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(await screen.findByText('Mercado')).toBeDefined()
    expect(screen.getByLabelText<HTMLInputElement>('Buscar').value).toBe('')
  })

  it('sem resultado ou com falha, os campos da busca continuam na tela', async () => {
    let fail = false
    openApp('/gastos', {
      'GET /api/expenses': list,
      'GET /api/expenses?from=2026-01-01': () =>
        Promise.resolve(
          fail
            ? { status: 500, body: { error: { code: 'X', message: 'Erro interno.' } } }
            : { status: 200, body: [] },
        ),
      'GET /api/expenses?from=2026-01-01&cardId=c1': { status: 200, body: [] },
    })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('De'), '2026-01-01')
    expect(await screen.findByText('Nenhum gasto encontrado.')).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    await screen.findByText('Mercado')
    fail = true
    await user.type(screen.getByLabelText('De'), '2026-01-01')
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeDefined()
    expect(screen.getByLabelText('Buscar')).toBeDefined()
  })

  it('se o Ver mais falha, a lista continua na tela e dá para tentar de novo', async () => {
    let fail = true
    openApp('/gastos', {
      'GET /api/expenses': page(0, 50),
      'GET /api/expenses?offset=50': () =>
        Promise.resolve(
          fail
            ? { status: 500, body: { error: { code: 'X', message: 'Erro interno.' } } }
            : page(50, 1),
        ),
    })
    const user = userEvent.setup()
    await user.click(await more())
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' })
    expect(screen.getAllByRole('listitem')).toHaveLength(50)
    fail = false
    await user.click(retry)
    expect(await screen.findByText('Gasto 50')).toBeDefined()
  })

  it('remover um gasto depois do Ver mais mantém as páginas abertas', async () => {
    vi.stubGlobal('confirm', () => true)
    let removed = false
    openApp('/gastos', {
      'GET /api/expenses': page(0, 50),
      'GET /api/expenses?offset=50': () => Promise.resolve(page(50, removed ? 1 : 2)),
      'DELETE /api/expenses/n51': () => {
        removed = true
        return Promise.resolve({ status: 204 })
      },
    })
    const user = userEvent.setup()
    await user.click(await more())
    const item = (await screen.findByText('Gasto 51')).closest('li')!
    await user.click(within(item).getByRole('button', { name: 'Remover' }))
    await waitFor(() => expect(screen.queryByText('Gasto 51')).toBeNull())
    expect(screen.getByText('Gasto 50')).toBeDefined()
  })

  it('lista vazia e falha ao carregar têm mensagem própria', async () => {
    openApp('/gastos', {})
    expect(await screen.findByText('Nenhum gasto ainda.')).toBeDefined()
  })

  it('erro ao carregar permite tentar de novo', async () => {
    let fail = true
    openApp('/gastos', {
      'GET /api/expenses': () =>
        Promise.resolve(
          fail ? { status: 500, body: { error: { code: 'X', message: 'Erro interno.' } } } : list,
        ),
    })
    const user = userEvent.setup()
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' })
    fail = false
    await user.click(retry)
    expect(await screen.findByText('Mercado')).toBeDefined()
  })

  it('dois cliques rápidos em Salvar fazem um só POST, só "Eu" sem split', async () => {
    let finish = () => {}
    const { writes } = openApp('/gasto', {
      'POST /api/expenses': () =>
        new Promise((done) => {
          finish = () => done({ status: 201, body: expense })
        }),
    })
    const user = userEvent.setup()
    await fill(user)
    const button = save()

    await user.dblClick(button)
    expect((button as HTMLButtonElement).disabled).toBe(true)
    finish()

    expect(await screen.findByRole('button', { name: 'Desfazer' })).toBeDefined()
    expect(writes).toHaveLength(1)
    expect(writes[0]?.body).toMatchObject({ cardId: 'c1', totalCents: 1098, installmentCount: 1 })
    expect(writes[0]?.body).not.toHaveProperty('split')
  })

  it('os botões de parcelas respeitam o mínimo de 1', async () => {
    openApp('/gasto', {})
    const user = userEvent.setup()
    const count = await screen.findByLabelText<HTMLInputElement>('Parcelas')
    await user.click(screen.getByRole('button', { name: 'Menos parcelas' }))
    expect(count.value).toBe('1')
    await user.click(screen.getByRole('button', { name: 'Mais parcelas' }))
    expect(count.value).toBe('2')
  })

  it('o cadastro novo não oferece cartão nem pessoa arquivados', async () => {
    const old = '2026-01-01T00:00:00.000Z'
    openApp('/gasto', {
      'GET /api/cards?includeArchived=true': {
        status: 200,
        body: [card, { ...card, id: 'c9', name: 'Antigo', archivedAt: old }],
      },
      'GET /api/people?includeArchived=true': {
        status: 200,
        body: [...people, { ...people[1], id: 'p3', name: 'Bia', archivedAt: old }],
      },
    })
    const user = userEvent.setup()
    await screen.findByLabelText('Cartão')
    await splitBy(user, 'Partes iguais')
    expect(screen.queryByRole('option', { name: 'Antigo' })).toBeNull()
    expect(screen.queryByLabelText('Bia')).toBeNull()
  })

  it('salvar leva aos Gastos com Desfazer, que não reaparece depois', async () => {
    openApp('/gasto', {
      'POST /api/expenses': { status: 201, body: expense },
      'GET /api/expenses': list,
    })
    const user = userEvent.setup()
    await fill(user)
    await user.click(save())

    expect(await screen.findByText('Gasto salvo.')).toBeDefined()
    expect(await screen.findByText('Mercado')).toBeDefined()
    const tabs = within(screen.getByRole('navigation', { name: 'Principal' }))
    await user.click(tabs.getByRole('link', { name: 'Faturas' }))
    await screen.findByText('Nenhuma fatura ainda.')
    await user.click(tabs.getByRole('link', { name: 'Extrato' }))
    await screen.findByText('Mercado')
    expect(screen.queryByText('Gasto salvo.')).toBeNull()
  })

  it('parcelas e divisão igual vão no POST', async () => {
    const { writes } = openApp('/gasto', { 'POST /api/expenses': { status: 201, body: expense } })
    const user = userEvent.setup()
    await fill(user, '100')
    await user.clear(screen.getByLabelText('Parcelas'))
    await user.type(screen.getByLabelText('Parcelas'), '3')
    await splitBy(user, 'Partes iguais')
    await user.click(screen.getByLabelText('Ana'))
    await user.click(save())

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.body).toMatchObject({
      installmentCount: 3,
      split: { mode: 'equal', personIds: ['p1', 'p2'] },
    })
  })

  it.each([
    [
      'amounts',
      { Eu: '6,00', Ana: '4,00' },
      {
        mode: 'amounts',
        entries: [
          { personId: 'p1', amountCents: 600 },
          { personId: 'p2', amountCents: 400 },
        ],
      },
    ],
    [
      'percent',
      { Eu: '66,67', Ana: '33,33' },
      {
        mode: 'percent',
        entries: [
          { personId: 'p1', basisPoints: 6667 },
          { personId: 'p2', basisPoints: 3333 },
        ],
      },
    ],
    [
      'rest',
      { Ana: '4' },
      { mode: 'rest', restPersonId: 'p1', entries: [{ personId: 'p2', amountCents: 400 }] },
    ],
  ])('divisão %s monta o split em centavos', async (mode, typed, split) => {
    const { writes } = openApp('/gasto', { 'POST /api/expenses': { status: 201, body: expense } })
    const user = userEvent.setup()
    await fill(user, '10')
    await splitBy(user, LABELS[mode]!)
    for (const [name, text] of Object.entries(typed)) {
      await user.type(screen.getByLabelText(new RegExp(`^${name} \\(`)), text)
    }
    await user.click(save())

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.body).toMatchObject({ split })
  })

  it('erro da API mantém o que foi digitado e mostra a mensagem', async () => {
    openApp('/gasto', {
      'POST /api/expenses': {
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'Cartão não encontrado.' } },
      },
    })
    const user = userEvent.setup()
    await fill(user)
    await user.click(save())

    expect((await screen.findByRole('alert')).textContent).toBe('Cartão não encontrado.')
    expect(screen.getByLabelText<HTMLInputElement>('Descrição').value).toBe('Uber para casa')
    expect(screen.getByLabelText<HTMLInputElement>('Valor (R$)').value).toBe('10,98')
  })

  it('valor inválido não chama a API', async () => {
    const { writes } = openApp('/gasto', {})
    const user = userEvent.setup()
    await fill(user, 'abc')
    await user.click(save())

    expect((await screen.findByRole('alert')).textContent).toContain('valor')
    expect(writes).toHaveLength(0)
  })

  it('editar preenche a divisão atual e manda PATCH', async () => {
    const { writes } = openApp('/gastos', {
      'GET /api/expenses': list,
      'GET /api/expenses/e1': detail([
        { personId: 'p1', personName: 'Eu', amountCents: 3000 },
        { personId: 'p2', personName: 'Ana', amountCents: 2000 },
      ]),
      'PATCH /api/expenses/e1': { status: 200, body: expense },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar' }))
    const item = within(screen.getByRole('listitem'))
    const amount = await item.findByLabelText<HTMLInputElement>('Valor (R$)')
    expect(amount.value).toBe('50,00')
    expect(item.getByLabelText<HTMLInputElement>('Ana (R$)').value).toBe('20,00')

    await user.clear(item.getByLabelText('Descrição'))
    await user.type(item.getByLabelText('Descrição'), 'Feira')
    await user.click(item.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({
      method: 'PATCH',
      body: {
        description: 'Feira',
        totalCents: 5000,
        installmentCount: 2,
        split: {
          mode: 'amounts',
          entries: [
            { personId: 'p1', amountCents: 3000 },
            { personId: 'p2', amountCents: 2000 },
          ],
        },
      },
    })
  })

  it('remover pede confirmação e desfazer não manda corpo nem content-type', async () => {
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.stubGlobal('confirm', confirm)
    const { writes } = openApp('/gastos', {
      'GET /api/expenses': list,
      'DELETE /api/expenses/e1': { status: 204 },
      'POST /api/undo': { status: 200, body: { undone: true } },
    })
    const user = userEvent.setup()
    const remove = await screen.findByRole('button', { name: 'Remover' })

    await user.click(remove)
    expect(writes).toHaveLength(0)
    await user.click(remove)
    await user.click(await screen.findByRole('button', { name: 'Desfazer' }))

    expect((await screen.findByText('Desfeito.')).textContent).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
    expect(writes.map((w) => [w.method, w.path, w.body])).toEqual([
      ['DELETE', '/api/expenses/e1', undefined],
      ['POST', '/api/undo', undefined],
    ])
    expect(new Headers(writes[1]?.headers as HeadersInit).has('content-type')).toBe(false)
  })

  it('gasto com quitação: remover mostra a mensagem da API', async () => {
    vi.stubGlobal('confirm', () => true)
    openApp('/gastos', { 'GET /api/expenses': list, 'DELETE /api/expenses/e1': conflict })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Remover' }))

    expect((await screen.findByRole('alert')).textContent).toBe('O gasto já tem quitação.')
  })

  it('reabrir Editar não usa o detalhe antigo', async () => {
    const both = [
      { personId: 'p1', personName: 'Eu', amountCents: 3000 },
      { personId: 'p2', personName: 'Ana', amountCents: 2000 },
    ]
    let first = true
    let finish = () => {}
    openApp('/gastos', {
      'GET /api/expenses': list,
      'GET /api/expenses/e1': () => {
        if (first) {
          first = false
          return Promise.resolve(detail([{ ...both[0]!, amountCents: 5000 }]))
        }
        return new Promise((done) => {
          finish = () => done(detail(both))
        })
      },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar' }))
    const item = within(screen.getByRole('listitem'))
    await user.click(await item.findByRole('button', { name: 'Cancelar' }))
    await user.click(item.getByRole('button', { name: 'Editar' }))

    expect(item.queryByRole('button', { name: 'Salvar' })).toBeNull()
    finish()
    expect((await item.findByLabelText<HTMLInputElement>('Ana (R$)')).value).toBe('20,00')
  })

  it('editar mantém cartão e pessoa arquivados que já estão no gasto', async () => {
    const old = '2026-01-01T00:00:00.000Z'
    openApp('/gastos', {
      'GET /api/expenses': { status: 200, body: [{ ...expense, cardId: 'c9' }] },
      'GET /api/cards?includeArchived=true': {
        status: 200,
        body: [card, { ...card, id: 'c9', name: 'Antigo', archivedAt: old }],
      },
      'GET /api/people?includeArchived=true': {
        status: 200,
        body: [
          ...people,
          { ...people[1], id: 'p3', name: 'Bia', archivedAt: old },
          { ...people[1], id: 'p4', name: 'Caio', archivedAt: old },
        ],
      },
      'GET /api/expenses/e1': {
        status: 200,
        body: {
          ...expense,
          cardId: 'c9',
          installments: [],
          shares: [{ personId: 'p3', personName: 'Bia', amountCents: 5000 }],
        },
      },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar' }))
    const item = within(screen.getByRole('listitem'))

    expect((await item.findByLabelText<HTMLSelectElement>('Cartão')).value).toBe('c9')
    expect(item.getByLabelText<HTMLInputElement>('Bia (R$)').value).toBe('50,00')
    expect(item.queryByLabelText('Caio (R$)')).toBeNull()
  })

  it.each([
    ['amounts', { Eu: '10', Ana: '0' }, { entries: [{ personId: 'p1', amountCents: 1000 }] }],
    ['percent', { Eu: '100', Ana: '0,00' }, { entries: [{ personId: 'p1', basisPoints: 10000 }] }],
  ])('divisão %s: digitar 0 deixa a pessoa de fora', async (mode, typed, split) => {
    const { writes } = openApp('/gasto', { 'POST /api/expenses': { status: 201, body: expense } })
    const user = userEvent.setup()
    await fill(user, '10')
    await splitBy(user, LABELS[mode]!)
    for (const [name, text] of Object.entries(typed)) {
      await user.type(screen.getByLabelText(new RegExp(`^${name} \\(`)), text)
    }
    await user.click(save())

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.body).toMatchObject({ split: { mode, ...split } })
  })
})
