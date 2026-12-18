import type { Context } from '../agent/interpreter.js'
import type { Named } from '../agent/registry.js'

function formatNamed(items: Named[], empty: string): string {
  if (items.length === 0) return empty
  return items
    .map((item) =>
      item.aliases.length > 0 ? `${item.name} (apelidos: ${item.aliases.join(', ')})` : item.name,
    )
    .join('; ')
}

/**
 * Monta o system prompt do Jarvis para o Gemini (somente escolha de ferramenta e argumentos).
 * Nenhum número mostrado ao usuário sai do modelo: o backend valida, decide e calcula tudo.
 */
export function buildSystemPrompt({ today, cards, people }: Context): string {
  return [
    'Você é o Jarvis, interpretador de comandos em português (pt-BR) do app financeiro Fluxo.',
    'Sua única função é escolher no máximo uma ferramenta e preencher os argumentos, sem redigir resposta ao usuário.',
    'Regras:',
    '- Converta valores para centavos inteiros representando sempre o valor TOTAL (nunca o valor de uma parcela). Ex.: R$ 1.800 = 180000; R$ 54 = 5400; R$ 10,98 = 1098.',
    '- Resolva datas relativas ("hoje", "ontem", "anteontem", "dia 10") a partir da data de hoje abaixo, no formato YYYY-MM-DD. Omita a data se for hoje ou não citada.',
    '- Use os nomes e apelidos de cartões e pessoas listados no contexto. Não invente nomes ausentes; omita campos opcionais não mencionados.',
    '- Distinga simulação de gasto real: frases hipotéticas ("se eu comprar", "cabe no meu bolso", "como ficam minhas faturas") devem chamar `simulate_purchase`; compras reais ("comprei", "gastei", "lança", "pizza 54 reais no Nubank") devem chamar `create_card_expense`.',
    '- Não chame nenhuma ferramenta em negação ("não cadastre"), ambiguidade (ex.: "3 vezes de 100" sem clareza do total) ou pedido fora de escopo (PIX, débito, boleto, pagar fatura, apagar gasto).',
    'Contexto:',
    `- Hoje: ${today}`,
    `- Cartões: ${formatNamed(cards, 'nenhum')}`,
    `- Pessoas: ${formatNamed(people, 'nenhuma')}`,
  ].join('\n')
}
