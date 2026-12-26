import { StrictMode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from './App.js'
import { fakeApi, session, unauthorized } from './test/fake-api.js'
import { overview } from './test/overview.js'

const open = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )

const fillLogin = async () => {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('E-mail'), 'a@example.com')
  await user.type(screen.getByLabelText('Senha'), 'senha-ficticia-123')
  await user.click(screen.getByRole('button', { name: 'Entrar' }))
  return user
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('App', () => {
  it('com sessão válida, abre a tela inicial', async () => {
    fakeApi((path) => {
      if (path === '/api/auth/refresh') return session()
      return path === '/api/overview' ? overview : { status: 200, body: [] }
    })
    open()
    expect(await screen.findByRole('heading', { name: /Fluxo/ })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Sair' })).toBeDefined()
  })

  it('sem sessão, vai para o login', async () => {
    fakeApi(() => unauthorized)
    open()
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull()
  })

  it('senha errada mostra a mensagem da API', async () => {
    fakeApi((path) =>
      path === '/api/auth/login'
        ? {
            status: 401,
            body: { error: { code: 'INVALID_CREDENTIALS', message: 'E-mail ou senha inválidos.' } },
          }
        : unauthorized,
    )
    open('/login')
    await fillLogin()
    expect((await screen.findByRole('alert')).textContent).toBe('E-mail ou senha inválidos.')
  })

  it('entra, não guarda nada no navegador e sai', async () => {
    const calls = fakeApi((path) => {
      if (path === '/api/auth/login') return session()
      if (path === '/api/auth/logout') return { status: 204 }
      if (path === '/api/overview') return overview
      return path === '/api/auth/refresh' ? unauthorized : { status: 200, body: [] }
    })
    open('/login')
    const user = await fillLogin()

    await user.click(await screen.findByRole('button', { name: 'Sair' }))

    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeDefined()
    expect(calls).toContain('/api/auth/logout')
    expect(localStorage.length + sessionStorage.length).toBe(0)
  })

  it('no StrictMode, a abertura não roda em dobro', async () => {
    const calls = fakeApi((path) => {
      if (path === '/api/auth/refresh') return session()
      return path === '/api/overview' ? overview : { status: 200, body: [] }
    })

    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </StrictMode>,
    )

    expect(await screen.findByRole('heading', { name: /Fluxo/ })).toBeDefined()
    expect(calls.filter((p) => p === '/api/health')).toHaveLength(1)
    expect(calls.filter((p) => p === '/api/auth/refresh')).toHaveLength(1)
  })

  it('após 90 s sem resposta em rota protegida, mostra Tentar de novo e entra na mesma rota quando volta', async () => {
    vi.useFakeTimers()
    let online = false
    fakeApi((path) => {
      if (!online) return { status: 503 }
      if (path === '/api/health') return { status: 200, body: { status: 'ok' } }
      if (path === '/api/auth/refresh') return session()
      return { status: 200, body: [] }
    })

    open('/cadastros')
    expect(screen.getByRole('status')).toBeDefined()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000)
    })

    expect(screen.getByRole('alert')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Entrar' })).toBeNull()

    online = true
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(screen.getByRole('status')).toBeDefined()

    vi.useRealTimers()
    expect(await screen.findByRole('heading', { name: 'Cadastros' })).toBeDefined()
  })

  it('após 90 s sem resposta no /login, mostra Tentar de novo e recupera quando volta', async () => {
    vi.useFakeTimers()
    let online = false
    fakeApi((path) => {
      if (!online) return { status: 503 }
      if (path === '/api/health') return { status: 200, body: { status: 'ok' } }
      return unauthorized
    })

    open('/login')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000)
    })

    expect(screen.getByRole('alert')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Entrar' })).toBeNull()

    online = true
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(screen.getByRole('status')).toBeDefined()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDefined()
  })

  it('com o app aberto, renovação indisponível mantém a tela, o que foi digitado e mostra o erro do servidor', async () => {
    let refreshCount = 0
    fakeApi((path) => {
      if (path === '/api/auth/refresh') {
        refreshCount++
        if (refreshCount === 1) return session()
        return {
          status: 502,
          body: { error: { code: 'BAD_GATEWAY', message: 'Servidor reiniciando.' } },
        }
      }
      if (path === '/api/agent/command') return unauthorized
      return path === '/api/overview' ? overview : { status: 200, body: [] }
    })

    open('/')
    const input = await screen.findByLabelText<HTMLInputElement>('Comando')
    const user = userEvent.setup()
    await user.type(input, 'cafe 12 no nubank')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    expect((await screen.findByRole('alert')).textContent).toBe('Servidor reiniciando.')
    expect(screen.queryByRole('button', { name: 'Entrar' })).toBeNull()
    expect(input.value).toBe('cafe 12 no nubank')
  })
})
