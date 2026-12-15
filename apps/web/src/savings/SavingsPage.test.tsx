import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openApp } from '../test/fake-finance.js'

const accounts = [
  { id: 'a1', name: 'PicPay', kind: 'SAVINGS' },
  { id: 'a2', name: 'BB', kind: 'CHECKING' },
]
const savings = {
  totalCents: 612_000,
  byAccount: [
    { accountId: 'a1', accountName: 'PicPay', totalCents: 332_000 },
    { accountId: 'a2', accountName: 'BB', totalCents: 280_000 },
  ],
  boxes: [
    {
      id: 'b1',
      name: 'Emergência',
      accountId: 'a1',
      accountName: 'PicPay',
      amountCents: 300_000,
      updatedOn: '2026-12-04',
      note: 'usei 200 no mercado',
      unseparatedCents: 0,
      parts: [],
    },
    {
      id: 'b2',
      name: 'Float BB · vence 10/01',
      accountId: 'a1',
      accountName: 'PicPay',
      amountCents: 17_000,
      updatedOn: '2026-12-10',
      note: null,
      unseparatedCents: 0,
      parts: [
        {
          id: 'p2',
          name: 'Float BB · vence 10/01',
          amountCents: 17_000,
          note: null,
          invoice: {
            id: 'f1',
            cardName: 'BB',
            dueDate: '2027-01-10',
            toSaveCents: 33_000,
            surplusCents: 0,
          },
        },
      ],
    },
    {
      id: 'b3',
      name: 'Viagem',
      accountId: null,
      accountName: null,
      amountCents: 5000,
      updatedOn: '2026-11-01',
      note: null,
      unseparatedCents: 0,
      parts: [],
    },
  ],
}
const routes = (extra: object = {}) => ({
  'GET /api/savings': { status: 200, body: savings },
  'GET /api/accounts': { status: 200, body: accounts },
  ...extra,
})
const item = async (name: string) => (await screen.findByText(name)).closest('li') as HTMLElement

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('tela de cofrinhos', () => {
  it('mostra o total, as contas e cada cofrinho na ordem da API', async () => {
    openApp('/cofrinhos', routes())
    const total = await screen.findByRole('region', { name: 'Total guardado' })
    expect(total.textContent).toContain('6.120,00')
    expect(total.textContent).toContain('PicPay')
    expect(total.textContent).toContain('3.320,00')
    expect(total.textContent).toContain('2.800,00')

    const names = screen
      .getAllByRole('listitem')
      .map((li) => li.querySelector('strong')?.textContent)
    expect(names).toEqual(['Emergência', 'Float BB · vence 10/01', 'Viagem'])
    const first = await item('Emergência')
    expect(first.textContent).toContain('PicPay')
    expect(first.textContent).toContain('04/12/2026')
    expect(first.textContent).toContain('usei 200 no mercado')
  })

  it('cofrinho numa conta que não está na lista abre com "Escolha a conta"', async () => {
    const user = userEvent.setup()
    const [first, ...rest] = savings.boxes
    const orphan = { ...first!, accountId: 'arquivada', accountName: 'Antiga' }
    openApp(
      '/cofrinhos',
      routes({
        'GET /api/savings': { status: 200, body: { ...savings, boxes: [orphan, ...rest] } },
      }),
    )
    await user.click(await screen.findByRole('button', { name: 'Editar Emergência' }))
    const form = screen.getByRole('form', { name: 'Editar cofrinho' })
    expect(within(form).getByLabelText<HTMLSelectElement>('Conta').value).toBe('')
  })

  it('cofrinho de fatura mostra o que falta guardar; migrado mostra "sem conta"', async () => {
    openApp('/cofrinhos', routes())
    const float = (await item('Float BB · vence 10/01')).textContent
    expect(float).toContain('fatura · falta guardar')
    expect(float).toContain('330,00')
    expect((await item('Viagem')).textContent).toContain('sem conta')
  })

  it('cofrinho de fatura com sobra mostra a sobra', async () => {
    const [first, second, third] = savings.boxes
    const [part] = second!.parts
    const surplus = {
      ...second!,
      parts: [{ ...part!, invoice: { ...part!.invoice, toSaveCents: 0, surplusCents: 1500 } }],
    }
    openApp(
      '/cofrinhos',
      routes({
        'GET /api/savings': { status: 200, body: { ...savings, boxes: [first, surplus, third] } },
      }),
    )
    const float = (await item('Float BB · vence 10/01')).textContent
    expect(float).toContain('fatura · sobra')
    expect(float).toContain('15,00')
  })

  it('Novo abre o formulário e salva em centavos', async () => {
    const user = userEvent.setup()
    const { writes } = openApp(
      '/cofrinhos',
      routes({ 'POST /api/savings': { status: 201, body: {} } }),
    )
    await user.click(await screen.findByRole('button', { name: 'Novo' }))
    const form = screen.getByRole('form', { name: 'Novo cofrinho' })
    await user.type(within(form).getByLabelText('Descrição'), 'Reforma')
    await user.selectOptions(within(form).getByLabelText('Conta'), 'a2')
    await user.type(within(form).getByLabelText('Valor (R$)'), '1.234,56')
    await user.type(within(form).getByLabelText('Observação'), 'só o começo')
    await user.click(within(form).getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ method: 'POST', path: '/api/savings' })
    expect(writes[0]!.body).toMatchObject({
      name: 'Reforma',
      accountId: 'a2',
      amountCents: 123_456,
      note: 'só o começo',
    })
    expect(await screen.findByText('Cofrinho salvo.')).toBeDefined()
  })

  it('aceita valor zero', async () => {
    const user = userEvent.setup()
    const { writes } = openApp(
      '/cofrinhos',
      routes({ 'POST /api/savings': { status: 201, body: {} } }),
    )
    await user.click(await screen.findByRole('button', { name: 'Novo' }))
    const form = screen.getByRole('form', { name: 'Novo cofrinho' })
    await user.type(within(form).getByLabelText('Descrição'), 'Vazio')
    await user.selectOptions(within(form).getByLabelText('Conta'), 'a1')
    await user.type(within(form).getByLabelText('Valor (R$)'), '0')
    await user.click(within(form).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]!.body).toMatchObject({ amountCents: 0 })
  })

  it('editar traz os dados e salva com PUT', async () => {
    const user = userEvent.setup()
    const { writes } = openApp(
      '/cofrinhos',
      routes({
        'PUT /api/savings/b1': { status: 200, body: {} },
        'PUT /api/savings/b1/balance': { status: 200, body: {} },
      }),
    )
    await user.click(await screen.findByRole('button', { name: 'Editar Emergência' }))
    const form = screen.getByRole('form', { name: 'Editar cofrinho' })
    expect(within(form).getByLabelText<HTMLInputElement>('Valor (R$)').value).toBe('3000,00')
    expect(within(form).getByLabelText<HTMLSelectElement>('Conta').value).toBe('a1')
    expect(within(form).getByLabelText<HTMLInputElement>('Data').value).toBe('2026-12-04')
    const value = within(form).getByLabelText('Valor (R$)')
    await user.clear(value)
    await user.type(value, '2800')
    await user.click(within(form).getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(writes).toHaveLength(2))
    expect(writes[0]).toMatchObject({ method: 'PUT', path: '/api/savings/b1' })
    expect(writes[0]!.body).toMatchObject({ name: 'Emergência', accountId: 'a1' })
    expect(writes[1]).toMatchObject({ method: 'PUT', path: '/api/savings/b1/balance' })
    expect(writes[1]!.body).toMatchObject({ amountCents: 280_000, updatedOn: '2026-12-04' })
  })

  it('arquivar pede confirmação e oferece desfazer', async () => {
    const user = userEvent.setup()
    const confirm = vi.fn(() => true)
    vi.stubGlobal('confirm', confirm)
    const { writes } = openApp(
      '/cofrinhos',
      routes({
        'POST /api/savings/b1/archive': { status: 204 },
        'POST /api/undo': { status: 200, body: {} },
      }),
    )
    await user.click(await screen.findByRole('button', { name: 'Arquivar Emergência' }))
    expect(confirm).toHaveBeenCalled()
    expect(await screen.findByText('Cofrinho arquivado.')).toBeDefined()
    expect(writes[0]).toMatchObject({ method: 'POST', path: '/api/savings/b1/archive' })

    await user.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(await screen.findByText('Desfeito.')).toBeDefined()
    expect(writes[1]).toMatchObject({ method: 'POST', path: '/api/undo' })
  })

  it('não arquiva se a confirmação for recusada', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('confirm', () => false)
    const { writes } = openApp('/cofrinhos', routes())
    await user.click(await screen.findByRole('button', { name: 'Arquivar Emergência' }))
    expect(writes).toHaveLength(0)
  })

  it('sem nenhuma conta, leva ao cadastro', async () => {
    openApp('/cofrinhos', routes({ 'GET /api/accounts': { status: 200, body: [] } }))
    const link = await screen.findByRole('link', { name: 'Cadastre uma conta' })
    expect(link.getAttribute('href')).toBe('/cadastros')
    expect(screen.queryByRole('button', { name: 'Novo' })).toBeNull()
  })

  it('esconde os valores com "esconder valores"', async () => {
    localStorage.setItem('fluxo:ocultar-valores', '1')
    openApp('/cofrinhos', routes())
    await item('Emergência')
    expect(document.body.textContent).not.toContain('3.000,00')
    expect(document.body.textContent).not.toContain('6.120,00')
    expect(document.body.textContent).not.toContain('330,00')
    expect(document.body.textContent).toContain('R$ ••••')
  })
})
