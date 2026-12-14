/**
 * Roda as frases de `comandos.json` contra as regras: `pnpm --filter @fluxo/api run eval`.
 *
 * Cada item é `{"text": "…", "expect": {"tool": "…", "args": {…}}}`, ou `"expect": null` quando a
 * frase não deve virar pedido. Valores em centavos. Cartões, pessoas e a data de hoje são os fixos
 * abaixo, todos fictícios: o repositório é público.
 */
import { readFileSync } from 'node:fs'
import type { Context } from '../src/core/agent/interpreter.js'
import { financeAssistant } from '../src/modules/finance/agent.js'
import { evaluate, formatReport, parseCases } from './score.js'

const context: Context = {
  today: '2026-03-15', // um domingo
  cards: [
    { name: 'Banco do Brasil', aliases: ['bb'] },
    { name: 'Nubank', aliases: ['roxinho'] },
    { name: 'PicPay', aliases: [] },
  ],
  people: [
    { name: 'Eu', aliases: ['eu', 'mim'] },
    { name: 'Ana', aliases: ['aninha'] },
    { name: 'Bruno', aliases: [] },
  ],
}

const cases = parseCases(readFileSync(new URL('./comandos.json', import.meta.url), 'utf8'))
console.log(formatReport(await evaluate(cases, financeAssistant, context)))
