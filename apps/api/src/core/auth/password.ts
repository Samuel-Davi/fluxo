import { hash, verify } from '@node-rs/argon2'

// Argon2id (ADR 0004; é o algoritmo padrão da biblioteca). Parâmetros mínimos da OWASP:
// 19 MiB de memória, 2 iterações, 1 thread.
const options = { memoryCost: 19456, timeCost: 2, parallelism: 1 }

export function hashPassword(password: string): Promise<string> {
  return hash(password, options)
}

export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return verify(passwordHash, password)
}
