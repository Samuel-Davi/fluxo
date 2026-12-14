import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openApp } from '../test/fake-finance.js'
import { descriptionKey } from './descriptionKey.js'

const food = { id: 'g1', name: 'Transporte', kind: 'EXPENSE' }
const market = { id: 'g2', name: 'Mercado', kind: 'EXPENSE' }
const base = {
  'GET /api/categories?kind=EXPENSE': { status: 200, body: [food, market] },
  'GET /api/categories/suggestions': { status: 200, body: [{ key: 'taxi', categoryId: 'g1' }] },
}
const expense = {
  id: 'e1',
  cardId: 'c1',
  cardName: 'BB',
  description: 'Mercado',
  merchant: null,
  totalCents: 5000,
  purchaseDate: '2026-12-10',
  note: null,
  installmentCount: 1,
  categoryId: 'g2',
  categoryName: 'Mercado',
  createdAt: '2026-12-10T12:00:00.000Z',
}
const category = () => screen.findByLabelText<HTMLSelectElement>('Categoria')
const describedBy = (select: HTMLElement) => select.getAttribute('aria-describedby')

afterEach(() => vi.unstubAllGlobals())

describe('descriptionKey', () => {
  it('ignora acento, caixa e espaços repetidos', () => {
    expect(descriptionKey('  TÁXI   Aeroporto ')).toBe('taxi aeroporto')
  })
})

describe('campo Categoria no gasto novo', () => {
  it('sugere pelo histórico ao digitar e explica a origem', async () => {
    const user = userEvent.setup()
    openApp('/gasto', base)
    const select = await category()
    expect(select.value).toBe('')
    await user.type(screen.getByLabelText('Descrição'), 'TÁXI')
    await waitFor(() => expect(select.value).toBe('g1'))
    const hint = document.getElementById(describedBy(select)!)
    expect(hint?.textContent).toBe('Sugerida pelo último gasto igual.')
  })

  it('trocar a descrição atualiza a sugestão e sem histórico volta a "Sem categoria"', async () => {
    const user = userEvent.setup()
    openApp('/gasto', base)
    const select = await category()
    const description = screen.getByLabelText('Descrição')
    await user.type(description, 'taxi')
    await waitFor(() => expect(select.value).toBe('g1'))
    await user.type(description, ' novo')
    expect(select.value).toBe('')
    expect(describedBy(select)).toBeNull()
  })

  it('a escolha à mão não é trocada pela descrição e a dica some', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gasto', {
      ...base,
      'POST /api/expenses': { status: 201, body: {} },
    })
    const select = await category()
    await user.type(screen.getByLabelText('Descrição'), 'taxi')
    await waitFor(() => expect(select.value).toBe('g1'))
    await user.selectOptions(select, 'g2')
    expect(describedBy(select)).toBeNull()
    await user.clear(screen.getByLabelText('Descrição'))
    await user.type(screen.getByLabelText('Descrição'), 'taxi')
    expect(select.value).toBe('g2')

    await user.type(screen.getByLabelText('Valor (R$)'), '10,00')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]!.body).toMatchObject({ categoryId: 'g2' })
  })

  it('a sugestão que chega depois da digitação é aplicada', async () => {
    const user = userEvent.setup()
    let release = () => {}
    const slow = new Promise<void>((resolve) => (release = resolve))
    openApp('/gasto', {
      ...base,
      'GET /api/categories/suggestions': async () => {
        await slow
        return { status: 200, body: [{ key: 'taxi', categoryId: 'g1' }] }
      },
    })
    const select = await category()
    await user.type(screen.getByLabelText('Descrição'), 'taxi')
    expect(select.value).toBe('')
    release()
    await waitFor(() => expect(select.value).toBe('g1'))
  })

  it('sem categoria, o envio omite categoryId', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gasto', {
      ...base,
      'POST /api/expenses': { status: 201, body: {} },
    })
    await user.type(await screen.findByLabelText('Descrição'), 'outro')
    await user.type(screen.getByLabelText('Valor (R$)'), '10,00')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]!.body).not.toHaveProperty('categoryId')
  })

  it('com "Repete todo mês", a sugestão também vale', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gasto', {
      ...base,
      'POST /api/recurring': { status: 201, body: {} },
    })
    const select = await category()
    await user.click(screen.getByRole('checkbox', { name: 'Repete todo mês' }))
    await user.type(screen.getByLabelText('Descrição'), 'taxi')
    await waitFor(() => expect(select.value).toBe('g1'))
    await user.type(screen.getByLabelText('Valor (R$)'), '10,00')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toMatchObject({ path: '/api/recurring', body: { categoryId: 'g1' } })
  })
})

