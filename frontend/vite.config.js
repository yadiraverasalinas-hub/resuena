import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const { PORT = '3001', VITE_BASE_PATH } = {
    ...loadEnv(mode, root, ['PORT', 'VITE_']),
    ...process.env,
  }
  return {
    base: VITE_BASE_PATH || '/resuena/',
    envDir: root,
    server: {
      port: 5173,
      strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${PORT}` },
    },
  }
})
