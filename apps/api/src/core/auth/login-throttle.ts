// Limite de tentativas de login por conta (ADR 0012). Não depende do IP, que pela
// web chega como o de um proxy. Em memória: vale para um servidor só e zera no reinício.
export const LOGIN_ATTEMPTS = 10
export const LOGIN_WINDOW_MS = 15 * 60_000

export function createLoginThrottle(maxAccounts = 10_000) {
  const accounts = new Map<string, { count: number; resetAt: number }>()

  // Teto de memória: e-mails inventados não podem fazer o mapa crescer sem fim.
  function makeRoom(now: number) {
    if (accounts.size < maxAccounts) return
    for (const [email, entry] of accounts) if (entry.resetAt <= now) accounts.delete(email)
    for (const email of accounts.keys()) {
      if (accounts.size < maxAccounts) return
      accounts.delete(email) // o mais antigo primeiro
    }
  }

  return {
    // Conta a tentativa antes de conferir a senha, para tentativas em paralelo não escaparem.
    // Devolve null se pode seguir, ou quantos segundos faltam para liberar.
    attempt(email: string, now = Date.now()): number | null {
      let entry = accounts.get(email)
      if (!entry || entry.resetAt <= now) {
        accounts.delete(email)
        makeRoom(now)
        entry = { count: 0, resetAt: now + LOGIN_WINDOW_MS }
        accounts.set(email, entry)
      }
      if (entry.count >= LOGIN_ATTEMPTS) return Math.ceil((entry.resetAt - now) / 1000)
      entry.count++
      return null
    },
    succeed(email: string) {
      accounts.delete(email)
    },
    size: () => accounts.size,
  }
}
