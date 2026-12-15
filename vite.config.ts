import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  root: __dirname,
  base: './',
  plugins: [react()],
  publicDir: path.resolve(__dirname, 'resources'),
  server: {
    port: 5179,
    strictPort: true,
    host: '127.0.0.1',
  },
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: false,
    target: 'chrome130',
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
  },
});
