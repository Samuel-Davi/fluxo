/**
 * Regras que leem "desfaz". Só vale para a última ação: se a frase aponta outra ("desfaz o uber"),
 * não entende, porque desfazer a última apagaria a coisa errada.
 */
import type { Interpretation } from '../../../core/agent/interpreter.js'
import { set, textOf, wordAt, type Token } from './phrase.js'

const LEAD = set('jarvis ei ok por favor , e')
const UNDO = set('desfaz desfaca desfazer')
// Só apontam para a última ação.
const LAST = set(
  'isso essa esse a o as os ultima ultimo acao coisa operacao lancamento gasto que eu fiz ai ' +
    'por favor , . !',
)

export function interpretUndo(tokens: Token[]): Interpretation | null {
  let i = 0
  while (LEAD.has(wordAt(tokens, i))) i++

  const back = textOf(tokens.slice(i, i + 2)) === 'volta atras'
  if (!back && !UNDO.has(wordAt(tokens, i))) return null
  const rest = tokens.slice(i + (back ? 2 : 1))
  if (!rest.every((t) => LAST.has(t.word))) return { kind: 'not_understood', fields: {} }
  return { kind: 'call', tool: 'undo_last', args: {} }
}
