import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { overview } from '../test/overview.js'
import { openApp } from '../test/fake-finance.js'

const invoices = {
  status: 200,
  body: [
    {
      id: 'n1',
      cardId: 'c1',
      cardName: 'BB',
      closingDate: '2999-01-03',
      dueDate: '2999-01-10',
      totalCents: 10000,
      paidCents: 2500,
      missingCents: 7500,
    },
  ],
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('ocultar valores', () => {
  it('esconde e mostra os valores, guardando só a escolha', async () => {
    openApp('/', { 'GET /api/overview': overview })
    const user = userEvent.setup()
    await screen.findByRole('region', { name: 'Falta pagar' })

    await user.click(screen.getByRole('button', { name: 'Ocultar valores' }))
    expect(document.body.textContent).not.toContain('90,00')
    expect(document.body.textContent).not.toContain('75,00')
    expect(document.body.textContent).toContain('R$ ••••')
    expect({ ...localStorage }).toEqual({ 'fluxo:ocultar-valores': '1' })

    await user.click(screen.getByRole('button', { name: 'Mostrar valores' }))
    expect(document.body.textContent).toContain('90,00')
    expect(localStorage.length).toBe(0)
  })

  it('abre já escondido quando o aparelho lembra a escolha', async () => {
    localStorage.setItem('fluxo:ocultar-valores', '1')
    openApp('/', { 'GET /api/overview': overview })
    const total = await screen.findByRole('region', { name: 'Falta pagar' })
    expect(total.textContent).not.toContain('90,00')
    expect(screen.getByRole('button', { name: 'Mostrar valores' })).toBeDefined()
  })

  it('vale também nas faturas', async () => {
    localStorage.setItem('fluxo:ocultar-valores', '1')
    openApp('/faturas', {
      'GET /api/invoices': invoices,
      'GET /api/invoices/n1': {
        status: 200,
        body: {
          ...invoices.body[0],
          savedCents: 0,
          toSaveCents: 0,
          surplusCents: 0,
          paidOn: null,
          yieldCents: null,
          floatPart: null,
          advances: [],
          advancedCents: 0,
          people: [],
          items: [],
        },
      },
    })
    expect((await screen.findByRole('group', { name: 'Resumo' })).textContent).not.toContain(
      '100,00',
    )
  })
})
