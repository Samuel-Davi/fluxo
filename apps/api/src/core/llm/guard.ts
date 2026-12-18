/**
 * Trava da demonstração com LLM (ADRs 0007 e 0015). O LLM na nuvem só atende quando está ligado,
 * só para o usuário de demonstração (dados fictícios) e até o limite diário de chamadas.
 *
 * O contador fica em memória e zera quando a API reinicia ou o dia (UTC) muda. Isso basta: o
 * limite protege a cota gratuita do Gemini, e passar dele só faz o Gemini responder 429.
 */
export type LlmGuardConfig = {
  enabled: boolean
  demoEmail?: string
  dailyLimit: number
}

export type LlmDenial = 'disabled' | 'not_demo_user' | 'daily_limit'

export type LlmGuard = {
  /** Reserva uma chamada para o usuário; conta só quando libera. */
  acquire: (userEmail: string) => { allowed: true } | { allowed: false; reason: LlmDenial }
}

export function createLlmGuard(
  config: LlmGuardConfig,
  now: () => Date = () => new Date(),
): LlmGuard {
  const demoEmail = config.demoEmail?.trim().toLowerCase()
  let day = ''
  let used = 0

  return {
    acquire(userEmail) {
      if (!config.enabled || !demoEmail) return { allowed: false, reason: 'disabled' }
      if (userEmail.trim().toLowerCase() !== demoEmail) {
        return { allowed: false, reason: 'not_demo_user' }
      }

      const today = now().toISOString().slice(0, 10)
      if (today !== day) {
        day = today
        used = 0
      }
      if (used >= config.dailyLimit) return { allowed: false, reason: 'daily_limit' }

      used += 1
      return { allowed: true }
    },
  }
}
