/**
 * Regras que leem um pedido de gasto. Cada parte reconhecida (data, responsável, cartão, parcelas,
 * valor) marca as palavras que usou; o que sobra é a descrição. Na dúvida, não entende: deixar o
 * usuário repetir é melhor que propor um gasto errado.
 */
import type { Context, Fields, Interpretation } from '../../../core/agent/interpreter.js'
import type { Named } from '../../../core/agent/registry.js'
import {
  EDGES,
  isNumber,
  isWord,
  knownAt,
  plain,
  readCard,
  readAmount,
  readDate,
  set,
  spoken,
  textOf,
  tokenize,
  use,
  wordAt,
  type Token,
} from './phrase.js'
import { interpretPayment } from './payments.js'
import { interpretQuery } from './queries.js'
import { interpretUndo } from './undo.js'
import { isNumberWord, parseCents } from './spoken.js'

const NEGATION = set('nao nem nunca cancela cancele')
// Pedidos que estas regras não sabem atender e não podem virar um gasto por engano.
const UNSUPPORTED = set(
  'amanha fatura quitar quitei cada passada passado janeiro fevereiro marco abril maio junho ' +
    'julho agosto setembro outubro novembro dezembro ' +
    // Não é cartão, ou pede divisão: estas regras ainda não fazem.
    'debito pix boleto dinheiro metade dividir dividido dividida rachei rachado quem',
)
const FILLERS = set('jarvis ei ok por favor eu quero queria pode um uma o a novo nova')
const VERBS = set(
  'cadastre cadastra cadastrar lance lanca lancar registre registra registrar adicione adiciona ' +
    'adicionar anote anota anotar coloque coloca bota gastei comprei',
)
const NOUNS = set('gasto compra despesa')
const ARTICLES = set('ai um uma o a novo nova')
const OTHER_OBJECTS = set('entrada receita cartao pessoa tarefa categoria projeto lembrete')
const INSTALLMENT = set('vezes vez x parcelas parcela')
// Sem verbo de gasto, qualquer destas palavras pode mudar o que foi pedido.
const NOT_A_PURCHASE = set(
  'recebi recebido recebeu ganhei guardei depositei transferi mandei enviei saquei emprestei devolvi ' +
    'estorno estornaram estornou reembolso rendeu limite apaga apague apagar exclui exclua excluir ' +
    'remove remova remover tira tire muda mude altera altere corrige corrija edita edite troca ' +
    'troque desfaz desfazer cria crie criar fecha vence lembra lembre vou vai quanto qual quando ' +
    'mostra mostre me quem paga pagou entrada receita salario',
)

/** 'command' tem verbo ou "gasto"; 'bare' começa direto, como "uber 12 no nubank". */
type Head = 'command' | 'bare'
/** Onde começa o pedido; null quando a frase pede outra coisa. */
function readHead(tokens: Token[]): Head | null {
  let i = 0
  while (FILLERS.has(wordAt(tokens, i)) || wordAt(tokens, i) === ',') i++

  if (VERBS.has(wordAt(tokens, i))) {
    i++
    while (ARTICLES.has(wordAt(tokens, i))) i++
    if (OTHER_OBJECTS.has(wordAt(tokens, i))) return null
    if (NOUNS.has(wordAt(tokens, i))) i++
  } else if (NOUNS.has(wordAt(tokens, i))) {
    i++
  } else {
    if (tokens.some((t) => NOT_A_PURCHASE.has(t.word))) return null
    if (wordAt(tokens, i) === 'paguei') use(tokens, 0, i + 1)
    return 'bare'
  }
  use(tokens, 0, i)
  return 'command'
}

const isKnown = (name: string, list: Named[]) => {
  const tokens = tokenize(name)
  return knownAt(tokens, 0, list)?.length === tokens.length
}

function readPerson(tokens: Token[], people: Named[]): string | undefined {
  const at = tokens.findIndex((t) => !t.used && t.word === 'responsavel')
  if (at < 0) return undefined
  let start = at + 1
  while (['e', 'o', 'a'].includes(wordAt(tokens, start))) start++

  const next = tokens[start]
  const name = knownAt(tokens, start, people) ?? (next && isWord(next.word) ? [next] : [])
  use(tokens, at, start + name.length)
  return name.length > 0 ? spoken(name) : undefined
}

