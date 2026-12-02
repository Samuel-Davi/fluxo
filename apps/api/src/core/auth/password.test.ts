import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from './password.js'

describe('password', () => {
  it('gera hash Argon2id e confere a senha', async () => {
    const passwordHash = await hashPassword('senha-ficticia-123')

    expect(passwordHash).toMatch(/^\$argon2id\$/)
    expect(await verifyPassword(passwordHash, 'senha-ficticia-123')).toBe(true)
    expect(await verifyPassword(passwordHash, 'outra-senha')).toBe(false)
  })
})
