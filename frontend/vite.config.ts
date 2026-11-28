import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true
      },
      '/ws': {
        target: 'ws://127.0.0.1:8000',
        ws: true
      }
    }
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom'],
        }
      }
    }
  },
  define: {
    // VITE_API_URL is set at build time for production (Render URL)
    // For local dev, Vite proxy handles /api and /ws automatically
    __API_BASE__: JSON.stringify(process.env.VITE_API_URL || 'http://127.0.0.1:8000'),
    __WS_BASE__: JSON.stringify(process.env.VITE_WS_URL || 'ws://127.0.0.1:8000'),
  }
})
