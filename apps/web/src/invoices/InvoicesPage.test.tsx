import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openApp } from '../test/fake-finance.js'

const invoice = (id: string, dueDate: string, cardId = 'c1', cardName = 'BB') => ({
  id,
  cardId,
  cardName,
  closingDate: '2026-12-03',
  dueDate,
  totalCents: 3000,
  paidCents: 500,
  missingCents: 2500,
  savedCents: 500,
  advancedCents: 0,
  toSaveCents: 2500,
  surplusCents: 0,
  paidOn: null,
  yieldCents: null,
})
const list = {
  status: 200,
  body: [invoice('old', '2020-01-10'), invoice('n1', '2020-02-02', 'c2', 'Nubank')],
}
const share = {
  id: 's2',
  personId: 'p2',
  personName: 'Ana',
  isSelf: false,
  amountCents: 1500,
  paidCents: 500,
  missingCents: 1000,
  settlements: [{ id: 'q1', amountCents: 500, paidOn: '2020-01-05' }],
}
const detail = (id: string) => ({
  status: 200,
  body: {
    ...invoice(id, '2020-01-10'),
    floatPart: null,
    advances: [],
    people: [
      { personId: 'p2', personName: 'Ana', totalCents: 1500, paidCents: 500, missingCents: 1000 },
    ],
    items: [
      {
        installmentId: 'i1',
        expenseId: 'e1',
        description: 'Geladeira',
        merchant: null,
        purchaseDate: '2019-12-20',
        number: 1,
        installmentCount: 3,
        amountCents: 3000,
        shares: [share],
      },
    ],
  },
})
const routes = {
  'GET /api/invoices': list,
  'GET /api/invoices/old': detail('old'),
  'GET /api/invoices/n1': detail('n1'),
  'GET /api/invoices/old?personId=p2': detail('old'),
  'GET /api/invoices/n1?personId=p2': detail('n1'),
}

const picker = () => screen.findByRole('group', { name: 'Fatura' })
const expenseItem = () => screen.getByText('Geladeira').closest('li')! // o gasto, não a quitação
const chosen = async () =>
  within(await picker()).getByRole('button', { pressed: true }).textContent ?? ''

afterEach(() => vi.unstubAllGlobals())