describe('nova categoria', () => {
  it('"Nova categoria…" cria pelo botão, seleciona e não mostra Desfazer', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gasto', {
      ...base,
      'POST /api/categories': { status: 201, body: { id: 'g3', name: 'Lazer', kind: 'EXPENSE' } },
    })
    const select = await category()
    await user.selectOptions(select, 'Nova categoria…')
    const name = screen.getByLabelText('Nome da nova categoria')
    expect(document.activeElement).toBe(name)
    expect(select.value).toBe('')
    await user.type(name, 'Lazer')
    await user.click(screen.getByRole('button', { name: 'Criar' }))

    await waitFor(() => expect(select.value).toBe('g3'))
    expect(writes[0]).toMatchObject({
      method: 'POST',
      path: '/api/categories',
      body: { name: 'Lazer', kind: 'EXPENSE' },
    })
    expect(screen.queryByLabelText('Nome da nova categoria')).toBeNull()
    expect(document.activeElement).toBe(select)
    expect(within(select).getByRole('option', { name: 'Lazer' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
  })

  it('Enter cria a categoria e não envia o gasto', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gasto', {
      ...base,
      'POST /api/categories': { status: 201, body: { id: 'g3', name: 'Lazer', kind: 'EXPENSE' } },
    })
    const select = await category()
    await user.type(screen.getByLabelText('Descrição'), 'cinema')
    await user.type(screen.getByLabelText('Valor (R$)'), '10,00')
    await user.selectOptions(select, 'Nova categoria…')
    await user.type(screen.getByLabelText('Nome da nova categoria'), 'Lazer{Enter}')

    await waitFor(() => expect(select.value).toBe('g3'))
    expect(writes.map((write) => write.path)).toEqual(['/api/categories'])
  })

  it('Cancelar fecha sem criar e devolve o foco ao campo', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gasto', base)
    const select = await category()
    await user.selectOptions(select, 'Nova categoria…')
    await user.type(screen.getByLabelText('Nome da nova categoria'), 'Lazer')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByLabelText('Nome da nova categoria')).toBeNull()
    expect(document.activeElement).toBe(select)
    expect(writes).toHaveLength(0)
  })

  it('nome repetido mostra o erro da API e mantém o campo aberto', async () => {
    const user = userEvent.setup()
    openApp('/gasto', {
      ...base,
      'POST /api/categories': {
        status: 409,
        body: { error: { code: 'CONFLICT', message: 'Já existe uma categoria com esse nome.' } },
      },
    })
    await user.selectOptions(await category(), 'Nova categoria…')
    await user.type(screen.getByLabelText('Nome da nova categoria'), 'Mercado')
    await user.click(screen.getByRole('button', { name: 'Criar' }))
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Já existe uma categoria com esse nome.',
    )
    expect(screen.getByLabelText('Nome da nova categoria')).toBeDefined()
  })

  it('com texto no campo, Salvar não envia o gasto', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gasto', {
      ...base,
      'POST /api/expenses': { status: 201, body: {} },
    })
    await user.type(await screen.findByLabelText('Descrição'), 'cinema')
    await user.type(screen.getByLabelText('Valor (R$)'), '10,00')
    await user.selectOptions(await category(), 'Nova categoria…')
    const name = screen.getByLabelText<HTMLInputElement>('Nome da nova categoria')
    await user.type(name, 'Laz')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(name.validationMessage).toBe('Toque em Criar ou em Cancelar.')
    expect(writes).toHaveLength(0)
  })
})

describe('campo Categoria ao editar', () => {
  const detail = { status: 200, body: { ...expense, shares: [], installments: [] } }
  const edit = {
    'GET /api/expenses': { status: 200, body: [expense] },
    'GET /api/expenses/e1': detail,
    'PATCH /api/expenses/e1': { status: 200, body: expense },
  }

  it('mantém a categoria do gasto e não aplica sugestão', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gastos', {
      ...edit,
      'GET /api/categories/suggestions': {
        status: 200,
        body: [{ key: 'mercado', categoryId: 'g1' }],
      },
    })
    await user.click(await screen.findByRole('button', { name: 'Editar' }))
    const item = within(screen.getByRole('listitem'))
    expect((await item.findByLabelText<HTMLSelectElement>('Categoria')).value).toBe('g2')
    await user.click(item.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]!.body).toMatchObject({ categoryId: 'g2' })
  })

  it('mantém a categoria quando a lista falha, sem parecer "Sem categoria"', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gastos', {
      ...edit,
      'GET /api/categories?kind=EXPENSE': {
        status: 500,
        body: { error: { code: 'X', message: 'Falha ao listar.' } },
      },
    })
    await user.click(await screen.findByRole('button', { name: 'Editar' }))
    const item = within(screen.getByRole('listitem'))
    const select = await item.findByLabelText<HTMLSelectElement>('Categoria')
    expect(await item.findByText('Falha ao listar.')).toBeDefined()
    expect(item.getByRole('button', { name: 'Tentar de novo' })).toBeDefined()
    expect(select.selectedOptions[0]!.textContent).toBe('Categoria atual')
    await user.click(item.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]!.body).toMatchObject({ categoryId: 'g2' })
  })

  it('tirar a categoria manda null', async () => {
    const user = userEvent.setup()
    const { writes } = openApp('/gastos', { ...base, ...edit })
    await user.click(await screen.findByRole('button', { name: 'Editar' }))
    const item = within(screen.getByRole('listitem'))
    await user.selectOptions(await item.findByLabelText('Categoria'), 'Sem categoria')
    await user.click(item.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]!.body).toMatchObject({ categoryId: null })
  })
})
