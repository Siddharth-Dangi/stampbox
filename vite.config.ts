import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/web',
  plugins: [react()],
  build: {
    outDir: '../../dist/web',
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api/v1/ws': {
        target: 'ws://127.0.0.1:4242',
        ws: true,
      },
      '/api': {
        target: 'http://127.0.0.1:4242',
        changeOrigin: false,
      },
    },
  },
});
