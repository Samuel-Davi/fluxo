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
  amountCents: 1500,
  paidCents: 500,
  missingCents: 1000,
}
const detail = (id: string) => ({
  status: 200,
  body: {
    ...invoice(id, '2020-01-10'),
    deposits: [],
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

afterEach(() => vi.unstubAllGlobals())

describe('faturas', () => {
  it('mostra total, pago, falta e os itens', async () => {
    openApp('/faturas', routes)
    expect(await screen.findByText('Geladeira')).toBeDefined()
    const totals = screen.getByRole('group', { name: 'Resumo' }).textContent ?? ''
    expect(totals).toContain('30,00')
    expect(totals).toContain('5,00')
    expect(totals).toContain('25,00')
    expect(screen.getByRole('listitem').textContent).toContain('1/3')
  })

  it('com ?fatura= no endereço, abre aquela fatura', async () => {
    const { calls } = openApp('/faturas?fatura=n1', routes)
    await waitFor(() => expect(calls).toContain('/api/invoices/n1'))
    expect(screen.getByLabelText<HTMLSelectElement>('Fatura').value).toBe('n1')
  })

  it('vindo de uma dívida, já filtra cartão, fatura e responsável', async () => {
    const { calls } = openApp('/faturas?cartao=c2&fatura=n1&responsavel=p2', routes)
    await waitFor(() => expect(calls).toContain('/api/invoices/n1?personId=p2'))
    const value = (label: string) => screen.getByLabelText<HTMLSelectElement>(label).value
    expect([value('Cartão'), value('Fatura'), value('Responsável')]).toEqual(['c2', 'n1', 'p2'])
  })

  it('sem faturas, avisa', async () => {
    openApp('/faturas', {})
    expect(await screen.findByText('Nenhuma fatura ainda.')).toBeDefined()
  })

  it('filtra por cartão e por responsável', async () => {
    const { calls } = openApp('/faturas', routes)
    const user = userEvent.setup()
    await screen.findByText('Geladeira')

    await user.selectOptions(screen.getByLabelText('Responsável'), 'p2')
    await waitFor(() => expect(calls).toContain('/api/invoices/old?personId=p2'))
    await user.selectOptions(screen.getByLabelText('Cartão'), 'c2')
    await waitFor(() => expect(calls).toContain('/api/invoices/n1?personId=p2'))
  })

  it('quita com o valor que falta já preenchido', async () => {
    const { writes } = openApp('/faturas', {
      ...routes,
      'POST /api/shares/s2/settlements': { status: 201, body: {} },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar parte de Ana' }))
    const item = within(screen.getByRole('listitem'))
    expect(item.getByLabelText<HTMLInputElement>('Valor pago (R$)').value).toBe('10,00')
    await user.click(item.getByRole('button', { name: 'Confirmar quitação' }))

    expect(await screen.findByRole('button', { name: 'Desfazer' })).toBeDefined()
    expect(writes[0]?.body).toMatchObject({ amountCents: 1000 })
    expect(writes[0]?.body).toHaveProperty('paidOn')
  })

  it('ajusta a fatura de uma parcela', async () => {
    const { writes } = openApp('/faturas', {
      ...routes,
      'PATCH /api/installments/i1': { status: 200, body: {} },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Mudar fatura' }))
    const item = within(screen.getByRole('listitem'))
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