/** Parcelas ditas; null quando o total fica ambíguo ou o número não serve. */
function readInstallments(tokens: Token[]): { installments?: number } | null {
  const cash = tokens.findIndex((t, i) => t.word === 'a' && wordAt(tokens, i + 1) === 'vista')
  if (cash >= 0) use(tokens, cash, cash + 2)

  const at = tokens.findIndex((t) => !t.used && INSTALLMENT.has(t.word))
  const said = tokens.some((t) => t.word.startsWith('parcel'))
  if (at < 0) return said ? null : {}

  let from = at - 1
  if (!/^\d/.test(wordAt(tokens, from))) {
    while (isNumberWord(wordAt(tokens, from - 1)) || wordAt(tokens, from - 1) === 'e') from--
  }
  if (!isNumber(wordAt(tokens, from))) return null
  const cents = parseCents(textOf(tokens.slice(from, at)))
  const count = cents === null ? 0 : cents / 100
  if (!Number.isInteger(count) || count < 1 || count > 48) return null

  // "3 vezes de 100": 100 é a parcela ou o total?
  const after = wordAt(tokens, at + 1) === 'de' ? wordAt(tokens, at + 2) : ''
  if (after === 'r$' || isNumber(after)) return null

  while (['em', 'parcelado', 'parcelada', 'parcelei'].includes(wordAt(tokens, from - 1))) from--
  use(tokens, from, at + 1)
  return { installments: count }
}

/** O que ninguém usou, trecho a trecho, sem as palavras de ligação nas pontas. */
function readDescription(tokens: Token[]): string | undefined {
  const segments: Token[][] = [[]]
  for (const token of tokens) {
    if (token.used || /^[,.;:!?]$/.test(token.raw)) segments.push([])
    else segments.at(-1)!.push(token)
  }

  const text = segments
    .map((segment) => {
      let from = 0
      let to = segment.length
      while (from < to && EDGES.has(segment[from]!.word)) from++
      while (to > from && EDGES.has(segment[to - 1]!.word)) to--
      return segment
        .slice(from, to)
        .map((t) => t.raw)
        .join(' ')
    })
    .filter(Boolean)
    .join(' ')
  return text ? text[0]!.toUpperCase() + text.slice(1) : undefined
}

export function interpretFinance(text: string, context: Context): Interpretation {
  const refused: Interpretation = { kind: 'not_understood', fields: {} }
  const tokens = tokenize(text)

  if (tokens.some((t) => NEGATION.has(t.word))) return refused
  const undo = interpretUndo(tokens)
  if (undo) return undo
  // Pergunta sobre gastos é leitura: não grava nada.
  const query = interpretQuery(tokens, context)
  if (query) return query
  const payment = interpretPayment(text, tokens, context)
  if (payment) return payment

  // Outra pergunta ou data com barra: nada vira proposta.
  if (text.includes('?') || /\d\s*\/\s*\d/.test(text)) return refused
  if (tokens.some((t) => UNSUPPORTED.has(t.word))) return refused
  const head = readHead(tokens)
  if (!head) return refused
  // "10 e meio" é R$ 10,50: sem saber ler, propor R$ 10 seria pior que não entender.
  if (/\d\s+e\s+mei[oa](?!\p{L})/u.test(plain(text))) return refused

  // A ordem importa: cada leitura tira da frase os números e nomes que são dela.
  const date = readDate(tokens, context.today)
  const person = readPerson(tokens, context.people)
  const card = readCard(tokens, context.cards)
  const installments = readInstallments(tokens)
  if (!date || !installments) return refused
  const amountCents = readAmount(tokens)
  const description = readDescription(tokens)

  if (head === 'bare') {
    // Sem verbo, só um cartão cadastrado e um valor deixam claro que é um gasto.
    if (!card || !isKnown(card, context.cards)) return refused
    if (amountCents === undefined || !description) return refused
    // "paguei 30 pro pai" é dinheiro para alguém, não uma compra.
    const paid = tokens.some((t) => t.word === 'paguei')
    if (paid && tokens.some((t, i) => !t.used && knownAt(tokens, i, context.people))) return refused
  }

  if (amountCents === undefined || !description || description.length > 120) {
    const fields: Fields = {
      ...(card && { card }),
      ...(description && { description }),
      ...(amountCents !== undefined && { amountCents }),
      ...date,
    }
    return { kind: 'not_understood', fields }
  }

  return {
    kind: 'call',
    tool: 'create_card_expense',
    args: {
      ...(card && { card }),
      description,
      amountCents,
      ...date,
      ...(person && { person }),
      ...(installments.installments && { installments: installments.installments }),
    },
  }
}
