import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  envDir: '..',
  plugins: [react()],
  server: {
    fs: { allow: ['..'] },
    // dev proxy target; override with SERVER_PORT when 3001 is taken by another app
    proxy: {
      '/socket.io': { target: `http://127.0.0.1:${process.env.SERVER_PORT ?? 3001}`, ws: true },
      '/api': { target: `http://127.0.0.1:${process.env.SERVER_PORT ?? 3001}` },
      '/auth': { target: `http://127.0.0.1:${process.env.SERVER_PORT ?? 3001}` },
    },
  },
})
