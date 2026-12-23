import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// En dev, la API vive detrás del proxy de Vite (compose usa Caddy en :80).
// El destino es configurable: en hosts donde :3000 está ocupado se apunta
// a la API que corre en otro puerto, ej. API_PROXY_TARGET=http://localhost:3001.
const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [tanstackRouter(), react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: apiProxyTarget, changeOrigin: true },
      '/docs': { target: apiProxyTarget, changeOrigin: true },
    },
  },
});
