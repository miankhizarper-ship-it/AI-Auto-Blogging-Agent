import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// This target is used only by the dev server. Browser code uses relative /api
// URLs locally, which keeps remote browser previews away from loopback addresses.
const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:8787';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    // Let the API answer OPTIONS through the proxy. Vite's own CORS middleware
    // otherwise intercepts preflights and rejects remote preview origins.
    cors: false,
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
    cors: false,
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    sourcemap: true,
  },
});
