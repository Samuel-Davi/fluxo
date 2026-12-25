import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openApp } from '../test/fake-finance.js'
import { overview } from '../test/overview.js'

const invoice = {
  id: 'f1',
  cardId: 'c1',
  cardName: 'BB',
  closingDate: '2999-01-03',
  dueDate: '2999-01-10',
  totalCents: 120_000,
  paidCents: 0,
  missingCents: 120_000,
  savedCents: 80_000,
  advancedCents: 0,
  toSaveCents: 40_000,
  surplusCents: 0,
  paidOn: null as string | null,
  yieldCents: null as number | null,
}
const box = (id: string, name: string) => ({
  id,
  name,
  accountId: 'a1' as string | null,
  accountName: 'PicPay' as string | null,
  amountCents: 100_000,
  updatedOn: '2999-01-02',
  note: null,
  unseparatedCents: 100_000,
  parts: [],
})
const savings = (boxes = [box('b1', 'Caixinha Roxa'), box('b2', 'Caixinha Azul')]) => ({
  status: 200,
  body: { totalCents: 0, byAccount: [], boxes },
})
const routes = (extra: object = {}, floatPart: object | null = null) => {
  const current = { ...invoice, ...extra }
  return {
    'GET /api/invoices': { status: 200, body: [current] },
    'GET /api/invoices/f1': {
      status: 200,
      body: {
        ...current,
        people: [],
        items: [],
        floatPart,
        advances: [],
      },
    },
  }
}
const panel = () => screen.findByRole('region', { name: 'Caixinha' })

afterEach(() => vi.unstubAllGlobals())

const part = {
  id: 'x1',
  boxId: 'b2',
  boxName: 'Caixinha Azul',
  accountName: 'PicPay',
  amountCents: 25_000,
}

