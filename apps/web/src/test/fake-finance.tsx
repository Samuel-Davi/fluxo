import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { App } from '../App.js'
import { fakeApi, session } from './fake-api.js'

export const card = {
  id: 'c1',
  name: 'BB',
  aliases: [],
  closingDay: 3,
  dueDay: 10,
  archivedAt: null,
}
export const people = [
  { id: 'p1', name: 'Eu', aliases: [], isSelf: true, archivedAt: null },
  { id: 'p2', name: 'Ana', aliases: [], isSelf: false, archivedAt: null },
]

const emptyOverview = {
  month: '2026-12',
  totalCents: 0,
  paidCents: 0,
  missingCents: 0,
  cards: [],
  owed: { month: '2026-12', totalCents: 0, people: [] },
  reminders: [],
  weeks: [],
}

export type Write = { method: string; path: string; body: unknown; headers: unknown }
type Reply = { status: number; body?: unknown }

// Servidor falso da área financeira: `routes` responde por "MÉTODO /caminho" (com a query).
export function openApp(path: string, routes: Record<string, Reply | (() => Promise<Reply>)>) {
  const writes: Write[] = []
  const calls = fakeApi(async (url, init) => {
    if (url === '/api/auth/refresh') return session()
    const method = init.method ?? 'GET'
    if (method !== 'GET') {
      const body: unknown = init.body ? JSON.parse(init.body as string) : undefined
      writes.push({ method, path: url, body, headers: init.headers })
    }
    const reply = routes[`${method} ${url}`]
    if (reply) return typeof reply === 'function' ? reply() : reply
    if (url.startsWith('/api/cards')) return { status: 200, body: [card] }
    if (url.startsWith('/api/people')) return { status: 200, body: people }
    if (url === '/api/overview') return { status: 200, body: emptyOverview }
    if (method === 'GET') return { status: 200, body: [] }
    return { status: 404, body: { error: { code: 'NOT_FOUND', message: `Sem rota: ${url}` } } }
  })
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
  return { writes, calls }
}
