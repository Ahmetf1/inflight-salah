import { svelte } from '@sveltejs/vite-plugin-svelte'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'Salah in flight',
        short_name: 'Salah in flight',
        description: 'Prayer times and qibla for the place below your plane. Works without internet.',
        display: 'standalone',
        background_color: '#0b0e18',
        theme_color: '#0b0e18',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        // Everything except the flight tracks, which are saved with the flight itself.
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        maximumFileSizeToCacheInBytes: 4_000_000,
        navigateFallbackDenylist: [/\/tracks\//, /licences\.txt$/],
        clientsClaim: true,
      },
    }),
  ],
  build: { license: { fileName: 'licences.txt' } },
  test: { include: ['tests/**/*.test.ts'] },
})
