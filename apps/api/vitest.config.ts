import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'evals/**/*.test.ts'],
    globalSetup: ['src/test/global-setup.ts'],
    // Os testes de integração dividem o mesmo banco.
    fileParallelism: false,
  },
})
