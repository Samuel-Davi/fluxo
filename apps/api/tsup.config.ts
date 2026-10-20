import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  target: 'node24',
  platform: 'node',
  sourcemap: true,
  clean: true,
  // O shared exporta .ts direto, então entra no bundle em vez de ser importado em runtime.
  noExternal: ['@jarvis/shared'],
})
