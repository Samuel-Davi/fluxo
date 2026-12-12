import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openApp } from '../test/fake-finance.js'

const accounts = { status: 200, body: [{ id: 'a1', name: 'Conta Banco', kind: 'CHECKING' }] }
const income = {
  id: 'r1',
  accountId: 'a1',
  accountName: 'Conta Banco',
  description: 'Salário',
  totalCents: 300000,
  date: '2026-12-05',
  note: null,
  categoryId: null,
  categoryName: null,
  createdAt: '2026-12-05T12:00:00.000Z',
}

afterEach(() => vi.unstubAllGlobals())

describe('entradas', () => {
  it('lista vazia avisa', async () => {
    openApp('/entradas', { 'GET /api/accounts': accounts })
    expect(await screen.findByText('Nenhuma entrada ainda.')).toBeDefined()
  })

  it('cadastra com um só POST em centavos e mostra Desfazer', async () => {
    const { writes } = openApp('/entradas', {
      'GET /api/accounts': accounts,
      'POST /api/incomes': { status: 201, body: income },
    })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Descrição'), 'Salário')
    await user.type(screen.getByLabelText('Valor (R$)'), '3.000,00')
    await user.dblClick(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByRole('button', { name: 'Desfazer' })).toBeDefined()
    expect(writes).toHaveLength(1)
    expect(writes[0]?.body).toMatchObject({ accountId: 'a1', totalCents: 300000 })
    expect(writes[0]?.body).toHaveProperty('date')
  })

  it('lista e remove com confirmação', async () => {
    vi.stubGlobal('confirm', () => true)
    const { writes } = openApp('/entradas', {
      'GET /api/accounts': accounts,
      'GET /api/incomes': { status: 200, body: [income] },
      'DELETE /api/incomes/r1': { status: 204 },
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Remover' }))

    await waitFor(() => expect(writes[0]?.path).toBe('/api/incomes/r1'))
  })
})
