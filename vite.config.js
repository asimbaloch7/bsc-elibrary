import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { libraryWorker } from './scripts/library-worker.mjs'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), libraryWorker()],
  build: {
    chunkSizeWarningLimit: 900,
  },
})
