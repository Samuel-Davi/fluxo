import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { openApp } from '../test/fake-finance.js'

const ok = (body: unknown) => ({ status: 200, body })
const pending = ok({
  status: 'pending',
  id: 'a1',
  message: 'Lançar Uber, R$ 10,98, no BB, hoje. Confirma?',
  expiresAt: '2026-12-14T12:02:00Z',
})
const notUnderstood = (fields: object) =>
  ok({ status: 'not_understood', message: 'Não entendi.', fields })

async function say(text: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByRole('textbox', { name: 'Comando' }), text)
  await user.click(screen.getByRole('button', { name: 'Enviar' }))
  return user
}
const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value
const spaces = (text: string | null) => (text ?? '').replace(/\s/g, ' ')

describe('campo de comando', () => {
  it('mostra o resumo e só grava depois de Confirmar', async () => {
    const app = openApp('/', {
      'POST /api/agent/command': pending,
      'POST /api/agent/pending/a1/confirm': ok({ message: 'Gasto lançado.' }),
    })
    const user = await say('gastei 10,98 de uber no bb')

    expect(await screen.findByText(/Confirma\?/)).toBeTruthy()
    expect(app.writes.map((w) => w.body)).toEqual([{ text: 'gastei 10,98 de uber no bb' }])
    const reads = () => app.calls.filter((path) => path === '/api/overview').length
    const before = reads()

    await user.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(await screen.findByText('Gasto lançado.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull()
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Comando' }).value).toBe('')
    await waitFor(() => expect(reads()).toBeGreaterThan(before)) // a tela se atualiza
  })

  it('cancela', async () => {
    const app = openApp('/', {
      'POST /api/agent/command': pending,
      'POST /api/agent/pending/a1/cancel': ok({ message: 'Cancelado.' }),
    })
    const user = await say('gastei 10,98 de uber no bb')
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }))

    expect(await screen.findByText('Cancelado.')).toBeTruthy()
    expect(app.writes.at(-1)!.path).toBe('/api/agent/pending/a1/cancel')
  })

  it('pedido expirado: avisa e tira o botão', async () => {
    openApp('/', {
      'POST /api/agent/command': pending,
      'POST /api/agent/pending/a1/confirm': {
        status: 409,
        body: {
          error: { code: 'PENDING_EXPIRED', message: 'O pedido expirou. Repita o comando.' },
        },
      },
    })
    const user = await say('gastei 10,98 de uber no bb')
    await user.click(await screen.findByRole('button', { name: 'Confirmar' }))

    expect((await screen.findByRole('alert')).textContent).toContain('O pedido expirou')
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull()
  })

  it('na dúvida, cada opção é um botão que faz a chamada pronta', async () => {
    const args = { card: 'BB', amountCents: 1000 }
    const app = openApp('/', {
      'POST /api/agent/command': ok({
        status: 'clarify',
        message: 'De qual cartão?',
        options: [{ label: 'BB', tool: 'create_card_expense', args }],
      }),
      'POST /api/agent/actions': pending,
    })
    const user = await say('gastei 10 de uber')
    await user.click(await screen.findByRole('button', { name: 'BB' }))

    expect(await screen.findByRole('button', { name: 'Confirmar' })).toBeTruthy()
    expect(app.writes.at(-1)).toMatchObject({
      path: '/api/agent/actions',
      body: { tool: 'create_card_expense', args },
    })
  })

  it('pergunta é respondida na hora, e some com "ocultar valores"', async () => {
    openApp('/', {
      'POST /api/agent/command': ok({ status: 'answer', message: 'Você gastou R$ 1.234,56.' }),
    })
    const user = await say('quanto gastei')
    const answer = await screen.findByText(/Você gastou/)
    expect(spaces(answer.textContent)).toBe('Você gastou R$ 1.234,56.')

    await user.click(screen.getByRole('button', { name: 'Ocultar valores' }))

    expect(spaces(answer.textContent)).toBe('Você gastou R$ ••••.')
  })

  it('não entendeu um gasto: abre o formulário com o que reconheceu', async () => {
    openApp('/', {
      'POST /api/agent/command': notUnderstood({
        card: 'bb',
        description: 'Uber',
        amountCents: 1098,
        date: '2026-12-10',
      }),
    })
    await say('uber 10,98 bb dia 10')

    await screen.findByLabelText('Valor (R$)')
    expect(value('Valor (R$)')).toBe('10,98')
    expect(value('Descrição')).toBe('Uber')
    expect(value('Cartão')).toBe('c1')
    expect(value('Data')).toBe('2026-12-10')
    expect(screen.getByText(/Confira antes de salvar/)).toBeTruthy()
  })

  it('não entendeu nada: fica na tela e oferece o formulário', async () => {
    openApp('/', { 'POST /api/agent/command': notUnderstood({}) })
    await say('bom dia')

    expect(await screen.findByText('Não entendi.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Preencher o formulário' }).getAttribute('href')).toBe(
      '/gasto',
    )
  })
})
