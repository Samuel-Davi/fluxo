/**
 * As ferramentas do assistente. Cada módulo registra as suas, e o agente só conhece esta lista:
 * não importa nada de módulo nenhum. Os `args` usam nomes e apelidos, nunca UUID, para que
 * regras, modelo local e LLM possam produzir a mesma chamada.
 */
import type { z } from 'zod'
import type { Tx } from '../db/transaction.js'

/** Cartão ou pessoa como a frase os chama. */
export type Named = { name: string; aliases: string[] }

export type ToolContext = { tx: Tx; userId: string; today: string }

/** Uma escolha oferecida quando há dúvida: é uma chamada pronta. */
export type ToolOption = { label: string; tool: string; args: unknown }

export type Proposal<P> =
  { payload: P; summary: string } | { question: string; options: ToolOption[] }

type ToolInfo<A> = { name: string; description: string; input: z.ZodType<A> }

// Assinaturas de método (e não de função) deixam uma Tool<{...}> entrar numa lista de Tool.
export type ReadTool<A> = ToolInfo<A> & {
  kind: 'read'
  run(ctx: ToolContext, args: A): Promise<string>
}

export type WriteTool<A, P> = ToolInfo<A> & {
  kind: 'write'
  /** Confere e resume, sem gravar. O `payload` vai para o banco como JSON. */
  propose(ctx: ToolContext, args: A): Promise<Proposal<P>>
  /** Grava na mesma transação da confirmação e devolve a frase de resposta. */
  execute(ctx: ToolContext, payload: P): Promise<string>
}

export type Tool = ReadTool<unknown> | WriteTool<unknown, unknown>

export type ToolRegistry = ReadonlyMap<string, Tool>

export function createRegistry(tools: Tool[]): ToolRegistry {
  const registry = new Map<string, Tool>()
  for (const tool of tools) {
    if (registry.has(tool.name)) throw new Error(`Ferramenta repetida: ${tool.name}`)
    registry.set(tool.name, tool)
  }
  return registry
}
