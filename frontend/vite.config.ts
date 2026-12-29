/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/testSetup.ts'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      '/supplierA': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      '/supplierB': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
