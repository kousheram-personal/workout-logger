import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative paths, so the same build works at a domain root or under /repo-name/.
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icon-180.png'],
      workbox: { skipWaiting: true, clientsClaim: true, globPatterns: ['**/*.{js,css,html,png,svg,webp,woff,woff2}'], globIgnores: ['**/nunito-{cyrillic,vietnamese,extra}*'], navigateFallback: 'index.html' },
      manifest: {
        name: 'Workout Log',
        short_name: 'Workout Log',
        description: 'Log a five-day training plan, offline.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0a0a0a',
        theme_color: '#0a0a0a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['src/**/*.test.ts'] },
});
