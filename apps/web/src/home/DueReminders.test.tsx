import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Overview } from '../lib/types.js'
import { HideValuesContext } from '../ui/hideValues.js'
import { DueReminders } from './DueReminders.js'

type Reminder = Overview['reminders'][number]
const reminder = (extra: Partial<Reminder>): Reminder => ({
  invoiceId: 'i1',
  cardName: 'BB',
  dueDate: '2999-01-10',
  daysLeft: 2,
  takeOutCents: 26_950,
  boxName: 'Conta Banco',
  payCents: 30_000,
  ...extra,
})

function show(reminders: Reminder[], hidden = false) {
  render(
    <HideValuesContext.Provider value={{ hidden, toggle: () => {} }}>
      <MemoryRouter>
        <DueReminders reminders={reminders} />
      </MemoryRouter>
    </HideValuesContext.Provider>,
  )
  return screen.queryAllByRole('link').map((link) => ({
    text: link.textContent.replaceAll(' ', ' '),
    href: link.getAttribute('href'),
  }))
}

describe('avisos de vencimento', () => {
  it('diz quanto tirar da caixinha e quanto pagar, e leva à fatura', () => {
    expect(show([reminder({})])).toEqual([
      {
        text: 'BB vence em 2 dias: tire R$ 269,50 da caixinha Conta Banco e pague R$ 300,00.',
        href: '/faturas?fatura=i1',
      },
    ])
  })

  it('amanhã, hoje e vencida, no singular e no plural', () => {
    const texts = show([
      reminder({ daysLeft: 1, takeOutCents: 0, boxName: null }),
      reminder({ daysLeft: 0 }),
      reminder({ daysLeft: -1 }),
      reminder({ daysLeft: -2 }),
    ]).map((link) => link.text)
    expect(texts).toEqual([
      'BB vence amanhã: pague R$ 300,00.',
      'BB vence hoje: tire R$ 269,50 da caixinha Conta Banco e pague R$ 300,00.',
      'BB venceu há 1 dia: tire R$ 269,50 da caixinha Conta Banco e pague R$ 300,00.',
      'BB venceu há 2 dias: tire R$ 269,50 da caixinha Conta Banco e pague R$ 300,00.',
    ])
  })

  it('com caixinha mas nada a tirar, só manda pagar', () => {
    expect(show([reminder({ takeOutCents: 0 })])[0]!.text).toBe(
      'BB vence em 2 dias: pague R$ 300,00.',
    )
  })

  it('esconde os valores quando pedido', () => {
    expect(show([reminder({})], true)[0]!.text).toBe(
      'BB vence em 2 dias: tire R$ •••• da caixinha Conta Banco e pague R$ ••••.',
    )
  })

  it('sem avisos, não mostra nada', () => {
    expect(show([])).toEqual([])
    expect(screen.queryByRole('region', { name: 'Vencimentos' })).toBeNull()
  })
})
