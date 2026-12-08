import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

// The app lives in web/ and builds to dist/, which server/index.js serves.
export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'web/src') } },
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2019' },
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
});
