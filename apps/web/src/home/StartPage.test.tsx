import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openApp } from '../test/fake-finance.js'

const invoice = (id: string, dueDate: string, extra: object = {}) => ({
  id,
  cardId: 'c1',
  cardName: 'BB',
  closingDate: '2026-12-03',
  dueDate,
  totalCents: 10000,
  paidCents: 2500,
  missingCents: 7500,
  ...extra,
})
// A API manda o vencimento mais recente primeiro.
const invoices = {
  status: 200,
  body: [
    invoice('later', '2999-02-10', { totalCents: 999 }),
    invoice('next', '2999-01-10'),
    invoice('past', '2020-01-10', { totalCents: 111 }),
  ],
}

afterEach(() => vi.unstubAllGlobals())

describe('início', () => {
  it('destaca a próxima fatura a vencer: total, parte paga, falta e vencimento', async () => {
    openApp('/', { 'GET /api/invoices': invoices })
    const current = await screen.findByRole('link', { name: /Fatura atual · BB/ })
    expect(current.textContent).toContain('100,00')
    expect(current.textContent).toContain('75,00')
    expect(current.textContent).toContain('10/01/2999')
    const bar = within(current).getByRole('progressbar', { name: 'Pago da fatura' })
    expect(bar.getAttribute('aria-valuenow')).toBe('25')
  })

  it('com os valores ocultos, a barra não revela quanto foi pago', async () => {
    openApp('/', { 'GET /api/invoices': invoices })
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Ocultar valores' }))
    const current = screen.getByRole('link', { name: /Fatura atual/ })
    const bar = within(current).getByRole('progressbar', { name: 'Pago da fatura' })
    expect(bar.getAttribute('aria-valuenow')).toBeNull()
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('0%')
    localStorage.clear()
  })

  it('a fatura em destaque leva às faturas, na mesma fatura', async () => {
    const { calls } = openApp('/', {
      'GET /api/invoices': invoices,
      'GET /api/invoices/next': {
        status: 200,
        body: { ...invoice('next', '2999-01-10'), people: [], items: [] },
      },
    })
    await userEvent.setup().click(await screen.findByRole('link', { name: /Fatura atual/ }))
    expect(await screen.findByRole('heading', { name: 'Faturas' })).toBeDefined()
    await waitFor(() => expect(calls).toContain('/api/invoices/next'))
  })

  it('sem faturas, avisa', async () => {
    openApp('/', {})
    expect(await screen.findByText('Nenhuma fatura ainda.')).toBeDefined()
  })

  it('falha nas faturas não esconde o resto e permite tentar de novo', async () => {
    let fail = true
    openApp('/', {
      'GET /api/invoices': () =>
        Promise.resolve(
          fail
            ? { status: 500, body: { error: { code: 'X', message: 'Erro interno.' } } }
            : invoices,
        ),
    })
    const user = userEvent.setup()
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' })
    expect(await screen.findByText('Nenhum gasto ainda.')).toBeDefined()
    fail = false
    await user.click(retry)
    expect(await screen.findByRole('link', { name: /Fatura atual/ })).toBeDefined()
  })

  it('atalhos e navegação levam às telas', async () => {
    openApp('/', {})
    const user = userEvent.setup()
    const shortcuts = within(await screen.findByRole('navigation', { name: 'Atalhos' }))
    expect(shortcuts.getByRole('link', { name: 'Quitar' }).getAttribute('href')).toBe('/faturas')
    expect(shortcuts.getByRole('link', { name: 'Entrada' }).getAttribute('href')).toBe('/entradas')
    const main = within(screen.getByRole('navigation', { name: 'Principal' }))
    expect(main.getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Início',
      'Faturas',
      'Gasto',
      'Entradas',
    ])
    await user.click(shortcuts.getByRole('link', { name: 'Novo gasto' }))
    expect(await screen.findByLabelText('Valor (R$)')).toBeDefined()
    expect(main.getByRole('link', { name: 'Gasto' }).getAttribute('aria-current')).toBe('page')
  })
})
