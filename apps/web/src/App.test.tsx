import { render, screen } from '@testing-library/react'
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

afterEach(() => vi.unstubAllGlobals())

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
})
