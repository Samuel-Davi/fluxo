import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openApp } from '../test/fake-finance.js'

const rule = {
  id: 'r1',
  cardId: 'c1',
  cardName: 'BB',
  cardArchived: false,
  description: 'Assinatura fictícia',
  totalCents: 3990,
  categoryId: 'g1',
  dayOfMonth: 5,
  nextDate: '2027-01-05',
  shares: [{ personId: 'p1', personName: 'Eu', amountCents: 3990 }],
}
const rules = { 'GET /api/recurring': { status: 200, body: [rule] } }
const constants = () => screen.findByRole('region', { name: 'Constantes' })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('gastos constantes', () => {
  it('marcar "Repete todo mês" grava uma regra, sem parcelas', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gasto', {
      'POST /api/recurring': { status: 201, body: rule },
    })
    await user.type(await screen.findByLabelText('Descrição'), 'Assinatura fictícia')
    await user.type(screen.getByLabelText('Valor (R$)'), '39,90')
    await user.click(screen.getByRole('checkbox', { name: 'Repete todo mês' }))
    expect(screen.queryByLabelText('Parcelas')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('Gasto constante salvo.')).toBeDefined()
    const [write] = writes
    expect(write).toMatchObject({ method: 'POST', path: '/api/recurring' })
    expect(write!.body).toEqual({
      cardId: 'c1',
      description: 'Assinatura fictícia',
      totalCents: 3990,
      startDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as string,
    })
  })

  it('lista as regras e edita os próximos lançamentos', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gastos', {
      ...rules,
      'PUT /api/recurring/r1': { status: 200, body: rule },
    })
    const list = await constants()
    expect(list.textContent).toContain('Assinatura fictícia')
    expect(list.textContent).toContain('todo dia 5 · próximo em 05/01/2027')
    await user.click(within(list).getByRole('button', { name: 'Editar' }))
    const amount = within(list).getByLabelText('Valor (R$)')
    await user.clear(amount)
    await user.type(amount, '49,90')
    await user.click(within(list).getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('Próximos lançamentos alterados.')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
    expect(writes[0]!.body).toEqual({
      cardId: 'c1',
      description: 'Assinatura fictícia',
      totalCents: 4990,
      categoryId: 'g1',
      split: { mode: 'equal', personIds: ['p1'] },
    })
  })

  it('editar mantém a categoria da regra mesmo com a lista de categorias em erro', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gastos', {
      ...rules,
      'GET /api/categories?kind=EXPENSE': {
        status: 500,
        body: { error: { code: 'X', message: 'Falha ao listar.' } },
      },
      'PUT /api/recurring/r1': { status: 200, body: rule },
    })
    const list = await constants()
    await user.click(within(list).getByRole('button', { name: 'Editar' }))
    expect(await within(list).findByText('Falha ao listar.')).toBeDefined()
    await user.click(within(list).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]!.body).toMatchObject({ categoryId: 'g1' })
  })

  it('edita a data do próximo lançamento', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gastos', {
      ...rules,
      'PUT /api/recurring/r1': { status: 200, body: rule },
    })
    const list = await constants()
    await user.click(within(list).getByRole('button', { name: 'Editar' }))
    const date = within(list).getByLabelText<HTMLInputElement>('Próximo lançamento')
    expect(date.value).toBe('2027-01-05')
    await user.clear(date)
    await user.type(date, '2027-01-20')
    await user.click(within(list).getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('Próximos lançamentos alterados.')).toBeDefined()
    expect(writes[0]!.body).toMatchObject({ nextDate: '2027-01-20' })
  })

  it('encerra depois de confirmar', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { writes } = openApp('/gastos', {
      ...rules,
      'POST /api/recurring/r1/end': { status: 204 },
    })
    await user.click(within(await constants()).getByRole('button', { name: 'Encerrar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(await screen.findByText('Gasto constante encerrado.')).toBeDefined()
  })

  it('não mostra o próximo lançamento quando o cartão está arquivado', async () => {
    openApp('/gastos', {
      'GET /api/recurring': { status: 200, body: [{ ...rule, cardArchived: true }] },
    })
    const list = await constants()
    expect(list.textContent).toContain('parado: cartão arquivado')
    expect(list.textContent).not.toContain('próximo em')
  })
})
