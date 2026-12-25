import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/**
 * What the finished app may load and run: only its own files, and no code made from text. A file
 * someone opens can therefore never run anything or send anything out.
 */
const policy = [
  "default-src 'none'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const contentPolicy: Plugin = {
  name: 'content-policy',
  // The dev server needs inline scripts to refresh the page, so only the build gets it.
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
      injectTo: 'head-prepend',
    },
  ],
}

export default defineConfig({
  plugins: [react(), contentPolicy],
  // Relative, so the finished app works from any folder of a site.
  base: './',
  // Found up front, or the first use would reload the page in the middle of someone's work.
  optimizeDeps: { include: ['elkjs/lib/elk-api', 'idb', 'zod', 'pixi.js/unsafe-eval'] },
  build: { target: 'es2023', assetsInlineLimit: 0, chunkSizeWarningLimit: 1700 },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
})
