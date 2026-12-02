import { describe, expect, it } from 'vitest'
import { assertTestDatabase } from './global-setup.js'

describe('assertTestDatabase', () => {
  it('aceita banco terminado em _test', () => {
    expect(() =>
      assertTestDatabase('postgresql://jarvis:jarvis@localhost:5432/jarvis_test'),
    ).not.toThrow()
  })

  it('recusa qualquer outro banco, para o reset nunca apagar dados reais', () => {
    expect(() => assertTestDatabase('postgresql://jarvis:jarvis@localhost:5432/jarvis')).toThrow(
      /_test/,
    )
  })
})
