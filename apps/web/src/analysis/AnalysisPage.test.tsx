import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App.js'
import { analysis, emptyAnalysis } from '../test/analysis.js'
import { fakeApi, session } from '../test/fake-api.js'
import { openApp } from '../test/fake-finance.js'

const API = '/api/reports/analysis'
const failure = (status: number, message: string) => ({
  status,
  body: { error: { code: 'X', message } },
})
const region = async (name: string) => within(await screen.findByRole('region', { name }))
// Texto de cada linha da tabela; o Intl separa "R$" do número com espaço rígido.
const rows = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .map((row) => [...row.children].map((cell) => cell.textContent.replace(/\s/g, ' ')))
const withSpent = (spent: Partial<typeof analysis.body.spent>) => ({
  status: 200,
  body: { ...analysis.body, spent: { ...analysis.body.spent, ...spent } },
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('análise', () => {
  it('mostra o total devido, as três faixas e o gasto do mês com a variação', async () => {
    openApp('/analise', { [`GET ${API}`]: analysis })
    const owed = await region('Te devem ao todo')
    expect(owed.getByText(/1\.850,00/)).toBeDefined()
    const bands = owed
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling!.textContent.replace(/\s/g, ' ')])
    expect(bands).toEqual([
      ['Meses anteriores', 'R$ 200,00'],
      ['Janeiro', 'R$ 650,00'],
      ['Próximos meses', 'R$ 1.000,00'],
    ])
    const spent = await region('Gasto do mês')
    expect(spent.getByText(/2\.400,00/)).toBeDefined()
    expect(spent.getByText('+R$ 300,00 (+14%) que em dezembro')).toBeDefined()
    const filters = within(screen.getByRole('search', { name: 'Filtrar análise' }))
    expect(filters.getByText('Janeiro de 2027')).toBeDefined()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Análise')
  })

  it.each([
    [{ changeCents: -30000, changePercent: -13 }, '-R$ 300,00 (-13%) que em dezembro'],
    [{ changeCents: 0, changePercent: 0 }, 'Igual a dezembro'],
    [{ changeCents: 100, changePercent: 0 }, '+R$ 1,00 que em dezembro'],
    [
      { previousCents: 0, changeCents: 240000, changePercent: null },
      '+R$ 2.400,00 que em dezembro',
    ],
  ])('descreve a variação %j', async (spent, text) => {
    openApp('/analise', { [`GET ${API}`]: withSpent(spent) })
    expect((await region('Gasto do mês')).getByText(text)).toBeDefined()
  })

  it('cruza pessoas e cartões, e inclui as parcelas futuras ao alternar', async () => {
    openApp('/analise', { [`GET ${API}`]: analysis })
    const debts = await region('Quem me deve')
    expect(debts.getByRole<HTMLInputElement>('radio', { name: 'Até janeiro' }).checked).toBe(true)
    expect(rows(debts.getByRole('table'))).toEqual([
      ['Pessoa', 'Total', 'BB', 'PicPay'],
      ['Ana', 'R$ 450,00', 'R$ 300,00', 'R$ 150,00'],
      ['Bruno', 'R$ 400,00', 'R$ 400,00', '–'],
      ['Total', 'R$ 850,00', 'R$ 700,00', 'R$ 150,00'],
    ])
    await userEvent.setup().click(debts.getByRole('radio', { name: 'Com parcelas futuras' }))
    expect(rows(debts.getByRole('table')).at(-1)).toEqual([
      'Total',
      'R$ 1.850,00',
      'R$ 1.600,00',
      'R$ 250,00',
    ])
  })

  it('o filtro vai para o endereço e para a API', async () => {
    const { calls } = openApp('/analise', {
      [`GET ${API}`]: analysis,
      [`GET ${API}?cardId=c1`]: analysis,
    })
    const user = userEvent.setup()
    await screen.findByRole('option', { name: 'BB' })
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).toBeNull()
    await user.selectOptions(screen.getByLabelText('Cartão'), 'BB')
    await waitFor(() => expect(calls).toContain(`${API}?cardId=c1`))
    await region('Gasto do mês')

    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    await waitFor(() => expect(calls.filter((url) => url === API)).toHaveLength(2))
    expect(screen.getByLabelText<HTMLSelectElement>('Cartão').value).toBe('')
    // O botão sumiu: sem isso, quem usa teclado voltaria ao topo da página.
    expect(document.activeElement).toBe(screen.getByLabelText('Cartão'))
    await region('Gasto do mês')
  })

  it('abre com os filtros do endereço, e limpar mantém o mês', async () => {
    const all = `${API}?month=2027-01&cardId=c1&categoryId=g1&personId=p2`
    const { calls } = openApp('/analise?pessoa=p2&categoria=g1&cartao=c1&mes=2027-01', {
      'GET /api/categories?kind=EXPENSE': {
        status: 200,
        body: [{ id: 'g1', name: 'Mercado', kind: 'EXPENSE' }],
      },
      [`GET ${all}`]: analysis,
      [`GET ${API}?month=2027-01`]: analysis,
    })
    await region('Gasto do mês')
    expect(calls).toContain(all)
    await screen.findByRole('option', { name: 'Mercado' })
    expect(screen.getByLabelText<HTMLSelectElement>('Categoria').value).toBe('g1')
    expect(screen.getByLabelText<HTMLSelectElement>('Pessoa').value).toBe('p2')
    expect(calls).toContain('/api/cards?includeArchived=true')
    expect(calls).toContain('/api/people?includeArchived=true')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Limpar filtros' }))
    await waitFor(() => expect(calls).toContain(`${API}?month=2027-01`))
    await region('Gasto do mês')
  })

  it('sem categorias cadastradas, não mostra o filtro de categoria', async () => {
    openApp('/analise', { [`GET ${API}`]: analysis })
    await region('Gasto do mês')
    await screen.findByRole('option', { name: 'BB' })
    expect(screen.queryByLabelText('Categoria')).toBeNull()
  })

  it('tocar numa pessoa filtra a tela por ela, sem perder o período da tabela', async () => {
    const { calls } = openApp('/analise', {
      [`GET ${API}`]: analysis,
      [`GET ${API}?personId=p2`]: analysis,
    })
    const user = userEvent.setup()
    const debts = await region('Quem me deve')
    await user.click(debts.getByRole('radio', { name: 'Com parcelas futuras' }))
    await user.click(debts.getByRole('button', { name: 'Ana' }))
    await waitFor(() => expect(calls).toContain(`${API}?personId=p2`))
    expect(document.activeElement).toBe(screen.getByLabelText('Pessoa'))
    const future = (await region('Quem me deve')).getByRole<HTMLInputElement>('radio', {
      name: 'Com parcelas futuras',
    })
    expect(future.checked).toBe(true)
    expect(screen.getByLabelText<HTMLSelectElement>('Pessoa').value).toBe('p2')
  })

  it('com a pessoa Eu, explica que não há dívida', async () => {
    openApp('/analise?pessoa=p1', { [`GET ${API}?personId=p1`]: emptyAnalysis })
    expect(
      await screen.findByText('Você está vendo só os seus gastos. Ninguém deve nada aqui.'),
    ).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('as setas andam um mês, e os filtros ficam na tela enquanto carrega', async () => {
    const { calls } = openApp('/analise?mes=2027-01', {
      [`GET ${API}?month=2027-01`]: analysis,
      [`GET ${API}?month=2026-12`]: () => new Promise(() => {}),
    })
    await region('Gasto do mês')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Mês anterior' }))
    await waitFor(() => expect(calls).toContain(`${API}?month=2026-12`))
    expect(screen.getByText('Dezembro de 2026')).toBeDefined()
    expect(screen.getByRole('status').textContent).toBe('Carregando…')
    expect(screen.getByLabelText('Cartão')).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Gasto do mês' })).toBeNull()
  })

  it('sem saber o mês, as setas esperam; depois partem do mês da API', async () => {
    let answer: (reply: typeof analysis) => void = () => {}
    const { calls } = openApp('/analise', {
      [`GET ${API}`]: () => new Promise((resolve) => (answer = resolve)),
      [`GET ${API}?month=2027-02`]: analysis,
    })
    const next = await screen.findByRole<HTMLButtonElement>('button', { name: 'Próximo mês' })
    expect(next.disabled).toBe(true)
    await waitFor(() => expect(calls).toContain(API))
    answer(analysis)
    await region('Gasto do mês')
    await userEvent.setup().click(next)
    await waitFor(() => expect(calls).toContain(`${API}?month=2027-02`))
    await region('Gasto do mês')
  })

  it('mês inválido no endereço abre o mês inicial', async () => {
    const { calls } = openApp('/analise?mes=2027-13', { [`GET ${API}`]: analysis })
    await region('Gasto do mês')
    expect(calls).toContain(API)
  })

  it('trocar um filtro tira do endereço o mês inválido', async () => {
    const Address = () => <output>{useLocation().search}</output>
    fakeApi((url) => {
      if (url === '/api/auth/refresh') return Promise.resolve(session())
      return Promise.resolve(url.startsWith(API) ? analysis : { status: 200, body: [] })
    })
    render(
      <MemoryRouter initialEntries={['/analise?mes=2027-13']}>
        <App />
        <Address />
      </MemoryRouter>,
    )
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Ana' }))
    expect(await screen.findByText('?pessoa=p2')).toBeDefined()
    await region('Gasto do mês')
  })

  it('filtro que não existe mais mostra o erro e deixa limpar', async () => {
    openApp('/analise?cartao=sumiu', {
      [`GET ${API}?cardId=sumiu`]: failure(404, 'Cartão não encontrado.'),
      [`GET ${API}`]: analysis,
    })
    expect((await screen.findByRole('alert')).textContent).toBe('Cartão não encontrado.')
    // O campo não pode dizer "Todos" com um filtro valendo.
    expect(screen.getByLabelText<HTMLSelectElement>('Cartão').value).toBe('sumiu')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Limpar filtros' }))
    await region('Gasto do mês')
  })

  it('falha nas opções dos filtros não esconde a análise', async () => {
    let fail = true
    openApp('/analise', {
      [`GET ${API}`]: analysis,
      'GET /api/cards?includeArchived=true': () =>
        Promise.resolve(
          fail
            ? failure(500, 'Erro interno.')
            : { status: 200, body: [{ id: 'c9', name: 'Antigo', aliases: [] }] },
        ),
    })
    await region('Quem me deve')
    expect((await screen.findByRole('alert')).textContent).toBe('Erro interno.')
    fail = false
    await userEvent.setup().click(screen.getByRole('button', { name: 'Recarregar filtros' }))
    expect(await screen.findByRole('option', { name: 'Antigo' })).toBeDefined()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('mês sem faturas avisa em cada bloco e mantém as setas', async () => {
    openApp('/analise', { [`GET ${API}`]: emptyAnalysis })
    expect((await region('Te devem ao todo')).getByText('Nenhuma dívida em aberto.')).toBeDefined()
    expect((await region('Gasto do mês')).getByText('Nenhum gasto em janeiro.')).toBeDefined()
    expect((await region('Quem me deve')).getByText('Nenhuma dívida até janeiro.')).toBeDefined()
    for (const name of ['Mês anterior', 'Próximo mês']) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(false)
    }
  })

  it('com os valores ocultos, nem valores nem porcentagem aparecem', async () => {
    openApp('/analise', { [`GET ${API}`]: analysis })
    await region('Gasto do mês')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ocultar valores' }))
    expect(document.body.textContent).not.toMatch(/\d,\d\d|%|[+–-]|que em|Igual/)
    expect((await region('Quem me deve')).getByRole('button', { name: 'Ana' })).toBeDefined()
  })

  it.each([
    [0, null],
    [1, '1 gasto sem categoria. Classificar'],
    [12, '12 gastos sem categoria. Classificar'],
  ])('com %i gastos sem categoria o aviso é %j', async (uncategorizedCount, text) => {
    openApp('/analise', {
      [`GET ${API}`]: { status: 200, body: { ...analysis.body, uncategorizedCount } },
    })
    await region('Gasto do mês')
    const link = screen.queryByRole('link', { name: 'Classificar' })
    if (text === null) return expect(link).toBeNull()
    expect(link!.getAttribute('href')).toBe('/classificar')
    expect(link!.parentElement!.textContent).toBe(text)
  })
})
