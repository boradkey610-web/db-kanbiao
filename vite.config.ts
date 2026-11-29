import path from 'path'
import { readFile } from 'node:fs/promises'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function localPreviewCsv(file: string): Plugin {
  return {
    name: 'csv-lens-local-preview',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__csv_lens_dev_fixture', async (request, response) => {
        const host = request.headers.host?.split(':')[0]
        if (request.method !== 'GET' || request.socket.remoteAddress !== '127.0.0.1'
          || (host !== '127.0.0.1' && host !== 'localhost')
          || request.headers['sec-fetch-site'] !== 'same-origin') {
          response.statusCode = 404
          response.end()
          return
        }

        try {
          const csv = await readFile(file)
          response.setHeader('Content-Type', 'text/csv')
          response.setHeader('Cache-Control', 'no-store')
          response.setHeader('X-CSV-Lens-Filename', encodeURIComponent(path.basename(file)))
          response.end(csv)
        } catch {
          response.statusCode = 404
          response.end()
        }
      })
    },
  }
}

export default defineConfig(({ command, mode, isPreview }) => {
  const file = command === 'serve' && mode === 'development' && !isPreview
    ? loadEnv(mode, __dirname, 'CSV_LENS_DEV_').CSV_LENS_DEV_DEFAULT_CSV
    : undefined

  return {
    base: './',
    worker: { format: 'es' },
    plugins: [react(), tailwindcss(), ...(file ? [localPreviewCsv(file)] : [])],
    define: { 'import.meta.env.CSV_LENS_DEV_PRELOAD': JSON.stringify(Boolean(file)) },
    server: file ? { host: '127.0.0.1' } : undefined,
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
  }
})
