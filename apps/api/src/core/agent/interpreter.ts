/**
 * O contrato de quem lê a frase: regras agora, um LLM na demonstração. O interpretador só devolve a
 * chamada; quem resolve nomes, calcula, confere o dono e grava é o backend.
 */
import type { Named } from './registry.js'

export type Context = { today: string; cards: Named[]; people: Named[] }

/** O que deu para reconhecer, para preencher o formulário quando a frase não foi entendida. */
export type Fields = { card?: string; description?: string; amountCents?: number; date?: string }

export type Interpretation =
  { kind: 'call'; tool: string; args: unknown } | { kind: 'not_understood'; fields: Fields }

export type Interpreter = (text: string, context: Context) => Promise<Interpretation>
