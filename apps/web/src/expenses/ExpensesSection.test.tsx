import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App.js'
import { fakeApi, session } from '../test/fake-api.js'

const card = { id: 'c1', name: 'BB', aliases: [], closingDay: 3, dueDay: 10, archivedAt: null }
const expense = (over: object) => ({
  id: 'e0',
  cardId: 'c1',
  cardName: 'BB',
  description: 'Mercado',
  merchant: null,
  totalCents: 5000,
  purchaseDate: '2026-12-10',
  note: null,
  createdAt: '2026-12-10T12:00:00.000Z',
  ...over,
})

type Post = { cardId: string; description: string; totalCents: number; purchaseDate: string }

function setup(onPost: (body: Post) => Promise<{ status: number; body: unknown }>) {
  const posts: Post[] = []
  fakeApi(async (path, init) => {
    if (path === '/api/auth/refresh') return session()
    if (path === '/api/cards') return { status: 200, body: [card] }
    if (path.startsWith('/api/expenses') && init.method === 'POST') {
      const body = JSON.parse(init.body as string) as Post
      posts.push(body)
      return onPost(body)
    }
    return { status: 200, body: [expense({})] }
  })
  render(
    <MemoryRouter initialEntries={['/']}>
      <App />
    </MemoryRouter>,
  )
  return posts
}

async function fill(user: ReturnType<typeof userEvent.setup>, amount = '10,98') {
  await user.type(await screen.findByLabelText('Descrição'), 'Uber para casa')
  await user.type(screen.getByLabelText('Valor (R$)'), amount)
}

afterEach(() => vi.unstubAllGlobals())

describe('gastos', () => {
  it('mostra os gastos existentes', async () => {
    setup(() => Promise.resolve({ status: 201, body: {} }))
    expect(await screen.findByText('Mercado')).toBeDefined()
  })

  it('dois cliques rápidos em Salvar fazem um só POST, e o gasto vai para o topo', async () => {
    let finish = () => {}
    const posts = setup(
      (body) =>
        new Promise((done) => {
          finish = () =>
            done({
              status: 201,
              body: expense({
                id: 'e1',
                description: body.description,
                totalCents: body.totalCents,
              }),
            })
        }),
    )
    const user = userEvent.setup()
    await fill(user)
    const save = screen.getByRole('button', { name: 'Salvar' })

    await user.dblClick(save)
    expect((save as HTMLButtonElement).disabled).toBe(true)
    finish()

    await waitFor(() => expect(screen.getAllByRole('listitem')[0]?.textContent).toContain('Uber'))
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({ cardId: 'c1', totalCents: 1098 })
    expect(posts[0]?.purchaseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('erro da API mantém o que foi digitado e mostra a mensagem', async () => {
    setup(() =>
      Promise.resolve({
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'Cartão não encontrado.' } },
      }),
    )
    const user = userEvent.setup()
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect((await screen.findByRole('alert')).textContent).toBe('Cartão não encontrado.')
    expect(screen.getByLabelText<HTMLInputElement>('Descrição').value).toBe('Uber para casa')
    expect(screen.getByLabelText<HTMLInputElement>('Valor (R$)').value).toBe('10,98')
  })

  it('valor inválido não chama a API', async () => {
    const posts = setup(() => Promise.resolve({ status: 201, body: {} }))
    const user = userEvent.setup()
    await fill(user, 'abc')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect((await screen.findByRole('alert')).textContent).toContain('valor')
    expect(posts).toHaveLength(0)
  })
})
