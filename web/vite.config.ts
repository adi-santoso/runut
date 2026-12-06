import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

// Port bisa diatur supaya beberapa worktree bisa `make dev` bersamaan (lihat docs/konteks-ai.md §2).
const webPort = Number(process.env.CATATANKU_WEB_PORT || 5173)
const apiPort = Number(process.env.CATATANKU_API_PORT || 7778)

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: webPort, strictPort: true, proxy: { '/api': `http://127.0.0.1:${apiPort}` } },
  build: { outDir: 'dist', emptyOutDir: true },
})
