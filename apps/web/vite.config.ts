/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-192.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Fluxo',
        short_name: 'Fluxo',
        description: 'Finanças pessoais',
        lang: 'pt-BR',
        display: 'standalone',
        theme_color: '#eef3f1',
        background_color: '#eef3f1',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      // Nada da API é guardado pelo service worker: dado financeiro vem sempre da rede.
      workbox: {
        navigateFallbackDenylist: [/^\/api\//],
        // Só o subconjunto latino da fonte entra no cache; os outros o navegador nem baixa.
        globPatterns: ['**/*.{js,css,html}', '**/sora-latin-wght*.woff2'],
      },
    }),
  ],
  // Mesma origem em desenvolvimento (ADR 0006); em produção quem repassa é o Render.
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    strictPort: true,
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:3333' },
  },
  test: { environment: 'jsdom', setupFiles: ['src/test/setup.ts'] },
})
