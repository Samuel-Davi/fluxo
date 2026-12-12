import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BankIcon } from './BankIcon.js'

const badge = (name: string) =>
  render(<BankIcon name={name} />).container.firstElementChild as HTMLElement

describe('ícone do banco', () => {
  it.each([
    ['Nubank', 'nubank'],
    ['Cartão PicPay', 'picpay'],
    ['Mercado Pago', 'mercadopago'],
    ['BB', 'bb'],
    ['Banco do Brasil', 'bb'],
    ['Itaú Black', 'itau'],
    ['bradesco', 'bradesco'],
  ])('reconhece %s pelo nome', (name, bank) => {
    expect(badge(name).dataset.bank).toBe(bank)
  })

  it('usa o logo quando existe e a sigla quando não', () => {
    expect(badge('PicPay').querySelector('svg')).not.toBeNull()
    expect(badge('Bradesco').textContent).toBe('B')
  })

  it('cartão desconhecido mostra a inicial; é só enfeite para o leitor de tela', () => {
    const other = badge('Nuvem Card')
    expect([other.dataset.bank, other.textContent]).toEqual([undefined, 'N'])
    expect(other.getAttribute('aria-hidden')).toBe('true')
  })
})
