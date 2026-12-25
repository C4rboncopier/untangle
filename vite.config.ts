import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // Found up front, or the first use would reload the page in the middle of someone's work.
  optimizeDeps: { include: ['elkjs/lib/elk-api', 'idb', 'zod'] },
  server: { port: 5173, strictPort: true },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
})
