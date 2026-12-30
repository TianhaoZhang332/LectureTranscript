import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    // 同源调用后端，登录 Cookie 和 CSRF 才能正常工作。
    proxy: { '/api': loadEnv(mode, '.', 'API_').API_TARGET ?? 'http://127.0.0.1:8080' },
  },
  test: { environment: 'jsdom' },
}))
