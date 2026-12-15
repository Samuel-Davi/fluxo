import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { todayLocal } from '../lib/date.js'
import { openApp } from '../test/fake-finance.js'

const accounts = [
  { id: 'a1', name: 'PicPay', kind: 'SAVINGS' },
  { id: 'a2', name: 'BB', kind: 'CHECKING' },
]
const part = (id: string, name: string, amountCents: number, extra: object = {}) => ({
  id,
  name,
  amountCents,
  note: null,
  invoice: null,
  ...extra,
})
const floatInvoice = {
  id: 'f1',
  cardName: 'BB',
  dueDate: '2027-01-10',
  toSaveCents: 33_000,
  surplusCents: 0,
}
const floatPart = part('p2', 'Float BB · vence 10/01', 17_000, { invoice: floatInvoice })
const box = (extra: object) => ({
  id: 'b1',
  name: 'Banco',
  accountId: 'a1',
  accountName: 'PicPay',
  amountCents: 0,
  updatedOn: '2026-12-04',
  note: null,
  unseparatedCents: 0,
  parts: [],
  ...extra,
})
const savings = {
  totalCents: 612_000,
  byAccount: [
    { accountId: 'a1', accountName: 'PicPay', totalCents: 332_000 },
    { accountId: 'a2', accountName: 'BB', totalCents: 280_000 },
  ],
  boxes: [
    box({
      id: 'b1',
      name: 'Banco',
      amountCents: 332_000,
      note: 'usei 200 no mercado',
      unseparatedCents: 5000,
      parts: [
        part('p1', 'Emergência', 300_000, { note: 'seis meses' }),
        floatPart,
        part('p3', 'Reserva', 10_000),
      ],
    }),
    box({
      id: 'b3',
      name: 'Viagem',
      accountId: null,
      accountName: null,
      amountCents: 5000,
      updatedOn: '2026-11-01',
    }),
  ],
}
const routes = (extra: object = {}) => ({
  'GET /api/savings': { status: 200, body: savings },
  'GET /api/accounts': { status: 200, body: accounts },
  ...extra,
})
const withBoxes = (boxes: object[]) => ({ status: 200, body: { ...savings, boxes } })
const item = async (name: string) => (await screen.findByText(name)).closest('li') as HTMLElement

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('tela de cofrinhos', () => {
  it('mostra o total, as contas e cada caixinha na ordem da API', async () => {
    openApp('/cofrinhos', routes())
    const total = await screen.findByRole('region', { name: 'Total guardado' })
    expect(total.textContent).toContain('6.120,00')
    expect(total.textContent).toContain('PicPay')
    expect(total.textContent).toContain('3.320,00')
    expect(total.textContent).toContain('2.800,00')

    const names = screen
      .getAllByRole('listitem')
      .map((li) => li.querySelector('strong')?.textContent)
    expect(names).toEqual(['Banco', 'Viagem'])
    const first = await item('Banco')
    expect(first.textContent).toContain('PicPay')
    expect(first.textContent).toContain('04/12/2026')
    expect(first.textContent).toContain('3.320,00')
    expect(first.textContent).toContain('usei 200 no mercado')
    expect((await item('Viagem')).textContent).toContain('sem conta')
  })

  it('lista as partes na ordem da API e o "Não separado" por último', async () => {
    openApp('/cofrinhos', routes())
    const card = await item('Banco')
    const rows = within(card)
      .getAllByRole('group')
      .map((row) => row.querySelector('.part-name')?.textContent)
    expect(rows).toEqual(['Emergência', 'Float BB · vence 10/01', 'Reserva', 'Não separado'])
    expect(card.textContent).toContain('3.000,00')
    expect(card.textContent).toContain('seis meses')
    const unseparated = within(card).getByRole('group', { name: 'Não separado' })
    expect(unseparated.textContent).toContain('50,00')
  })

  it('não separado negativo mostra "faltam ... nas partes" em alerta', async () => {
    const [first, second] = savings.boxes
    openApp(
      '/cofrinhos',
      routes({
        'GET /api/savings': withBoxes([{ ...first!, unseparatedCents: -2550 }, second!]),
      }),
    )
    const card = await item('Banco')
    const row = within(card).getByRole('group', { name: 'Não separado' })
    const alert = row.querySelector('.alert')
    expect(alert?.textContent).toMatch(/^faltam R\$\s25,50 nas partes$/)
  })

  it('parte de float mostra a fatura e o que falta guardar', async () => {
    openApp('/cofrinhos', routes())
    const row = within(await item('Banco')).getByRole('group', { name: 'Float BB · vence 10/01' })
    expect(row.textContent).toContain('BB · falta guardar')
    expect(row.textContent).toContain('330,00')
  })

  it('parte de float com sobra mostra a sobra; parte zerada aparece normalmente', async () => {
    const [first, second] = savings.boxes
    const surplus = {
      ...floatPart,
      amountCents: 0,
      invoice: { ...floatInvoice, toSaveCents: 0, surplusCents: 1500 },
    }
    openApp(
      '/cofrinhos',
      routes({
        'GET /api/savings': withBoxes([{ ...first!, parts: [surplus] }, second!]),
      }),
    )
    const row = within(await item('Banco')).getByRole('group', { name: 'Float BB · vence 10/01' })
    expect(row.textContent).toContain('BB · sobra')
    expect(row.textContent).toContain('15,00')
    expect(row.textContent).toContain('0,00')
  })

  it('Nova caixinha abre o formulário e salva em centavos', async () => {
    const user = userEvent.setup()
    const { writes } = openApp(
      '/cofrinhos',
      routes({ 'POST /api/savings': { status: 201, body: {} } }),
    )
    await user.click(await screen.findByRole('button', { name: 'Nova caixinha' }))
    const form = screen.getByRole('form', { name: 'Nova caixinha' })
    await user.type(within(form).getByLabelText('Descrição'), 'Reforma')
    await user.selectOptions(within(form).getByLabelText('Conta'), 'a2')
    await user.type(within(form).getByLabelText('Saldo (R$)'), '1.234,56')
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
    expect(await screen.findByText('Caixinha salva.')).toBeDefined()
  })

  it('aceita saldo zero', async () => {
    const user = userEvent.setup()
    const { writes } = openApp(
      '/cofrinhos',
      routes({ 'POST /api/savings': { status: 201, body: {} } }),
    )
    await user.click(await screen.findByRole('button', { name: 'Nova caixinha' }))
    const form = screen.getByRole('form', { name: 'Nova caixinha' })
    await user.type(within(form).getByLabelText('Descrição'), 'Vazio')
    await user.selectOptions(within(form).getByLabelText('Conta'), 'a1')
    await user.type(within(form).getByLabelText('Saldo (R$)'), '0')
    await user.click(within(form).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]!.body).toMatchObject({ amountCents: 0 })
  })

  it('editar a caixinha muda nome, conta e observação, sem mexer no saldo', async () => {
    const user = userEvent.setup()
    const { writes } = openApp(
      '/cofrinhos',
      routes({ 'PUT /api/savings/b1': { status: 200, body: {} } }),
    )
    await user.click(await screen.findByRole('button', { name: 'Editar caixinha Banco' }))
    const form = screen.getByRole('form', { name: 'Editar caixinha' })
    expect(within(form).queryByLabelText('Saldo (R$)')).toBeNull()
    expect(within(form).getByLabelText<HTMLSelectElement>('Conta').value).toBe('a1')
    const name = within(form).getByLabelText('Descrição')
    await user.clear(name)
    await user.type(name, 'Banco PicPay')
    await user.click(within(form).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ method: 'PUT', path: '/api/savings/b1' })
    expect(writes[0]!.body).toMatchObject({ name: 'Banco PicPay', accountId: 'a1' })
  })

  it('caixinha numa conta que não está na lista abre com "Escolha a conta"', async () => {
    const user = userEvent.setup()
    const [first, second] = savings.boxes
    openApp(
      '/cofrinhos',
      routes({
        'GET /api/savings': withBoxes([{ ...first!, accountId: 'arquivada' }, second!]),
      }),
    )
    await user.click(await screen.findByRole('button', { name: 'Editar caixinha Banco' }))
    const form = screen.getByRole('form', { name: 'Editar caixinha' })
    expect(within(form).getByLabelText<HTMLSelectElement>('Conta').value).toBe('')
  })

  it('Atualizar saldo manda PUT /balance com valor e data', async () => {
    const user = userEvent.setup()
    const { writes } = openApp(
      '/cofrinhos',
      routes({ 'PUT /api/savings/b1/balance': { status: 200, body: {} } }),
    )
    await user.click(await screen.findByRole('button', { name: 'Atualizar saldo Banco' }))
    const form = screen.getByRole('form', { name: 'Atualizar saldo' })
    expect(within(form).getByLabelText<HTMLInputElement>('Saldo (R$)').value).toBe('3320,00')
    expect(within(form).getByLabelText<HTMLInputElement>('Data').value).toBe(todayLocal())
    const value = within(form).getByLabelText('Saldo (R$)')
    await user.clear(value)
    await user.type(value, '3000')
    await user.click(within(form).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ method: 'PUT', path: '/api/savings/b1/balance' })
    expect(writes[0]!.body).toMatchObject({ amountCents: 300_000, updatedOn: todayLocal() })
    expect(await screen.findByText('Saldo atualizado.')).toBeDefined()
  })

  it('Nova parte cria a parte na caixinha', async () => {
    const user = userEvent.setup()
    const { writes } = openApp(
      '/cofrinhos',
      routes({ 'POST /api/savings/b1/parts': { status: 201, body: {} } }),
    )
    await user.click(await screen.findByRole('button', { name: 'Nova parte Banco' }))
    const form = screen.getByRole('form', { name: 'Nova parte' })
    await user.type(within(form).getByLabelText('Nome'), 'Dízimo')
    await user.type(within(form).getByLabelText('Valor (R$)'), '190')
    await user.click(within(form).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ method: 'POST', path: '/api/savings/b1/parts' })
    expect(writes[0]!.body).toEqual({ name: 'Dízimo', amountCents: 19_000 })
    expect(await screen.findByText('Parte salva.')).toBeDefined()
  })

  it('editar parte traz os dados e salva com PUT /parts/:id', async () => {
    const user = userEvent.setup()
    const { writes } = openApp(
      '/cofrinhos',
      routes({ 'PUT /api/parts/p1': { status: 200, body: {} } }),
    )
    await user.click(await screen.findByRole('button', { name: 'Editar parte Emergência' }))
    const form = screen.getByRole('form', { name: 'Editar parte' })
    expect(within(form).getByLabelText<HTMLInputElement>('Valor (R$)').value).toBe('3000,00')
    expect(within(form).getByLabelText<HTMLInputElement>('Observação').value).toBe('seis meses')
    const value = within(form).getByLabelText('Valor (R$)')
    await user.clear(value)
    await user.type(value, '2900')
    await user.click(within(form).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ method: 'PUT', path: '/api/parts/p1' })
    expect(writes[0]!.body).toMatchObject({ name: 'Emergência', amountCents: 290_000 })
  })

  it('Mover entre partes oferece o "Não separado" e manda POST /move', async () => {
    const user = userEvent.setup()
    const { writes } = openApp(
      '/cofrinhos',
      routes({ 'POST /api/savings/b1/move': { status: 200, body: {} } }),
    )
    await user.click(await screen.findByRole('button', { name: 'Mover entre partes Banco' }))
    const form = screen.getByRole('form', { name: 'Mover entre partes' })
    const from = within(form).getByLabelText<HTMLSelectElement>('De')
    expect([...from.options].map((o) => o.text)).toEqual([
      'Emergência',
      'Float BB · vence 10/01',
      'Reserva',
      'Não separado',
    ])
    await user.selectOptions(from, 'p1')
    await user.selectOptions(within(form).getByLabelText('Para'), '')
    await user.type(within(form).getByLabelText('Valor (R$)'), '100')
    await user.click(within(form).getByRole('button', { name: 'Mover' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ method: 'POST', path: '/api/savings/b1/move' })
    expect(writes[0]!.body).toEqual({ fromPartId: 'p1', toPartId: null, amountCents: 10_000 })
    expect(await screen.findByText('Valor movido.')).toBeDefined()
  })

  it('mover mostra o erro quando a origem não tem o valor', async () => {
    const user = userEvent.setup()
    openApp(
      '/cofrinhos',
      routes({
        'POST /api/savings/b1/move': {
          status: 409,
          body: { error: { code: 'EXCEEDS_PART', message: 'A parte não tem esse valor.' } },
        },
      }),
    )
    await user.click(await screen.findByRole('button', { name: 'Mover entre partes Banco' }))
    const form = screen.getByRole('form', { name: 'Mover entre partes' })
    await user.selectOptions(within(form).getByLabelText('De'), 'p3')
    await user.selectOptions(within(form).getByLabelText('Para'), 'p1')
    await user.type(within(form).getByLabelText('Valor (R$)'), '999')
    await user.click(within(form).getByRole('button', { name: 'Mover' }))
    expect(await within(form).findByText('A parte não tem esse valor.')).toBeDefined()
  })

  it('arquivar a parte pede confirmação e oferece desfazer', async () => {
    const user = userEvent.setup()
    const confirm = vi.fn(() => true)
    vi.stubGlobal('confirm', confirm)
    const { writes } = openApp(
      '/cofrinhos',
      routes({
        'POST /api/parts/p3/archive': { status: 204 },
        'POST /api/undo': { status: 200, body: {} },
      }),
    )
    await user.click(await screen.findByRole('button', { name: 'Arquivar parte Reserva' }))
    expect(confirm).toHaveBeenCalled()
    expect(await screen.findByText('Parte arquivada.')).toBeDefined()
    expect(writes[0]).toMatchObject({ method: 'POST', path: '/api/parts/p3/archive' })
    await user.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(await screen.findByText('Desfeito.')).toBeDefined()
    expect(writes[1]).toMatchObject({ method: 'POST', path: '/api/undo' })
  })

  it('arquivar a caixinha pede confirmação e oferece desfazer', async () => {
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
    await user.click(await screen.findByRole('button', { name: 'Arquivar caixinha Banco' }))
    expect(confirm).toHaveBeenCalled()
    expect(await screen.findByText('Caixinha arquivada.')).toBeDefined()
    expect(writes[0]).toMatchObject({ method: 'POST', path: '/api/savings/b1/archive' })
    await user.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(await screen.findByText('Desfeito.')).toBeDefined()
    expect(writes[1]).toMatchObject({ method: 'POST', path: '/api/undo' })
  })

  it('não arquiva se a confirmação for recusada', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('confirm', () => false)
    const { writes } = openApp('/cofrinhos', routes())
    await user.click(await screen.findByRole('button', { name: 'Arquivar caixinha Banco' }))
    expect(writes).toHaveLength(0)
  })

  it('sem nenhuma conta, leva ao cadastro', async () => {
    openApp('/cofrinhos', routes({ 'GET /api/accounts': { status: 200, body: [] } }))
    const link = await screen.findByRole('link', { name: 'Cadastre uma conta' })
    expect(link.getAttribute('href')).toBe('/cadastros')
    expect(screen.queryByRole('button', { name: 'Nova caixinha' })).toBeNull()
  })

  it('esconde os valores com "esconder valores"', async () => {
    localStorage.setItem('fluxo:ocultar-valores', '1')
    openApp('/cofrinhos', routes())
    await item('Banco')
    expect(document.body.textContent).not.toContain('3.000,00')
    expect(document.body.textContent).not.toContain('6.120,00')
    expect(document.body.textContent).not.toContain('330,00')
    expect(document.body.textContent).toContain('R$ ••••')
  })
})
