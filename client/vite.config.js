import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backendTarget = globalThis.process?.env?.VITE_PROXY_TARGET || 'http://127.0.0.1:5000';

const sharedProxy = {
  '/api': {
    target: backendTarget,
    changeOrigin: true,
  },
  '/uploads': {
    target: backendTarget,
    changeOrigin: true,
  },
  '/socket.io': {
    target: backendTarget,
    changeOrigin: true,
    ws: true,
  },
};

export default defineConfig({
  base: globalThis.process?.env?.VITE_BASE_PATH || '/',
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    allowedHosts: true,
    proxy: sharedProxy,
  },
  preview: {
    host: true,
    port: 5173,
    allowedHosts: true,
    proxy: sharedProxy,
  },
});
