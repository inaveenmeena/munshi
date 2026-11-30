import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The app lives in web/ and builds to dist/, which server/index.js serves.
export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2019' },
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
});
