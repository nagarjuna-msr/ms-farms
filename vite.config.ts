import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const base = process.env.VITE_BASE_PATH || '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.svg', 'pwa-192.png', 'pwa-512.png'],
      manifest: {
        id: base,
        name: 'MS Farms — Dairy Farm Ledger',
        short_name: 'MS Farms',
        description: 'Smart daily milk ledger, cattle & deworming reminders, vet medicine kit, Telugu Voice AI, and WhatsApp billing for MS Farms.',
        theme_color: '#F7F2E8',
        background_color: '#F7F2E8',
        display: 'standalone',
        orientation: 'portrait',
        categories: ['business', 'productivity', 'finance'],
        start_url: base,
        scope: base,
        icons: [
          {
            src: 'pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable'
          },
          {
            src: 'pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: /\/guides-audio\/.*\.mp3$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'voice-guides-audio-v1',
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 60
              }
            }
          }
        ]
      }
    })
  ],
  server: {
    port: 5173
  }
});