describe('cofrinho da fatura', () => {
  it('adianta do float quando a parte tem valor, e de outro dinheiro se escolher', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/faturas', {
      ...routes({}, part),
      'GET /api/savings': savings(),
      'POST /api/invoices/f1/advances': { status: 201, body: {} },
    })
    const float = await panel()
    await user.click(await within(float).findByRole('button', { name: 'Adiantar' }))
    expect(within(float).getByLabelText<HTMLInputElement>(/Do float desta fatura/).checked).toBe(
      true,
    )
    await user.click(within(float).getByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByText('Adiantamento salvo.')).toBeDefined()
    expect(writes[0]).toMatchObject({ method: 'POST', path: '/api/invoices/f1/advances' })
    expect(writes[0]!.body).toMatchObject({ amountCents: 25_000, from: 'FLOAT' })

    await user.click(within(float).getByRole('button', { name: 'Adiantar' }))
    await user.click(within(float).getByLabelText('De outro dinheiro'))
    await user.click(within(float).getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(writes[1]!.body).toMatchObject({ from: 'OTHER' })
  })

  it('o valor padrão do adiantamento não passa do que a fatura ainda pede', async () => {
    const user = userEvent.setup()
    openApp('/faturas', {
      ...routes({ advancedCents: 50_000 }, { ...part, amountCents: 100_000 }),
      'GET /api/savings': savings(),
    })
    const float = await panel()
    await user.click(await within(float).findByRole('button', { name: 'Adiantar' }))
    expect(within(float).getByLabelText<HTMLInputElement>('Valor (R$)').value).toBe('700,00')
  })

  it('não adianta do float mais do que a parte tem', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/faturas', {
      ...routes({}, part),
      'GET /api/savings': savings(),
      'POST /api/invoices/f1/advances': { status: 201, body: {} },
    })
    const float = await panel()
    await user.click(await within(float).findByRole('button', { name: 'Adiantar' }))
    const amount = within(float).getByLabelText('Valor (R$)')
    await user.clear(amount)
    await user.type(amount, '300,00')
    await user.click(within(float).getByRole('button', { name: 'Confirmar' }))
    expect((await within(float).findByRole('alert')).textContent).toContain('250,00')
    expect(writes).toHaveLength(0)
  })

  it('sem float, adianta só de outro dinheiro', async () => {
    const user = userEvent.setup()
    openApp('/faturas', { ...routes(), 'GET /api/savings': savings() })
    const float = await panel()
    await user.click(await within(float).findByRole('button', { name: 'Adiantar' }))
    expect(within(float).getByLabelText<HTMLInputElement>(/Do float desta fatura/).disabled).toBe(
      true,
    )
    expect(within(float).getByLabelText<HTMLInputElement>('De outro dinheiro').checked).toBe(true)
  })

  it('lista os adiantamentos e remove um', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { writes } = openApp('/faturas', {
      ...routes({ advancedCents: 5000 }, null),
      'GET /api/invoices/f1': {
        status: 200,
        body: {
          ...invoice,
          advancedCents: 5000,
          people: [],
          items: [],
          floatPart: null,
          advances: [
            {
              id: 'ad1',
              amountCents: 5000,
              paidOn: '2999-01-02',
              fromFloat: true,
              settlementId: null,
            },
          ],
        },
      },
      'GET /api/savings': savings(),
      'DELETE /api/advances/ad1': { status: 204 },
    })
    const float = await panel()
    const list = await within(float).findByRole('list', { name: 'Adiantamentos' })
    expect(list.textContent).toContain('50,00 em 02/01/2999')
    await user.click(within(list).getByRole('button', { name: /Remover/ }))
    expect(await screen.findByText('Adiantamento removido.')).toBeDefined()
    expect(writes[0]).toMatchObject({ method: 'DELETE', path: '/api/advances/ad1' })
  })

  it('com muitos adiantamentos, a lista começa recolhida', async () => {
    const advances = ['a', 'b', 'c', 'd'].map((id) => ({
      id,
      amountCents: 1000,
      paidOn: '2999-01-02',
      fromFloat: false,
      settlementId: `s-${id}`,
    }))
    const long = {
      ...invoice,
      advancedCents: 4000,
      people: [],
      items: [],
      floatPart: null,
      advances,
    }
    openApp('/faturas', {
      ...routes({ advancedCents: 4000 }),
      'GET /api/invoices/f1': { status: 200, body: long },
      'GET /api/savings': savings(),
    })
    const summary = await within(await panel()).findByText('Ver os 4 adiantamentos')
    expect(summary.closest('details')!.open).toBe(false)
  })

  it('atualiza o float com caixinha e valor, e o valor padrão é o que falta guardar', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/faturas', {
      ...routes(),
      'GET /api/savings': savings(),
      'PUT /api/invoices/f1/float': { status: 200, body: {} },
    })
    const float = await panel()
    expect(float.textContent).toContain('800,00')
    expect(float.textContent).toContain('400,00')
    await user.click(await within(float).findByRole('button', { name: 'Atualizar float' }))
    expect(within(float).getByLabelText<HTMLInputElement>('Valor (R$)').value).toBe('400,00')
    await user.selectOptions(within(float).getByLabelText('Caixinha'), 'b2')
    await user.click(within(float).getByRole('button', { name: 'Confirmar' }))

    expect(await screen.findByText('Caixinha atualizada.')).toBeDefined()
    expect(writes[0]).toMatchObject({ method: 'PUT', path: '/api/invoices/f1/float' })
    expect(writes[0]!.body).toMatchObject({ boxId: 'b2', amountCents: 40_000 })
  })

  it('as caixinhas aparecem pelo nome da conta (as migradas se chamam todas "Caixinha")', async () => {
    const user = userEvent.setup()
    openApp('/faturas', {
      ...routes(),
      'GET /api/savings': savings([
        { ...box('b1', 'Caixinha'), accountName: 'Conta Roxa' },
        { ...box('b2', 'Caixinha'), accountName: 'Conta Azul' },
        { ...box('b3', 'Sem conta'), accountId: null, accountName: null },
      ]),
    })
    const float = await panel()
    await user.click(await within(float).findByRole('button', { name: 'Atualizar float' }))
    const options = within(within(float).getByLabelText('Caixinha')).getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual([
      'Conta Roxa',
      'Conta Azul',
      'Sem conta',
    ])
  })

  it('mostra a caixinha e o valor da parte de float, e abre com eles', async () => {
    const user = userEvent.setup()
    openApp('/faturas', {
      ...routes(
        {},
        {
          id: 'x1',
          boxId: 'b2',
          boxName: 'Caixinha Azul',
          accountName: 'PicPay',
          amountCents: 25_000,
        },
      ),
      'GET /api/savings': savings(),
    })
    const float = await panel()
    expect(float.textContent).toContain('Caixinha Azul')
    expect(float.textContent).toContain('250,00')
    await user.click(await within(float).findByRole('button', { name: 'Atualizar float' }))
    expect(within(float).getByLabelText<HTMLInputElement>('Valor (R$)').value).toBe('250,00')
    expect(within(float).getByLabelText<HTMLSelectElement>('Caixinha').value).toBe('b2')
  })

  it('parte numa caixinha fora da lista abre com "Escolha a caixinha"', async () => {
    const user = userEvent.setup()
    openApp('/faturas', {
      ...routes(
        {},
        {
          id: 'x1',
          boxId: 'arquivada',
          boxName: 'Antiga',
          accountName: 'PicPay',
          amountCents: 25_000,
        },
      ),
      'GET /api/savings': savings(),
    })
    const float = await panel()
    await user.click(await within(float).findByRole('button', { name: 'Atualizar float' }))
    expect(within(float).getByLabelText<HTMLSelectElement>('Caixinha').value).toBe('')
  })

  it('sem caixinhas, mostra o link para criar', async () => {
    openApp('/faturas', { ...routes(), 'GET /api/savings': savings([]) })
    const float = await panel()
    expect(await within(float).findByRole('link', { name: 'Crie uma caixinha' })).toBeDefined()
    expect(within(float).queryByRole('button', { name: 'Atualizar float' })).toBeNull()
  })

  it('sem lista de depósitos', async () => {
    openApp('/faturas', { ...routes(), 'GET /api/savings': savings() })
    const float = await panel()
    await within(float).findByRole('button', { name: 'Atualizar float' })
    expect(float.querySelector('.deposits')).toBeNull()
    expect(within(float).queryByRole('button', { name: 'Guardar' })).toBeNull()
  })

  it('paga a fatura anotando o rendimento', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/faturas', {
      ...routes(),
      'POST /api/invoices/f1/pay': { status: 200, body: {} },
    })
    const float = await panel()
    await user.click(within(float).getByRole('button', { name: 'Paguei a fatura' }))
    await user.type(within(float).getByLabelText('Rendimento (R$, opcional)'), '6,40')
    await user.click(within(float).getByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]!.body).toMatchObject({ yieldCents: 640 })
    expect(await screen.findByText('Fatura paga.')).toBeDefined()
  })

  it('depois de pagar, continua na mesma fatura', async () => {
    const user = userEvent.setup()
    let paid = false
    const next = { ...invoice, id: 'f2', dueDate: '2999-02-10' }
    openApp('/faturas', {
      ...routes(),
      'GET /api/invoices': () =>
        Promise.resolve({
          status: 200,
          body: [next, { ...invoice, paidOn: paid ? '2999-01-08' : null }],
        }),
      'POST /api/invoices/f1/pay': () => {
        paid = true
        return Promise.resolve({ status: 200, body: {} })
      },
    })
    const float = await panel()
    await user.click(within(float).getByRole('button', { name: 'Paguei a fatura' }))
    await user.click(within(float).getByRole('button', { name: 'Confirmar' }))
    await screen.findByText('Fatura paga.')
    await waitFor(() => expect(paid).toBe(true))
    await new Promise((done) => setTimeout(done, 50)) // a lista recarregada chega
    expect(screen.getByText('Janeiro de 2999')).toBeDefined()
  })

  it('fatura paga mostra a data e o rendimento, sem botões', async () => {
    openApp('/faturas', routes({ paidOn: '2027-01-08', yieldCents: 640, savedCents: 0 }))
    const float = await panel()
    expect(float.textContent).toContain('Paga em 08/01/2027')
    expect(float.textContent).toContain('6,40')
    expect(within(float).queryByRole('button', { name: 'Atualizar float' })).toBeNull()
    expect(within(float).queryByRole('button', { name: 'Paguei a fatura' })).toBeNull()
    expect(within(float).queryByRole('button', { name: 'Adiantar' })).toBeNull()
  })

  it('o Início mostra o cofrinho da fatura atual', async () => {
    const [first, second] = overview.body.cards
    openApp('/', {
      'GET /api/overview': {
        status: 200,
        body: {
          ...overview.body,
          cards: [
            { ...first, savedCents: 3000, toSaveCents: 7000, paidOn: null },
            { ...second, savedCents: 0, toSaveCents: 0, paidOn: '2999-01-02' },
          ],
        },
      },
    })
    const deck = await screen.findByRole('region', { name: 'Seus cartões' })
    expect(deck.textContent).toContain('Na caixinha')
    expect(deck.textContent).toContain('falta guardar')
    expect(deck.textContent).toContain('Paga em 02/01/2999')
  })
})
