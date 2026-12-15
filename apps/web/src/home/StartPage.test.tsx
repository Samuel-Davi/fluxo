import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openApp } from '../test/fake-finance.js'
import { overview } from '../test/overview.js'

const home = { 'GET /api/overview': overview }
const deck = async () => within(await screen.findByRole('region', { name: 'Seus cartões' }))

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('início', () => {
  it('mostra quanto falta em todos os cartões, como a API calculou', async () => {
    openApp('/', home)
    const total = await screen.findByRole('region', { name: 'Falta pagar' })
    expect(total.textContent).toContain('2 cartões')
    expect(total.textContent).toContain('90,00')
    expect(total.textContent).toContain('BB, 10/01/2999')
  })

  it('avisa das faturas que vencem e leva à fatura', async () => {
    const reminders = [
      {
        invoiceId: 'i1',
        cardName: 'BB',
        dueDate: '2999-01-10',
        daysLeft: 1,
        takeOutCents: 0,
        boxName: null,
        payCents: 30_000,
      },
    ]
    openApp('/', {
      'GET /api/overview': { status: 200, body: { ...overview.body, reminders } },
    })
    const link = await within(
      await screen.findByRole('region', { name: 'Vencimentos' }),
    ).findByRole('link')
    expect(link.textContent?.replaceAll('\u00a0', ' ')).toBe('BB vence amanhã: pague R$ 300,00.')
    expect(link.getAttribute('href')).toBe('/faturas?fatura=i1')
  })

  it('cada cartão mostra o que falta e abre a própria fatura', async () => {
    openApp('/', home)
    const cards = await deck()
    const bb = cards.getByRole('link', { name: /BB/ })
    expect(bb.textContent).toContain('75,00')
    expect(bb.getAttribute('href')).toBe('/faturas?fatura=i1')
    const bar = within(bb).getByRole('progressbar', { name: 'Pago da fatura' })
    expect(bar.getAttribute('aria-valuenow')).toBe('25')
    expect(cards.getByRole('link', { name: /PicPay/ }).getAttribute('href')).toBe(
      '/faturas?fatura=i2',
    )
  })

  it('os últimos gastos acompanham o cartão escolhido no carrossel', async () => {
    const { calls } = openApp('/', home)
    const cards = await deck()
    await waitFor(() => expect(calls).toContain('/api/expenses?limit=4&cardId=c1'))
    await userEvent.setup().click(cards.getByRole('button', { name: 'Mostrar PicPay' }))
    await waitFor(() => expect(calls).toContain('/api/expenses?limit=4&cardId=c2'))
    expect(screen.getByRole('heading', { name: 'Gastos · PicPay' })).toBeDefined()
  })

  it('muda a ordem dos cartões e volta ao primeiro', async () => {
    let cards = overview.body.cards
    const { writes } = openApp('/', {
      'GET /api/overview': () =>
        Promise.resolve({ status: 200, body: { ...overview.body, cards } }),
      'PUT /api/cards/order': () => {
        cards = [...cards].reverse()
        return Promise.resolve({ status: 204 })
      },
    })
    const user = userEvent.setup()
    await user.click((await deck()).getByRole('button', { name: 'Mostrar PicPay' }))
    await user.click(screen.getByRole('button', { name: 'Ordenar cartões' }))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Subir BB' }).disabled).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Subir PicPay' }))
    await user.click(screen.getByRole('button', { name: 'Salvar ordem' }))

    await waitFor(async () =>
      expect((await deck()).getAllByRole('link')[0]!.textContent).toContain('PicPay'),
    )
    expect(writes[0]).toMatchObject({ method: 'PUT', body: { cardIds: ['c2', 'c1'] } })
    expect(await screen.findByRole('heading', { name: 'Gastos · PicPay' })).toBeDefined()
    // O próximo vencimento continua sendo pela data, não pela ordem.
    expect(screen.getByRole('region', { name: 'Falta pagar' }).textContent).toContain(
      'BB, 10/01/2999',
    )
  })

  it('mostra o total de cada pessoa e, ao abrir, as faturas com Quitar', async () => {
    openApp('/', home)
    const owed = within(await screen.findByRole('region', { name: 'Quem te deve' }))
    expect(owed.getByText('Até Janeiro de 2999')).toBeDefined()
    const summary = owed.getByText('Ana').closest('summary')!
    expect(summary.textContent).toContain('25,00')
    await userEvent.setup().click(summary)
    const settle = owed.getByRole('link', { name: 'Quitar Ana no PicPay' })
    expect(settle.getAttribute('href')).toBe('/faturas?fatura=i2&responsavel=p2')
    expect(settle.closest('li')!.textContent).toContain('PicPay')
  })

  it('Ver análise abre no mesmo mês', async () => {
    openApp('/', home)
    const owed = within(await screen.findByRole('region', { name: 'Quem te deve' }))
    expect(owed.getByRole('link', { name: 'Ver análise' }).getAttribute('href')).toBe(
      '/analise?mes=2999-01',
    )
  })

  it('o gráfico mostra o valor da semana escolhida', async () => {
    openApp('/', home)
    const chart = within(await screen.findByRole('region', { name: 'Gastos por semana' }))
    await userEvent.setup().click(chart.getByRole('button', { name: /8 a 14/ }))
    expect(chart.getByRole('status').textContent).toContain('123,00')
  })

  it('com os valores ocultos, barra e gráfico não revelam nada', async () => {
    openApp('/', home)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Ocultar valores' }))
    const bar = (await deck()).getAllByRole('progressbar')[0]!
    expect(bar.getAttribute('aria-valuenow')).toBeNull()
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('0%')
    const chart = within(screen.getByRole('region', { name: 'Gastos por semana' }))
    const heights = chart
      .getAllByRole('button')
      .map((b) => (b.firstElementChild as HTMLElement).style.height)
    expect(new Set(heights).size).toBe(1)
    const owed = within(screen.getByRole('region', { name: 'Quem te deve' }))
    const summary = owed.getByText('Ana').closest('summary')!
    await userEvent.setup().click(summary)
    expect(summary.textContent).toContain('R$ ••••')
    const invoice = owed.getByRole('link', { name: 'Quitar Ana no PicPay' }).closest('li')!
    expect(invoice.textContent).toContain('R$ ••••')
    expect(document.body.textContent).not.toMatch(/90,00|75,00|25,00|123,00/)
  })

  it('tocar no cartão leva às faturas, na fatura dele', async () => {
    const { calls } = openApp('/', home)
    await userEvent.setup().click((await deck()).getByRole('link', { name: /PicPay/ }))
    expect(await screen.findByRole('heading', { name: 'Faturas' })).toBeDefined()
    await waitFor(() => expect(calls).toContain('/api/invoices'))
  })

  it('sem faturas, avisa', async () => {
    openApp('/', {
      'GET /api/overview': {
        status: 200,
        body: {
          ...overview.body,
          cards: [],
          owed: { month: '2026-12', totalCents: 0, people: [] },
        },
      },
    })
    expect(await screen.findByText('Nenhuma fatura ainda.')).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Quem te deve' })).toBeNull()
  })

  it('falha no resumo não esconde os gastos e permite tentar de novo', async () => {
    let fail = true
    openApp('/', {
      'GET /api/overview': () =>
        Promise.resolve(
          fail
            ? { status: 500, body: { error: { code: 'X', message: 'Erro interno.' } } }
            : overview,
        ),
    })
    const user = userEvent.setup()
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' })
    expect(await screen.findByText('Nenhum gasto ainda.')).toBeDefined()
    fail = false
    await user.click(retry)
    expect(await screen.findByRole('region', { name: 'Falta pagar' })).toBeDefined()
  })

  it('o rodapé leva às telas principais', async () => {
    openApp('/', {})
    const main = within(await screen.findByRole('navigation', { name: 'Principal' }))
    expect(main.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Início', '/'],
      ['Faturas', '/faturas'],
      ['Análise', '/analise'],
      ['Novo gasto', '/gasto'],
      ['Extrato', '/gastos'],
      ['Caixinhas', '/cofrinhos'],
    ])
    await userEvent.setup().click(main.getByRole('link', { name: 'Novo gasto' }))
    expect(await screen.findByLabelText('Valor (R$)')).toBeDefined()
    expect(main.getByRole('link', { name: 'Novo gasto' }).getAttribute('aria-current')).toBe('page')
  })

  it('Extrato troca entre gastos e entradas e fica marcada nos dois', async () => {
    openApp('/gastos', {
      'GET /api/accounts': { status: 200, body: [{ id: 'a1', name: 'Conta', kind: 'CHECKING' }] },
    })
    const user = userEvent.setup()
    const main = within(await screen.findByRole('navigation', { name: 'Principal' }))
    const moves = within(screen.getByRole('navigation', { name: 'Extrato' }))
    expect(moves.getByRole('link', { name: 'Gastos' }).getAttribute('aria-current')).toBe('page')

    await user.click(moves.getByRole('link', { name: 'Entradas' }))
    expect(await screen.findByRole('heading', { name: 'Nova entrada' })).toBeDefined()
    expect(moves.getByRole('link', { name: 'Entradas' }).getAttribute('aria-current')).toBe('page')
    expect(main.getByRole('link', { name: 'Extrato' }).getAttribute('aria-current')).toBe('page')
  })
})
