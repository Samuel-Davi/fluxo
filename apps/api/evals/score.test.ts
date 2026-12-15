import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { Context, Interpretation } from '../src/core/agent/interpreter.js'
import { createRegistry, type ReadTool, type WriteTool } from '../src/core/agent/registry.js'
import { evaluate, formatReport, parseCases, type Case } from './score.js'

const context: Context = {
  today: '2026-03-15',
  cards: [{ name: 'Banco do Brasil', aliases: ['bb'] }],
  people: [{ name: 'Ana', aliases: ['aninha'] }],
}

const input = z.object({ amountCents: z.int().positive() }).loose()
const write = (name: string): WriteTool<unknown, unknown> => ({
  kind: 'write',
  name,
  description: name,
  input,
  propose: () => Promise.reject(new Error('a medição não propõe')),
  execute: () => Promise.reject(new Error('a medição não grava')),
})
const list: ReadTool<unknown> = {
  kind: 'read',
  name: 'list',
  description: 'lista',
  input: z.object({}),
  run: () => Promise.reject(new Error('a medição não lê')),
}
const tools = createRegistry([write('add'), write('pay'), list])

const call = (tool: string, args: object): Interpretation => ({ kind: 'call', tool, args })
const nothing: Interpretation = { kind: 'not_understood', fields: {} }

async function outcome(expected: Case['expect'], got: Interpretation) {
  const assistant = { tools, interpret: () => Promise.resolve(got) }
  const [result] = await evaluate([{ text: 'frase', expect: expected }], assistant, context)
  return result!.outcome
}

const add = (args: Record<string, unknown>) => ({ tool: 'add', args })

describe('evaluate', () => {
  it('separa acerto, não entendeu, ferramenta errada e argumento errado', async () => {
    const expected = add({ amountCents: 100 })
    expect(await outcome(expected, call('add', { amountCents: 100 }))).toBe('hit')
    expect(await outcome(expected, nothing)).toBe('missed')
    expect(await outcome(expected, call('pay', { amountCents: 100 }))).toBe('wrong_tool')
    expect(await outcome(expected, call('add', { amountCents: 200 }))).toBe('wrong_args')
    expect(await outcome(expected, call('add', { amountCents: 100, card: 'bb' }))).toBe(
      'wrong_args',
    )
  })

  it('escrita proposta quando não devia é o pior erro', async () => {
    expect(await outcome(null, nothing)).toBe('hit')
    expect(await outcome(null, call('add', { amountCents: 100 }))).toBe('unwanted_write')
    expect(await outcome(null, call('list', {}))).toBe('wrong_tool')
    const reading = { tool: 'list', args: {} }
    expect(await outcome(reading, call('add', { amountCents: 100 }))).toBe('unwanted_write')
  })

  it('chamada que a ferramenta recusa conta como não entendida, como na rota', async () => {
    expect(await outcome(add({ amountCents: 1 }), call('add', { amountCents: 0 }))).toBe('missed')
    expect(await outcome(null, call('apagar', {}))).toBe('hit')
  })

  it('compara pelo efeito: apelido, acento, maiúscula e valores padrão', async () => {
    const expected = add({ amountCents: 100, card: 'Banco do Brasil', description: 'Pão' })
    const got = call('add', {
      amountCents: 100,
      card: 'bb',
      description: 'pao',
      date: '2026-03-15',
      person: 'eu',
      installments: 1,
    })
    expect(await outcome(expected, got)).toBe('hit')
    expect(
      await outcome(
        add({ amountCents: 100, person: 'Ana' }),
        call('add', { amountCents: 100, person: 'aninha' }),
      ),
    ).toBe('hit')
  })
})

describe('parseCases', () => {
  it('lê uma lista JSON, formatada como o editor quiser', () => {
    const json = `[
      { "text": "a", "expect": null },
      {
        "text": "b",
        "expect": { "tool": "add", "args": {} }
      }
    ]`
    expect(parseCases(json)).toEqual([
      { text: 'a', expect: null },
      { text: 'b', expect: { tool: 'add', args: {} } },
    ])
  })

  it('aponta o item que está errado', () => {
    expect(() => parseCases('[{"text":"a","expect":null},{"text":"b"}]')).toThrow('item 2')
    expect(() => parseCases('não é json')).toThrow('lista JSON')
    expect(() => parseCases('{"text":"a","expect":null}')).toThrow('lista JSON')
  })
})

describe('formatReport', () => {
  it('conta cada resultado e mostra só as frases que falharam', () => {
    const report = formatReport([
      { text: 'certa', expect: null, outcome: 'hit', got: nothing },
      {
        text: 'errada',
        expect: null,
        outcome: 'unwanted_write',
        got: call('add', { amountCents: 100 }),
      },
    ])
    expect(report).toContain('Acerto: 1 de 2 (50%)')
    expect(report).toContain('Propôs escrita que não devia: 1')
    expect(report).toContain('"errada"')
    expect(report).not.toContain('"certa"')
  })
})
