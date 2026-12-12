// Os scripts de carga e de medição só podem rodar no banco fluxo_bench (ADR 0013),
// nunca no fluxo (dados de desenvolvimento) nem no fluxo_test (testes de integração).
export const BENCH_DATABASE = 'fluxo_bench'

export function assertBenchDatabase(databaseUrl: string): string {
  const name = new URL(databaseUrl).pathname.replace(/^\//, '')
  if (name !== BENCH_DATABASE) {
    throw new Error(
      `Este script só roda em "${BENCH_DATABASE}", mas DATABASE_URL aponta para "${name}".`,
    )
  }
  return databaseUrl
}
