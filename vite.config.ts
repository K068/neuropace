import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  clearScreen: false,
  build: {
    target: ['chrome76', 'safari13', 'es2019'],
    cssTarget: 'chrome76',
  },
  server: {
    port: 1420,
    strictPort: true,
  },
});