describe('faturas', () => {
  it('mostra total, pago, falta e os itens', async () => {
    openApp('/faturas', routes)
    expect(await screen.findByText('Geladeira')).toBeDefined()
    const totals = screen.getByRole('group', { name: 'Resumo' }).textContent ?? ''
    expect(totals).toContain('30,00')
    expect(totals).toContain('5,00')
    expect(totals).toContain('25,00')
    expect(expenseItem().textContent).toContain('1/3')
  })

  it('com ?fatura= no endereço, abre aquela fatura', async () => {
    const { calls } = openApp('/faturas?fatura=n1', routes)
    await waitFor(() => expect(calls).toContain('/api/invoices/n1'))
    expect(await chosen()).toContain('Nubank')
    expect(screen.getByText('Fevereiro de 2020')).toBeDefined()
  })

  it('vindo de uma dívida, já abre a fatura e filtra o responsável', async () => {
    const { calls } = openApp('/faturas?fatura=n1&responsavel=p2', routes)
    await waitFor(() => expect(calls).toContain('/api/invoices/n1?personId=p2'))
    expect(await chosen()).toContain('Nubank')
    expect(screen.getByLabelText<HTMLSelectElement>('Responsável').value).toBe('p2')
  })

  it('sem faturas, avisa', async () => {
    openApp('/faturas', {})
    expect(await screen.findByText('Nenhuma fatura ainda.')).toBeDefined()
  })

  it('filtra por responsável e mantém o filtro ao trocar de mês', async () => {
    const { calls } = openApp('/faturas', routes)
    const user = userEvent.setup()
    await screen.findByText('Geladeira')

    await user.selectOptions(screen.getByLabelText('Responsável'), 'p2')
    await waitFor(() => expect(calls).toContain('/api/invoices/old?personId=p2'))
    await user.click(screen.getByRole('button', { name: 'Próximo mês' }))
    await waitFor(() => expect(calls).toContain('/api/invoices/n1?personId=p2'))
  })

  describe('escolha por mês', () => {
    const months = {
      'GET /api/invoices': {
        status: 200,
        body: [
          invoice('bb5', '2999-05-10'),
          invoice('bb2', '2999-02-10'),
          { ...invoice('nu1', '2999-01-20', 'c2', 'Nubank'), paidOn: '2998-12-30' },
          invoice('bb1', '2999-01-10'),
        ],
      },
      ...Object.fromEntries(
        ['bb5', 'bb2', 'nu1', 'bb1'].map((id) => [`GET /api/invoices/${id}`, detail(id)]),
      ),
    }
    const step = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })

    it('mostra só as faturas do mês, com a soma e a situação de cada uma', async () => {
      openApp('/faturas', months)
      const group = await picker()
      const rows = within(group).getAllByRole('button')
      const cards = rows.filter((row) => row.hasAttribute('aria-pressed'))
      expect(cards.map((row) => row.textContent)).toEqual([
        expect.stringMatching(/BB.*vence 10\/01.*30,00/),
        expect.stringMatching(/Nubank.*paga.*30,00/),
      ])
      expect(group.textContent).toContain('Janeiro de 2999')
      expect(group.textContent).toMatch(/2 faturas · R\$\s60,00/)
      expect(step('Mês anterior').disabled).toBe(true)
    })

    it('as setas pulam os meses sem fatura e mantêm o cartão', async () => {
      const { calls } = openApp('/faturas', months)
      const user = userEvent.setup()
      await picker()
      await user.click(step('Próximo mês'))
      await waitFor(() => expect(calls).toContain('/api/invoices/bb2'))
      await user.click(step('Próximo mês'))
      expect(screen.getByText('Maio de 2999')).toBeDefined()
      expect(step('Próximo mês').disabled).toBe(true)
      await user.click(step('Mês anterior'))
      await user.click(step('Mês anterior'))
      expect(await chosen()).toContain('BB')
    })

    it('sem fatura do cartão no mês, abre a primeira; e dá para voltar à atual', async () => {
      openApp('/faturas', months)
      const user = userEvent.setup()
      await user.click(within(await picker()).getByRole('button', { name: /Nubank/ }))
      expect(await chosen()).toContain('Nubank')
      expect(screen.queryByRole('button', { name: 'Voltar para a atual' })).toBeNull()

      await user.click(step('Próximo mês'))
      expect(await chosen()).toContain('BB')
      await user.click(step('Voltar para a atual'))
      expect(screen.getByText('Janeiro de 2999')).toBeDefined()
      expect(await chosen()).toContain('BB')
    })
  })

  describe('ajuste das datas', () => {
    const toMove = [
      {
        expenseId: 'e9',
        description: 'Padaria',
        purchaseDate: '2020-01-05',
        totalCents: 1200,
        currentDueDate: '2020-02-02',
        dueDate: '2020-01-12',
      },
      {
        expenseId: 'e8',
        description: 'Farmácia',
        purchaseDate: '2020-01-06',
        totalCents: 900,
        currentDueDate: '2020-02-02',
        dueDate: '2020-01-12',
      },
    ]
    async function save(reply: object) {
      const app = openApp('/faturas?fatura=old', {
        ...routes,
        'PATCH /api/invoices/old': { status: 200, body: reply },
        'POST /api/invoices/old/reallocate': { status: 200, body: { moved: 1 } },
        'POST /api/undo': { status: 200, body: {} },
      })
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: 'Ajustar datas' }))
      const due = screen.getByLabelText<HTMLInputElement>('Vencimento')
      expect(due.value).toBe('2020-01-10')
      await user.clear(due)
      await user.type(due, '2020-01-12')
      await user.click(screen.getByRole('button', { name: 'Salvar datas' }))
      return { ...app, user }
    }
    const moving = { name: 'Compras para conferir' }

    it('salva, avisa e move só as compras marcadas', async () => {
      const { writes, user } = await save({ changed: true, toMove })
      const region = await screen.findByRole('region', moving)
      expect(region.textContent).toContain('Padaria')
      expect(document.activeElement).toBe(region)
      expect(screen.getByText('Datas ajustadas. 2 compras para conferir.')).toBeDefined()
      expect(writes[0]!.body).toEqual({ closingDate: '2026-12-03', dueDate: '2020-01-12' })

      await user.click(screen.getByRole('checkbox', { name: /Farmácia/ }))
      await user.click(screen.getByRole('button', { name: 'Mover' }))
      expect(await screen.findByText('Compra movida.')).toBeDefined()
      expect(writes[1]!.body).toEqual({ expenseIds: ['e9'] })
      expect(screen.queryByRole('region', moving)).toBeNull()
    })

    it('desfazer o ajuste tira a pergunta', async () => {
      const { writes, user } = await save({ changed: true, toMove })
      await screen.findByRole('region', moving)
      await user.click(screen.getByRole('button', { name: 'Desfazer' }))
      await waitFor(() => expect(screen.queryByRole('region', moving)).toBeNull())
      expect(writes.map((write) => write.path)).toEqual(['/api/invoices/old', '/api/undo'])
    })

    it('salvar as mesmas datas traz a lista de volta, sem Desfazer', async () => {
      await save({ changed: false, toMove })
      expect(await screen.findByRole('region', moving)).toBeDefined()
      expect(screen.getByText('2 compras para conferir.')).toBeDefined()
      expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
    })

    it('as mesmas datas não oferecem Desfazer', async () => {
      await save({ changed: false, toMove: [] })
      expect(await screen.findByText('A fatura já tinha essas datas.')).toBeDefined()
      expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
    })
  })

  it('quita com o valor que falta já preenchido, guardando no float na caixinha padrão', async () => {
    const { writes } = openApp('/faturas', {
      ...routes,
      'GET /api/savings': {
        status: 200,
        body: {
          totalCents: 0,
          byAccount: [],
          boxes: [{ id: 'b1', name: 'Roxa', accountName: 'PicPay', parts: [] }],
        },
      },
      'POST /api/shares/s2/settlements': { status: 201, body: {} },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar parte de Ana' }))
    const item = within(expenseItem())
    expect(item.getByLabelText<HTMLInputElement>('Valor pago (R$)').value).toBe('10,00')
    await waitFor(() =>
      expect(item.getByLabelText<HTMLInputElement>('Guardar no float').checked).toBe(true),
    )
    expect(item.getByLabelText<HTMLSelectElement>('Caixinha').value).toBe('')
    await user.click(item.getByRole('button', { name: 'Confirmar quitação' }))

    expect(await screen.findByRole('button', { name: 'Desfazer' })).toBeDefined()
    expect(writes[0]?.body).toMatchObject({ amountCents: 1000, destination: 'FLOAT' })
    expect(writes[0]?.body).not.toHaveProperty('boxId')
    expect(writes[0]?.body).toHaveProperty('paidOn')
  })

  it('a minha parte ("Eu") pergunta o destino, mas o padrão é só quitar', async () => {
    const mine = { ...share, id: 's1', personId: 'p1', personName: 'Eu', isSelf: true }
    const body = detail('old').body
    const withMine = { ...body, items: [{ ...body.items[0]!, shares: [mine] }] }
    const { writes } = openApp('/faturas', {
      ...routes,
      'GET /api/invoices/old': { status: 200, body: withMine },
      'GET /api/savings': {
        status: 200,
        body: {
          totalCents: 0,
          byAccount: [],
          boxes: [{ id: 'b1', name: 'Roxa', accountName: 'PicPay', parts: [] }],
        },
      },
      'POST /api/shares/s1/settlements': { status: 201, body: {} },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar parte de Eu' }))
    const item = within(expenseItem())
    await waitFor(() =>
      expect(
        item.getByRole<HTMLButtonElement>('button', { name: 'Confirmar quitação' }).disabled,
      ).toBe(false),
    )
    expect(item.getByLabelText<HTMLInputElement>('Só quitar').checked).toBe(true)
    expect(item.getByLabelText<HTMLInputElement>('Guardar no float').checked).toBe(false)
    await user.click(item.getByRole('button', { name: 'Confirmar quitação' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.body).toMatchObject({ destination: 'NONE' })
  })

  it('escolher uma caixinha envia o boxId dela', async () => {
    const { writes } = openApp('/faturas', {
      ...routes,
      'GET /api/savings': {
        status: 200,
        body: {
          totalCents: 0,
          byAccount: [],
          boxes: [{ id: 'b1', name: 'Roxa', accountName: 'PicPay', parts: [] }],
        },
      },
      'POST /api/shares/s2/settlements': { status: 201, body: {} },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar parte de Ana' }))
    const item = within(expenseItem())
    await waitFor(() =>
      expect(item.getByLabelText<HTMLInputElement>('Guardar no float').checked).toBe(true),
    )
    await user.selectOptions(item.getByLabelText('Caixinha'), 'b1')
    await user.click(item.getByRole('button', { name: 'Confirmar quitação' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.body).toMatchObject({ destination: 'FLOAT', boxId: 'b1' })
  })

  it('não deixa confirmar enquanto as caixinhas carregam', async () => {
    openApp('/faturas', {
      ...routes,
      'GET /api/savings': () => new Promise(() => {}),
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar parte de Ana' }))
    const item = within(expenseItem())
    expect(
      item.getByRole<HTMLButtonElement>('button', { name: 'Confirmar quitação' }).disabled,
    ).toBe(true)
  })

  it('quita adiantando a fatura', async () => {
    const { writes } = openApp('/faturas', {
      ...routes,
      'GET /api/savings': { status: 200, body: { totalCents: 0, byAccount: [], boxes: [] } },
      'POST /api/shares/s2/settlements': { status: 201, body: {} },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar parte de Ana' }))
    const item = within(expenseItem())
    await user.click(item.getByLabelText('Adiantar a fatura'))
    await user.click(item.getByRole('button', { name: 'Confirmar quitação' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.body).toMatchObject({ destination: 'ADVANCE' })
    expect(writes[0]?.body).not.toHaveProperty('boxId')
  })

  describe('quitar tudo de uma pessoa', () => {
    const noBoxes = { status: 200, body: { totalCents: 0, byAccount: [], boxes: [] } }
    const path = (personId: string) => `/api/invoices/old/people/${personId}/settlements`
    const people = [
      { personId: 'p1', personName: 'Eu', totalCents: 1500, paidCents: 0, missingCents: 1500 },
      { personId: 'p2', personName: 'Ana', totalCents: 1500, paidCents: 500, missingCents: 1000 },
    ]
    const open = (body: object = {}) =>
      openApp('/faturas', {
        ...routes,
        'GET /api/invoices/old': { status: 200, body: { ...detail('old').body, people, ...body } },
        'GET /api/savings': noBoxes,
        [`POST ${path('p1')}`]: { status: 201, body: {} },
        [`POST ${path('p2')}`]: { status: 201, body: {} },
      })

    it('adianta a minha parte inteira de uma vez, com Desfazer', async () => {
      const { writes } = open()
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: 'Quitar tudo de Eu' }))
      expect(screen.getByLabelText<HTMLInputElement>('Valor pago (R$)').value).toBe('15,00')
      expect(screen.getByLabelText<HTMLInputElement>('Só quitar').checked).toBe(true)
      await user.click(screen.getByLabelText('Adiantar a fatura'))
      await user.click(screen.getByRole('button', { name: 'Confirmar quitação' }))

      expect(await screen.findByRole('button', { name: 'Desfazer' })).toBeDefined()
      expect(screen.queryByRole('button', { name: 'Confirmar quitação' })).toBeNull()
      expect(writes).toHaveLength(1)
      expect(writes[0]).toMatchObject({
        method: 'POST',
        path: path('p1'),
        body: { amountCents: 1500, destination: 'ADVANCE' },
      })
    })

    it('quitar parte começa sem valor, diz quanto falta e envia só o que foi pago', async () => {
      const { writes } = open()
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: 'Quitar parte da fatura de Ana' }))
      const amount = screen.getByLabelText<HTMLInputElement>('Valor pago (R$)')
      expect(amount.value).toBe('')
      expect(screen.getByText(/da compra mais antiga para a mais nova/).textContent).toContain(
        '10,00',
      )
      await user.type(amount, '8,00')
      await user.click(screen.getByLabelText('Adiantar a fatura'))
      await user.click(screen.getByRole('button', { name: 'Confirmar quitação' }))
      await waitFor(() => expect(writes).toHaveLength(1))
      expect(writes[0]).toMatchObject({
        path: path('p2'),
        body: { amountCents: 800, destination: 'ADVANCE' },
      })
    })

    it('valor acima do que falta avisa e não envia nada', async () => {
      const { writes } = open()
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: 'Quitar parte da fatura de Ana' }))
      await user.type(screen.getByLabelText('Valor pago (R$)'), '10,01')
      await user.click(screen.getByRole('button', { name: 'Confirmar quitação' }))
      expect((await screen.findByRole('alert')).textContent).toMatch(/passa do que falta.*10,00/)
      expect(writes).toHaveLength(0)
    })

    it('explica o destino escolhido', async () => {
      open()
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: 'Quitar tudo de Eu' }))
      expect(screen.getByText(/A fatura continua com o mesmo valor a pagar/)).toBeDefined()
      await user.click(screen.getByLabelText('Adiantar a fatura'))
      expect(screen.getByText(/já foi pago ao banco/)).toBeDefined()
    })

    it('quem já pagou tudo não tem o botão', async () => {
      open({ people: [people[0], { ...people[1], paidCents: 1500, missingCents: 0 }] })
      expect(await screen.findByRole('button', { name: 'Quitar tudo de Eu' })).toBeDefined()
      expect(screen.queryByRole('button', { name: 'Quitar tudo de Ana' })).toBeNull()
    })

    it('com o filtro de responsável, só a pessoa filtrada aparece', async () => {
      openApp('/faturas?fatura=old&responsavel=p2', {
        ...routes,
        'GET /api/invoices/old?personId=p2': {
          status: 200,
          body: { ...detail('old').body, people },
        },
        'GET /api/savings': noBoxes,
      })
      expect(await screen.findByRole('button', { name: 'Quitar tudo de Ana' })).toBeDefined()
      expect(screen.queryByRole('button', { name: 'Quitar tudo de Eu' })).toBeNull()
    })
  })

  it('fatura paga não pergunta o destino', async () => {
    const paid = { ...detail('old').body, paidOn: '2020-01-08' }
    const { writes } = openApp('/faturas', {
      ...routes,
      'GET /api/invoices/old': { status: 200, body: paid },
      'POST /api/shares/s2/settlements': { status: 201, body: {} },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar parte de Ana' }))
    const item = within(expenseItem())
    expect(item.queryByLabelText('Guardar no float')).toBeNull()
    await user.click(item.getByRole('button', { name: 'Confirmar quitação' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]?.body).not.toHaveProperty('destination')
  })

  it('mostra as quitações e remove uma, com Desfazer', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { writes } = openApp('/faturas', {
      ...routes,
      'DELETE /api/settlements/q1': { status: 204 },
    })
    const paid = await screen.findByRole('list', { name: 'Quitações de Ana' })
    expect(paid.textContent).toContain('5,00 em 05/01/2020')
    await userEvent.setup().click(within(paid).getByRole('button', { name: /Remover/ }))

    expect(await screen.findByText('Quitação removida.')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeDefined()
    expect(writes[0]).toMatchObject({ method: 'DELETE', path: '/api/settlements/q1' })
  })

  it('ajusta a fatura de uma parcela', async () => {
    const { writes } = openApp('/faturas', {
      ...routes,
      'PATCH /api/installments/i1': { status: 200, body: {} },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Mudar fatura' }))
    const item = within(expenseItem())
    const due = item.getByLabelText('Novo vencimento')
    await user.clear(due)
    await user.type(due, '2020-02-10')
    await user.click(item.getByRole('button', { name: 'Mover' }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ method: 'PATCH', body: { dueDate: '2020-02-10' } })
  })

  it('mover para a mesma fatura não oferece Desfazer', async () => {
    openApp('/faturas', {
      ...routes,
      'PATCH /api/installments/i1': { status: 200, body: { changed: false } },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Mudar fatura' }))
    await user.click(screen.getByRole('button', { name: 'Mover' }))

    expect(await screen.findByText('A parcela já estava nessa fatura.')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
  })
})
