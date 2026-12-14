import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openApp } from '../test/fake-finance.js'

const taxi = {
  key: 'taxi',
  description: 'Táxi',
  count: 4,
  totalCents: 8600,
  lastDate: '2026-12-10',
  ids: ['e1', 'e2', 'e3', 'e4'],
}
const bakery = {
  key: 'padaria',
  description: 'Padaria',
  count: 2,
  totalCents: 800,
  lastDate: '2026-12-03',
  ids: ['e5', 'e6'],
}
const coffee = {
  key: 'cafe',
  description: 'Café',
  count: 1,
  totalCents: 950,
  lastDate: '2026-12-01',
  ids: ['e7'],
}
const transport = { id: 'g1', name: 'Transporte', kind: 'EXPENSE' }
const routes = {
  'GET /api/expenses/uncategorized': { status: 200, body: [taxi, bakery, coffee] },
  'GET /api/categories?kind=EXPENSE': { status: 200, body: [transport] },
}
const UNDO = 'POST /api/undo'

const box = (name: RegExp | string) => screen.findByRole<HTMLInputElement>('checkbox', { name })
async function choose(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('option', { name: 'Transporte' })
  await user.selectOptions(screen.getByLabelText('Categoria'), 'g1')
}
const uncategorizedLoads = (calls: string[]) =>
  calls.filter((url) => url === '/api/expenses/uncategorized').length

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('classificar gastos', () => {
  it('lista as descrições com quantidade, último dia e valor, e usa o título da tela', async () => {
    openApp('/classificar', routes)
    const row = await box(/Táxi/)
    const text = row.closest('label')!.textContent.replace(/\s/g, ' ')
    expect(text).toContain('4 gastos · último em 10/12/2026')
    expect(text).toContain('R$ 86,00')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Classificar gastos')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Classificar' }).disabled).toBe(
      true,
    )
  })

  it('busca, seleciona os mostrados e classifica com os ids certos', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/classificar', {
      ...routes,
      'POST /api/expenses/categorize': { status: 200, body: { count: 2 } },
    })
    await box(/Táxi/)
    await user.type(screen.getByLabelText('Buscar'), 'PADA')
    expect(screen.queryByRole('checkbox', { name: /Táxi/ })).toBeNull()
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar o 1 mostrado' }))
    await choose(user)
    await user.click(screen.getByRole('button', { name: 'Classificar 2 gastos' }))

    await waitFor(() =>
      expect(writes).toMatchObject([
        {
          method: 'POST',
          path: '/api/expenses/categorize',
          body: { categoryId: 'g1', ids: ['e5', 'e6'] },
        },
      ]),
    )
    expect((await screen.findByRole('status')).textContent).toContain('2 gastos em Transporte.')
  })

  it('a seleção sobrevive à busca e o botão conta também os escondidos', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/classificar', {
      ...routes,
      'POST /api/expenses/categorize': { status: 200, body: { count: 6 } },
    })
    await user.click(await box(/Táxi/))
    await user.type(screen.getByLabelText('Buscar'), 'padaria')
    await user.click(await box(/Padaria/))
    await choose(user)
    await user.clear(screen.getByLabelText('Buscar'))
    expect((await box(/Táxi/)).checked).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Classificar 6 gastos' }))
    await waitFor(() =>
      expect(writes[0]!.body).toMatchObject({ ids: ['e1', 'e2', 'e3', 'e4', 'e5', 'e6'] }),
    )
  })

  it('"Selecionar os mostrados" marca só os mostrados e desmarcar tira só eles', async () => {
    const user = userEvent.setup()
    openApp('/classificar', routes)
    await user.click(await box(/Café/))
    await user.type(screen.getByLabelText('Buscar'), 'pa')
    const all = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Selecionar o 1 mostrado' })
    expect(all.checked).toBe(false)
    await user.click(all)
    expect(all.checked).toBe(true)
    await user.click(all)
    expect(all.checked).toBe(false)
    await user.clear(screen.getByLabelText('Buscar'))
    expect((await box(/Café/)).checked).toBe(true)
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', { name: 'Selecionar os 3 mostrados' }).checked,
    ).toBe(false)
  })

  it('depois de classificar recarrega a lista, esvazia a seleção e mantém a categoria', async () => {
    const user = userEvent.setup()
    const { calls } = openApp('/classificar', {
      ...routes,
      'POST /api/expenses/categorize': { status: 200, body: { count: 4 } },
    })
    await user.click(await box(/Táxi/))
    await choose(user)
    await user.click(screen.getByRole('button', { name: 'Classificar 4 gastos' }))
    await screen.findByText('4 gastos em Transporte.')
    await waitFor(() => expect(uncategorizedLoads(calls)).toBe(2))
    expect((await box(/Táxi/)).checked).toBe(false)
    expect(screen.getByLabelText<HTMLSelectElement>('Categoria').value).toBe('g1')
  })

  it('desfazer reverte e recarrega a lista', async () => {
    const user = userEvent.setup()
    const { writes, calls } = openApp('/classificar', {
      ...routes,
      'POST /api/expenses/categorize': { status: 200, body: { count: 1 } },
      [UNDO]: { status: 200, body: {} },
    })
    await user.click(await box(/Café/))
    await choose(user)
    await user.click(screen.getByRole('button', { name: 'Classificar 1 gasto' }))
    await screen.findByText('1 gasto em Transporte.')
    await waitFor(() => expect(uncategorizedLoads(calls)).toBe(2))
    await user.click(screen.getByRole('button', { name: 'Desfazer' }))
    await screen.findByText('Desfeito.')
    expect(writes.map((write) => write.path)).toEqual(['/api/expenses/categorize', '/api/undo'])
    await waitFor(() => expect(uncategorizedLoads(calls)).toBe(3))
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
  })

  it('quando nada mudou avisa sem oferecer desfazer', async () => {
    const user = userEvent.setup()
    openApp('/classificar', {
      ...routes,
      'POST /api/expenses/categorize': { status: 200, body: { count: 0 } },
    })
    await user.click(await box(/Táxi/))
    await choose(user)
    await user.click(screen.getByRole('button', { name: 'Classificar 4 gastos' }))
    await screen.findByText('Esses gastos já tinham categoria.')
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
  })

  it('sem gastos sem categoria mostra o aviso e o link da análise', async () => {
    openApp('/classificar', {
      ...routes,
      'GET /api/expenses/uncategorized': { status: 200, body: [] },
    })
    expect(await screen.findByText(/Todos os gastos têm categoria/)).toBeDefined()
    expect(
      screen.getByRole<HTMLAnchorElement>('link', { name: 'Ver a análise' }).getAttribute('href'),
    ).toBe('/analise')
    expect(screen.queryByLabelText('Buscar')).toBeNull()
  })

  it('mostra o erro da lista com a opção de tentar de novo', async () => {
    openApp('/classificar', {
      ...routes,
      'GET /api/expenses/uncategorized': {
        status: 500,
        body: { error: { code: 'X', message: 'Falhou.' } },
      },
    })
    expect((await screen.findByRole('alert')).textContent).toBe('Falhou.')
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeDefined()
  })

  it('cria as categorias sugeridas só quando não há categoria de gasto', async () => {
    const user = userEvent.setup()
    let created = false
    const { writes } = openApp('/classificar', {
      ...routes,
      'GET /api/categories?kind=EXPENSE': () =>
        Promise.resolve({
          status: 200,
          body: created ? [transport] : [],
        }),
      'POST /api/categories/defaults': () => {
        created = true
        return Promise.resolve({ status: 200, body: [transport] })
      },
    })
    await user.click(
      await screen.findByRole('button', { name: 'Criar as 10 categorias sugeridas' }),
    )
    expect(writes.map((write) => write.path)).toEqual(['/api/categories/defaults'])
    expect(await screen.findByRole('option', { name: 'Transporte' })).toBeDefined()
    expect(screen.queryByRole('button', { name: /categorias sugeridas/ })).toBeNull()
  })

  it('não oferece as sugeridas quando já existe categoria', async () => {
    openApp('/classificar', routes)
    await box(/Táxi/)
    await screen.findByRole('option', { name: 'Transporte' })
    expect(screen.queryByRole('button', { name: /categorias sugeridas/ })).toBeNull()
  })

  it('recarga que falha depois de classificar mantém o aviso com Desfazer', async () => {
    const user = userEvent.setup()
    let loads = 0
    openApp('/classificar', {
      ...routes,
      'GET /api/expenses/uncategorized': () => {
        loads += 1
        return Promise.resolve(
          loads === 1
            ? { status: 200, body: [coffee] }
            : { status: 500, body: { error: { code: 'X', message: 'Falhou.' } } },
        )
      },
      'POST /api/expenses/categorize': { status: 200, body: { count: 1 } },
    })
    await user.click(await box(/Café/))
    await choose(user)
    await user.click(screen.getByRole('button', { name: 'Classificar 1 gasto' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Falhou.')
    expect(screen.getByText('1 gasto em Transporte.')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeDefined()
  })

  it('criar a primeira categoria pelo campo esconde o aviso de sem categorias', async () => {
    const user = userEvent.setup()
    let created = false
    openApp('/classificar', {
      ...routes,
      'GET /api/categories?kind=EXPENSE': () =>
        Promise.resolve({ status: 200, body: created ? [transport] : [] }),
      'POST /api/categories': () => {
        created = true
        return Promise.resolve({ status: 201, body: transport })
      },
    })
    await screen.findByRole('button', { name: 'Criar as 10 categorias sugeridas' })
    await user.selectOptions(screen.getByLabelText('Categoria'), 'Nova categoria…')
    await user.type(screen.getByLabelText('Nome da nova categoria'), 'Transporte')
    await user.click(screen.getByRole('button', { name: 'Criar' }))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /categorias sugeridas/ })).toBeNull(),
    )
  })

  it('Cancelar fica desabilitado enquanto a categoria é criada', async () => {
    const user = userEvent.setup()
    openApp('/classificar', {
      ...routes,
      'POST /api/categories': () => new Promise(() => undefined),
    })
    await screen.findByRole('option', { name: 'Transporte' })
    await user.selectOptions(screen.getByLabelText('Categoria'), 'Nova categoria…')
    await user.type(screen.getByLabelText('Nome da nova categoria'), 'Mercado')
    await user.click(screen.getByRole('button', { name: 'Criar' }))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Cancelar' }).disabled).toBe(true)
  })
})
