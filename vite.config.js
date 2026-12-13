import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: '127.0.0.1',
    open: false,
    watch: {
      ignored: ['**/.pnpm-store/**', '**/.dsh-tmp/**', '**/dist/**'],
    },
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'radix-ui'],
  },
});