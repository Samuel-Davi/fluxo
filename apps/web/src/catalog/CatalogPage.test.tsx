import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { card, openApp, people } from '../test/fake-finance.js'

const cards = { 'GET /api/cards': { status: 200, body: [{ ...card, aliases: ['bb'] }] } }
// Espera o formulário, que só aparece depois que a lista chega.
async function section(name: string) {
  const region = within(await screen.findByRole('region', { name }))
  await region.findByLabelText('Nome')
  return region
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('cadastros', () => {
  it('abre pelo botão Cadastros do cabeçalho', async () => {
    openApp('/', {})
    await userEvent.setup().click(await screen.findByRole('link', { name: 'Cadastros' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Cadastros' })).toBeDefined()
  })

  it('lista os cartões com os dias e os apelidos, e as pessoas', async () => {
    openApp('/cadastros', cards)
    const list = await section('Cartões')
    expect(list.getByRole('listitem').textContent).toContain('Fecha dia 3 · vence dia 10')
    expect(list.getByRole('listitem').textContent).toContain('bb')
    expect((await section('Pessoas')).getAllByRole('listitem')).toHaveLength(2)
  })

  it('cadastra um cartão, separando os apelidos por vírgula', async () => {
    const { writes, calls } = openApp('/cadastros', {
      'POST /api/cards': { status: 201, body: card },
    })
    const user = userEvent.setup()
    const list = await section('Cartões')
    await user.type(list.getByLabelText('Nome'), 'PicPay')
    await user.type(list.getByLabelText('Dia do fechamento'), '8')
    await user.type(list.getByLabelText('Dia do vencimento'), '15')
    await user.type(list.getByLabelText(/Apelidos/), 'picpay, pic pay , ')
    await user.click(list.getByRole('button', { name: 'Adicionar cartão' }))

    await waitFor(() =>
      expect(writes).toMatchObject([
        {
          method: 'POST',
          path: '/api/cards',
          body: { name: 'PicPay', closingDay: 8, dueDay: 15, aliases: ['picpay', 'pic pay'] },
        },
      ]),
    )
    await waitFor(() => expect(calls.filter((url) => url === '/api/cards')).toHaveLength(3))
    expect(list.getByLabelText<HTMLInputElement>('Nome').value).toBe('')
  })

  it('edita um cartão e avisa que as faturas criadas não mudam', async () => {
    const { writes } = openApp('/cadastros', {
      ...cards,
      'PATCH /api/cards/c1': { status: 200, body: card },
    })
    const user = userEvent.setup()
    const list = await section('Cartões')
    await user.click(list.getByRole('button', { name: 'Editar BB' }))
    const form = within(list.getByRole('form', { name: 'Editar BB' }))
    expect(form.getByText(/atualiza as faturas que ainda não fecharam/)).toBeDefined()
    await user.clear(form.getByLabelText('Dia do vencimento'))
    await user.type(form.getByLabelText('Dia do vencimento'), '12')
    await user.click(form.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(writes).toMatchObject([
        {
          method: 'PATCH',
          path: '/api/cards/c1',
          body: { name: 'BB', closingDay: 3, dueDay: 12, aliases: ['bb'] },
        },
      ]),
    )
    await waitFor(() => expect(list.queryByRole('form', { name: 'Editar BB' })).toBeNull())
  })

  it('só arquiva depois de confirmar', async () => {
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.stubGlobal('confirm', confirm)
    const { writes } = openApp('/cadastros', {
      'POST /api/cards/c1/archive': { status: 200, body: card },
    })
    const user = userEvent.setup()
    const archive = (await section('Cartões')).getByRole('button', { name: 'Arquivar BB' })

    await user.click(archive)
    expect(writes).toHaveLength(0)
    await user.click(archive)
    await waitFor(() =>
      expect(writes).toMatchObject([{ method: 'POST', path: '/api/cards/c1/archive' }]),
    )
  })

  it('cadastra uma pessoa, e "Eu" não pode ser arquivada', async () => {
    const { writes } = openApp('/cadastros', {
      'POST /api/people': { status: 201, body: people[1] },
    })
    const user = userEvent.setup()
    const list = await section('Pessoas')
    expect(list.queryByRole('button', { name: 'Arquivar Eu' })).toBeNull()
    expect(list.getByRole('button', { name: 'Arquivar Ana' })).toBeDefined()
    await user.type(list.getByLabelText('Nome'), 'Bruno')
    await user.click(list.getByRole('button', { name: 'Adicionar pessoa' }))
    await waitFor(() =>
      expect(writes).toMatchObject([
        { method: 'POST', path: '/api/people', body: { name: 'Bruno', aliases: [] } },
      ]),
    )
  })

  it('mostra o erro da API e mantém o que foi digitado', async () => {
    openApp('/cadastros', {
      'POST /api/cards': {
        status: 409,
        body: { error: { code: 'NAME_TAKEN', message: 'Já existe um cartão com esse nome.' } },
      },
    })
    const user = userEvent.setup()
    const list = await section('Cartões')
    await user.type(list.getByLabelText('Nome'), 'BB')
    await user.type(list.getByLabelText('Dia do fechamento'), '3')
    await user.type(list.getByLabelText('Dia do vencimento'), '10')
    await user.click(list.getByRole('button', { name: 'Adicionar cartão' }))
    expect((await list.findByRole('alert')).textContent).toContain('Já existe um cartão')
    expect(list.getByLabelText<HTMLInputElement>('Nome').value).toBe('BB')
  })

  describe('categorias', () => {
    const transport = { id: 'g1', name: 'Transporte', kind: 'EXPENSE' }
    const list = { 'GET /api/categories?kind=EXPENSE': { status: 200, body: [transport] } }

    it('adiciona uma categoria de gasto e não oferece desfazer', async () => {
      const { writes } = openApp('/cadastros', {
        ...list,
        'POST /api/categories': { status: 201, body: transport },
      })
      const user = userEvent.setup()
      const region = await section('Categorias')
      expect(region.getByRole('listitem').textContent).toContain('Transporte')
      await user.type(region.getByLabelText('Nome'), 'Mercado')
      await user.click(region.getByRole('button', { name: 'Adicionar categoria' }))
      await waitFor(() =>
        expect(writes).toMatchObject([
          { method: 'POST', path: '/api/categories', body: { name: 'Mercado', kind: 'EXPENSE' } },
        ]),
      )
      await waitFor(() => expect(region.getByLabelText<HTMLInputElement>('Nome').value).toBe(''))
      expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
      expect(region.queryByRole('button', { name: /Arquivar|Excluir/ })).toBeNull()
    })

    it('renomeia uma categoria', async () => {
      const { writes } = openApp('/cadastros', {
        ...list,
        'PATCH /api/categories/g1': { status: 200, body: transport },
      })
      const user = userEvent.setup()
      const region = await section('Categorias')
      await user.click(region.getByRole('button', { name: 'Editar Transporte' }))
      const form = within(region.getByRole('form', { name: 'Editar Transporte' }))
      await user.clear(form.getByLabelText('Nome'))
      await user.type(form.getByLabelText('Nome'), 'Locomoção')
      await user.click(form.getByRole('button', { name: 'Salvar' }))
      await waitFor(() =>
        expect(writes).toMatchObject([
          { method: 'PATCH', path: '/api/categories/g1', body: { name: 'Locomoção' } },
        ]),
      )
      await waitFor(() =>
        expect(region.queryByRole('form', { name: 'Editar Transporte' })).toBeNull(),
      )
      expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
    })

    it('nome repetido mostra o erro da API', async () => {
      openApp('/cadastros', {
        ...list,
        'POST /api/categories': {
          status: 409,
          body: {
            error: { code: 'NAME_TAKEN', message: 'Já existe uma categoria com esse nome.' },
          },
        },
      })
      const user = userEvent.setup()
      const region = await section('Categorias')
      await user.type(region.getByLabelText('Nome'), 'Transporte')
      await user.click(region.getByRole('button', { name: 'Adicionar categoria' }))
      expect((await region.findByRole('alert')).textContent).toContain('Já existe uma categoria')
    })

    it('sem categorias oferece as sugeridas', async () => {
      const { writes } = openApp('/cadastros', {
        'POST /api/categories/defaults': { status: 200, body: [transport] },
      })
      const user = userEvent.setup()
      const region = await section('Categorias')
      await user.click(region.getByRole('button', { name: 'Criar as 10 categorias sugeridas' }))
      await waitFor(() => expect(writes).toMatchObject([{ path: '/api/categories/defaults' }]))
    })
  })

  describe('contas', () => {
    const savings = { id: 'a1', name: 'Poupança Teste', kind: 'SAVINGS' }
    const list = { 'GET /api/accounts': { status: 200, body: [savings] } }

    it('lista as contas com o tipo', async () => {
      openApp('/cadastros', list)
      const region = await section('Contas')
      expect(region.getByRole('listitem').textContent).toContain('Poupança Teste')
      expect(region.getByRole('listitem').textContent).toContain('Poupança')
    })

    it('cria uma conta com nome e tipo', async () => {
      const { writes } = openApp('/cadastros', {
        ...list,
        'POST /api/accounts': { status: 201, body: savings },
      })
      const user = userEvent.setup()
      const region = await section('Contas')
      expect(region.getByLabelText<HTMLSelectElement>('Tipo').value).toBe('SAVINGS')
      await user.type(region.getByLabelText('Nome'), 'Carteira Teste')
      await user.selectOptions(region.getByLabelText('Tipo'), 'WALLET')
      await user.click(region.getByRole('button', { name: 'Adicionar conta' }))
      await waitFor(() =>
        expect(writes).toMatchObject([
          {
            method: 'POST',
            path: '/api/accounts',
            body: { name: 'Carteira Teste', kind: 'WALLET' },
          },
        ]),
      )
      await waitFor(() => expect(region.getByLabelText<HTMLInputElement>('Nome').value).toBe(''))
    })

    it('só arquiva depois de confirmar', async () => {
      const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
      vi.stubGlobal('confirm', confirm)
      const { writes } = openApp('/cadastros', {
        ...list,
        'POST /api/accounts/a1/archive': { status: 204 },
      })
      const user = userEvent.setup()
      const archive = (await section('Contas')).getByRole('button', {
        name: 'Arquivar Poupança Teste',
      })
      await user.click(archive)
      expect(writes).toHaveLength(0)
      await user.click(archive)
      await waitFor(() =>
        expect(writes).toMatchObject([{ method: 'POST', path: '/api/accounts/a1/archive' }]),
      )
    })

    it('mostra o erro quando a conta está em uso', async () => {
      vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
      openApp('/cadastros', {
        ...list,
        'POST /api/accounts/a1/archive': {
          status: 409,
          body: {
            error: { code: 'ACCOUNT_IN_USE', message: 'Conta em uso pelo cofrinho Viagem.' },
          },
        },
      })
      const region = await section('Contas')
      await userEvent.setup().click(region.getByRole('button', { name: 'Arquivar Poupança Teste' }))
      expect((await region.findByRole('alert')).textContent).toContain('cofrinho Viagem')
    })
  })
})
