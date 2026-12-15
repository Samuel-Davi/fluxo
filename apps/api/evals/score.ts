/**
 * Mede um interpretador contra frases com resposta conhecida. Nada é proposto nem gravado: só se
 * compara a chamada que ele montou com a esperada.
 */
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import type { Context, Interpretation, Interpreter } from '../src/core/agent/interpreter.js'
import type { Named, ToolRegistry } from '../src/core/agent/registry.js'
import { matchName } from '../src/modules/finance/domain/match.js'

const caseSchema = z.object({
  text: z.string().min(1),
  // null: a frase não deve virar pedido nenhum.
  expect: z.object({ tool: z.string(), args: z.record(z.string(), z.unknown()) }).nullable(),
})
export type Case = z.infer<typeof caseSchema>

export type Outcome = 'hit' | 'missed' | 'wrong_tool' | 'wrong_args' | 'unwanted_write'
export type Result = Case & { outcome: Outcome; got: Interpretation }

export type Measured = { interpret: Interpreter; tools: ToolRegistry }

export function parseCases(json: string): Case[] {
  let list: unknown[]
  try {
    list = z.array(z.unknown()).parse(JSON.parse(json))
  } catch (cause) {
    throw new Error('Frases: o arquivo precisa ser uma lista JSON.', { cause })
  }
  return list.map((item, i) => {
    const parsed = caseSchema.safeParse(item)
    if (parsed.success) return parsed.data
    throw new Error(`Frases: o item ${i + 1} não está no formato esperado.`, {
      cause: parsed.error,
    })
  })
}

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

function canonical(value: unknown, list: Named[]) {
  if (typeof value !== 'string') return value
  const found = matchName(value, list)
  return found.kind === 'one' ? found.item.name : value
}

/** Duas chamadas com o mesmo efeito ficam iguais: apelido vale o nome, e o padrão vale o omitido. */
function comparable(args: unknown, context: Context) {
  const clean: Record<string, unknown> = { ...(args as object) }
  if (clean['card'] !== undefined) clean['card'] = canonical(clean['card'], context.cards)
  if (clean['person'] !== undefined) clean['person'] = canonical(clean['person'], context.people)
  if (clean['date'] === context.today) delete clean['date']
  if (clean['installments'] === 1) delete clean['installments']
  if (typeof clean['person'] === 'string' && ['eu', 'mim'].includes(fold(clean['person']))) {
    delete clean['person']
  }
  return Object.fromEntries(
    Object.entries(clean).map(([key, value]) => [
      key,
      typeof value === 'string' ? fold(value) : value,
    ]),
  )
}

function classify(
  expected: Case['expect'],
  got: Interpretation,
  tools: ToolRegistry,
  context: Context,
): Outcome {
  // Como na rota: chamada que a ferramenta não aceita é pedido não entendido.
  const tool = got.kind === 'call' ? tools.get(got.tool) : undefined
  if (got.kind !== 'call' || !tool?.input.safeParse(got.args).success) {
    return expected ? 'missed' : 'hit'
  }

  const expectedKind = expected && tools.get(expected.tool)?.kind
  if (tool.kind === 'write' && expectedKind !== 'write') return 'unwanted_write'
  if (got.tool !== expected?.tool) return 'wrong_tool'
  return isDeepStrictEqual(comparable(got.args, context), comparable(expected.args, context))
    ? 'hit'
    : 'wrong_args'
}

export async function evaluate(
  cases: Case[],
  { interpret, tools }: Measured,
  context: Context,
): Promise<Result[]> {
  const results: Result[] = []
  // Um de cada vez: um interpretador na nuvem tem limite de chamadas.
  for (const item of cases) {
    const got = await interpret(item.text, context)
    results.push({ ...item, got, outcome: classify(item.expect, got, tools, context) })
  }
  return results
}

const LABELS: Record<Outcome, string> = {
  hit: 'Acerto',
  unwanted_write: 'Propôs escrita que não devia',
  wrong_tool: 'Ferramenta errada',
  wrong_args: 'Argumento errado',
  missed: 'Não entendeu',
}

const describeCall = (got: Interpretation) =>
  got.kind === 'call' ? `${got.tool} ${JSON.stringify(got.args)}` : 'não entendi'

/** O total e, para cada erro (do pior ao menor), as frases que caíram nele. */
export function formatReport(results: Result[]): string {
  const of = (outcome: Outcome) => results.filter((r) => r.outcome === outcome)
  const hits = of('hit').length
  const percent = results.length ? Math.round((hits / results.length) * 100) : 0
  const lines = [`${LABELS.hit}: ${hits} de ${results.length} (${percent}%)`]

  for (const outcome of ['unwanted_write', 'wrong_tool', 'wrong_args', 'missed'] as const) {
    const failed = of(outcome)
    lines.push('', `${LABELS[outcome]}: ${failed.length}`)
    for (const { text, expect, got } of failed) {
      const expected = expect ? `${expect.tool} ${JSON.stringify(expect.args)}` : 'não entendi'
      lines.push(`  "${text}"`, `    esperado: ${expected}`, `    veio:     ${describeCall(got)}`)
    }
  }
  return lines.join('\n')
}
