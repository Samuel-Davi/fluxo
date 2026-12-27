import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { financeAssistant } from '../../modules/finance/agent.js'
import type { LlmClient } from '../llm/gemini.js'
import type { Context } from './interpreter.js'
import { createLlmInterpreter, toolDeclarations } from './llm-interpreter.js'
import { createRegistry, type ReadTool, type WriteTool } from './registry.js'

const sampleContext: Context = {
  today: '2026-03-15',
  cards: [{ name: 'Nubank', aliases: ['nu'] }],
  people: [{ name: 'Bruno', aliases: [] }],
}

function fakeReadTool(name: string): ReadTool<{ amount: number; count?: number }> {
  return {
    kind: 'read',
    name,
    description: `Descrição de ${name}`,
    input: z.object({
      amount: z.number().int().positive().describe('Valor em centavos'),
      count: z.number().int().positive().default(1).describe('Quantidade opcional'),
    }),
    run: () => Promise.resolve('ok'),
  }
}

function fakeWriteTool(name: string): WriteTool<Record<string, never>, Record<string, never>> {
  return {
    kind: 'write',
    name,
    description: `Descrição de ${name}`,
    input: z.object({}).strict(),
    propose: () => Promise.resolve({ payload: {}, summary: 'ok' }),
    execute: () => Promise.resolve('ok'),
  }
}

describe('toolDeclarations', () => {
  it('gera JSON Schema de entrada, sem $schema, mantendo descrições e campos com default opcionais', () => {
    const registry = createRegistry([fakeReadTool('simulate_purchase')])
    const declarations = toolDeclarations(registry)

    expect(declarations).toHaveLength(1)
    const decl = declarations[0]!
    expect(decl.name).toBe('simulate_purchase')
    expect(decl.description).toBe('Descrição de simulate_purchase')

    const schema = decl.parametersJsonSchema as {
      $schema?: unknown
      required?: string[]
      properties?: Record<string, { description?: string }>
    }
    expect(schema.$schema).toBeUndefined()
    expect(schema.required).toEqual(['amount'])
    expect(schema.properties?.amount?.description).toBe('Valor em centavos')
    expect(schema.properties?.count?.description).toBe('Quantidade opcional')
  })

  it('deixa confirm_pending, cancel_pending e undo_last fora das declarações', () => {
    const registry = createRegistry([
      fakeReadTool('who_owes'),
      fakeWriteTool('confirm_pending'),
      fakeWriteTool('cancel_pending'),
      fakeWriteTool('undo_last'),
    ])

    const names = toolDeclarations(registry).map((d) => d.name)
    expect(names).toEqual(['who_owes'])
  })

  it('gera declarações válidas para o registry real de finanças, sem undo_last e com descrições', () => {
    const declarations = toolDeclarations(financeAssistant.tools)
    const names = declarations.map((d) => d.name)

    expect(names).not.toContain('undo_last')
    expect(names).not.toContain('confirm_pending')
    expect(names).not.toContain('cancel_pending')
    expect(names).toEqual(
      expect.arrayContaining([
        'create_card_expense',
        'list_expenses',
        'get_invoice_summary',
        'settle_share',
        'simulate_purchase',
        'who_owes',
      ]),
    )

    for (const decl of declarations) {
      const schema = decl.parametersJsonSchema as {
        $schema?: unknown
        properties?: Record<string, { description?: string }>
      }
      expect(schema.$schema, decl.name).toBeUndefined()
      for (const [field, prop] of Object.entries(schema.properties ?? {})) {
        expect(prop.description, `${decl.name}.${field}`).toBeTruthy()
      }
    }
  })
})

describe('createLlmInterpreter', () => {
  const registry = createRegistry([fakeReadTool('simulate_purchase'), fakeWriteTool('undo_last')])

  it('devolve call quando a ferramenta declarada e os argumentos são válidos', async () => {
    const chooseTool = vi.fn<LlmClient['chooseTool']>().mockResolvedValue({
      name: 'simulate_purchase',
      args: { amount: 180000 },
    })
    const interpret = createLlmInterpreter({ chooseTool }, registry)

    const result = await interpret('se eu comprar algo de 1800', sampleContext)

    expect(result).toEqual({
      kind: 'call',
      tool: 'simulate_purchase',
      args: { amount: 180000, count: 1 },
    })
    expect(chooseTool).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'se eu comprar algo de 1800',
        systemPrompt: expect.stringContaining('2026-03-15') as string,
        declarations: [expect.objectContaining({ name: 'simulate_purchase' })],
      }),
    )
  })

  it('devolve not_understood quando o cliente retorna null ou falha', async () => {
    const none = createLlmInterpreter(
      { chooseTool: vi.fn<LlmClient['chooseTool']>().mockResolvedValue(null) },
      registry,
    )
    expect(await none('oi', sampleContext)).toEqual({ kind: 'not_understood', fields: {} })

    const failing = createLlmInterpreter(
      { chooseTool: vi.fn<LlmClient['chooseTool']>().mockRejectedValue(new Error('boom')) },
      registry,
    )
    expect(await failing('oi', sampleContext)).toEqual({ kind: 'not_understood', fields: {} })
  })

  it('recusa ferramenta inexistente, ferramenta excluída do LLM e argumentos inválidos', async () => {
    const unknown = createLlmInterpreter(
      {
        chooseTool: vi
          .fn<LlmClient['chooseTool']>()
          .mockResolvedValue({ name: 'apagar_tudo', args: {} }),
      },
      registry,
    )
    expect(await unknown('apaga tudo', sampleContext)).toEqual({
      kind: 'not_understood',
      fields: {},
    })

    // undo_last existe no registry, mas fica fora das declarações e precisa ser recusado.
    const excluded = createLlmInterpreter(
      {
        chooseTool: vi
          .fn<LlmClient['chooseTool']>()
          .mockResolvedValue({ name: 'undo_last', args: {} }),
      },
      registry,
    )
    expect(await excluded('desfaz', sampleContext)).toEqual({
      kind: 'not_understood',
      fields: {},
    })

    const invalid = createLlmInterpreter(
      {
        chooseTool: vi
          .fn<LlmClient['chooseTool']>()
          .mockResolvedValue({ name: 'simulate_purchase', args: { amount: -50 } }),
      },
      registry,
    )
    expect(await invalid('simula -50', sampleContext)).toEqual({
      kind: 'not_understood',
      fields: {},
    })
  })
})
