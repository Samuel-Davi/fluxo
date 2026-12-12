import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openApp } from '../test/fake-finance.js'

const root = () => document.documentElement.dataset.theme
const systemDark = () =>
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

describe('tema', () => {
  it('troca para escuro, lembra a escolha e voltar ao do aparelho a esquece', async () => {
    openApp('/', {})
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Usar tema escuro' }))
    expect(root()).toBe('dark')
    expect({ ...localStorage }).toEqual({ 'fluxo:tema': 'dark' })

    await user.click(screen.getByRole('button', { name: 'Usar tema claro' }))
    expect(root()).toBeUndefined()
    expect(localStorage.length).toBe(0)
  })

  it('com o aparelho no escuro, o botão oferece o claro', async () => {
    systemDark()
    openApp('/', {})
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Usar tema claro' }))
    expect(root()).toBe('light')
    expect({ ...localStorage }).toEqual({ 'fluxo:tema': 'light' })
  })

  it('abre já no tema escolhido antes', async () => {
    localStorage.setItem('fluxo:tema', 'dark')
    openApp('/', {})
    expect(await screen.findByRole('button', { name: 'Usar tema claro' })).toBeDefined()
    expect(root()).toBe('dark')
  })
})
