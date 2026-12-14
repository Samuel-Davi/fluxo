import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { analysis, emptyAnalysis } from '../test/analysis.js'
import { openApp } from '../test/fake-finance.js'
import { HideValuesContext } from '../ui/hideValues.js'
import { CategoryChart } from './CategoryChart.js'
import { MonthChart } from './MonthChart.js'
import { TopExpenses } from './TopExpenses.js'

const { month, people, months, top } = analysis.body
const categories = [
  { key: 'g1', label: 'Mercado', totalCents: 1000, cells: [700, 300, 0] },
  { key: 'none', label: 'Sem categoria', totalCents: 500, cells: [0, 0, 500] },
]
const clean = (text: string | null) => (text ?? '').replace(/\s/g, ' ')
const rows = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .map((row) => [...row.children].map((cell) => clean(cell.textContent)))
const stacks = (name: string) => [
  ...screen.getByRole('region', { name }).querySelectorAll<HTMLElement>('.stack'),
]
const colors = (stack: HTMLElement) =>
  [...stack.children].map((part) => (part as HTMLElement).style.background)

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('gráficos da análise', () => {
  it('a legenda e a tabela trazem cada pessoa e valor', async () => {
    openApp('/analise', { 'GET /api/reports/analysis': analysis })
    const user = userEvent.setup()
    const open = async (name: string) => {
      const chart = within(await screen.findByRole('region', { name }))
      const legend = within(chart.getByRole('list', { name: 'Legenda' }))
      expect(legend.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Eu',
        'Ana',
        'Bruno',
      ])
      await user.click(chart.getByText('Ver tabela'))
      return rows(chart.getByRole('table'))
    }
    expect(await open('Com o que gastam')).toEqual([
      ['Categoria', 'Eu', 'Ana', 'Bruno', 'Total'],
      ['Sem categoria', 'R$ 1.550,00', 'R$ 450,00', 'R$ 400,00', 'R$ 2.400,00'],
    ])
    const byMonth = await open('Mês a mês')
    expect(byMonth).toHaveLength(7)
    expect(byMonth[1]).toEqual(['Agosto de 2026', '–', '–', '–', '–'])
    expect(byMonth[6]).toEqual([
      'Janeiro de 2027',
      'R$ 1.550,00',
      'R$ 450,00',
      'R$ 400,00',
      'R$ 2.400,00',
    ])
  })

  it('a maior categoria ocupa a largura toda e as outras são proporcionais', () => {
    render(
      <CategoryChart expensesPath={String} month={month} people={people} categories={categories} />,
    )
    const bars = stacks('Com o que gastam')
    expect(bars.map((bar) => bar.style.width)).toEqual(['100%', '50%'])
    // Parte zerada não é desenhada, e a cor continua sendo a da pessoa.
    expect(bars.map(colors)).toEqual([['var(--series-1)', 'var(--series-2)'], ['var(--series-3)']])
    expect(screen.getAllByText(/10,00/)[0]!.closest('[aria-hidden]')).toBeNull()
  })

  it('"Outras pessoas" usa sempre a sexta cor', () => {
    const withOthers = [people[0]!, { key: 'others', label: 'Outras pessoas' }]
    const line = { key: 'g1', label: 'Mercado', totalCents: 1000, cells: [700, 300] }
    render(
      <CategoryChart expensesPath={String} month={month} people={withOthers} categories={[line]} />,
    )
    expect(colors(stacks('Com o que gastam')[0]!)).toEqual(['var(--series-1)', 'var(--series-6)'])
  })

  it('as colunas são proporcionais ao maior mês e dizem o ano', () => {
    render(<MonthChart people={people} months={months} />)
    const heights = stacks('Mês a mês').map((column) => parseFloat(column.style.height))
    expect(heights.slice(0, 4)).toEqual([0, 0, 0, 0])
    expect(heights[4]! / heights[5]!).toBeCloseTo(210000 / 240000)
    const columns = within(screen.getByRole('list', { name: 'Total por mês' }))
    expect(columns.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'ago/260',
      'set/260',
      'out/260',
      'nov/260',
      'dez/262.100',
      'jan/272.400',
    ])
  })

  it('com os valores ocultos, barras e colunas são iguais', () => {
    const { container } = render(
      <HideValuesContext.Provider value={{ hidden: true, toggle: () => {} }}>
        <CategoryChart
          expensesPath={String}
          month={month}
          people={people}
          categories={categories}
        />
        <MonthChart people={people} months={months} />
        <TopExpenses month={month} top={top} />
      </HideValuesContext.Provider>,
    )
    for (const name of ['Com o que gastam', 'Mês a mês']) {
      const drawn = stacks(name).map((stack) => stack.outerHTML)
      expect(drawn.length).toBeGreaterThan(1)
      expect(new Set(drawn).size).toBe(1)
      expect(stacks(name)[0]!.children).toHaveLength(1)
    }
    // Nem o traço das partes zeradas pode aparecer.
    expect(container.textContent).not.toMatch(/\d,\d\d|\d\.\d{3}|–/)
    expect(container.innerHTML).not.toContain('--series-')
    expect(screen.getByText('Mercado', { selector: 'span' })).toBeDefined()
  })

  it('lista os maiores gastos com cartão, parcela e pessoas', () => {
    const single = {
      ...top[0]!,
      installmentId: 'n2',
      description: 'Feira',
      cardName: 'PicPay',
      number: 1,
      installmentCount: 1,
      amountCents: 4500,
      people: ['Bruno'],
    }
    render(<TopExpenses month={month} top={[...top, single]} />)
    const section = within(screen.getByRole('region', { name: 'Maiores gastos do mês' }))
    expect(section.getAllByRole('listitem').map((item) => clean(item.textContent))).toEqual([
      'NotebookR$ 600,00BB · 2/10 · Ana, Eu · 05/12/2026',
      'FeiraR$ 45,00PicPay · Bruno · 05/12/2026',
    ])
  })

  it('tocar numa categoria abre os gastos dela, e num gasto, a compra inteira', async () => {
    const notebook = top[0]!
    const { calls } = openApp('/analise?pessoa=p2', {
      'GET /api/reports/analysis?personId=p2': analysis,
      'GET /api/reports/analysis/expenses?month=2027-01&categoryId=none&personId=p2': {
        status: 200,
        body: [{ ...notebook, installmentId: 'n9', description: 'Feira', amountCents: 4500 }],
      },
      'GET /api/expenses/e1': {
        status: 200,
        body: {
          id: 'e1',
          categoryName: null,
          merchant: null,
          note: 'Com garantia',
          totalCents: 600000,
          installmentCount: 2,
          shares: [{ personId: 'p2', personName: 'Ana', amountCents: 600000 }],
          installments: [
            { id: 'i1', number: 1, amountCents: 300000, dueDate: '2026-12-10', shares: [] },
            { id: 'i2', number: 2, amountCents: 300000, dueDate: '2027-01-10', shares: [] },
          ],
        },
      },
    })
    const user = userEvent.setup()
    const chart = within(await screen.findByRole('region', { name: 'Com o que gastam' }))
    expect(calls.some((url) => url.includes('/expenses'))).toBe(false) // só busca ao tocar

    await user.click(chart.getByText('Sem categoria', { selector: 'span' }))
    await user.click(await chart.findByText('Feira'))
    expect(await chart.findByText('Com garantia')).toBeDefined()
    expect(
      clean(chart.getByText(/2\/2 · vence 10\/01\/2027/).parentElement!.textContent),
    ).toContain('R$ 3.000,00')

    const biggest = within(screen.getByRole('region', { name: 'Maiores gastos do mês' }))
    await user.click(biggest.getByText('Notebook'))
    expect(await biggest.findByText('Divisão da compra')).toBeDefined()
  })

  it('"Outras" não abre, porque junta várias categorias', () => {
    const line = { key: 'others', label: 'Outras', totalCents: 1000, cells: [700, 300, 0] }
    render(
      <CategoryChart expensesPath={String} month={month} people={people} categories={[line]} />,
    )
    expect(screen.getByText('Outras', { selector: 'span' }).closest('summary')).toBeNull()
  })

  it('sem gastos, avisa em vez de desenhar', async () => {
    openApp('/analise', { 'GET /api/reports/analysis': emptyAnalysis })
    for (const [name, text] of [
      ['Com o que gastam', 'Nenhum gasto em janeiro.'],
      ['Maiores gastos do mês', 'Nenhum gasto em janeiro.'],
      ['Mês a mês', 'Nenhum gasto de ago/26 a jan/27.'],
    ] as const) {
      const block = within(await screen.findByRole('region', { name }))
      expect(block.getByText(text)).toBeDefined()
      expect(block.queryByText('Ver tabela')).toBeNull()
      expect(block.queryByRole('list')).toBeNull()
    }
  })
})
