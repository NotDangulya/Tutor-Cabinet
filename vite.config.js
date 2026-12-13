import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // На GitHub Pages проект живёт по адресу /<имя-репозитория>/,
  // локально и при корневом домене достаточно «/».
  base: process.env.VITE_BASE || '/',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: '127.0.0.1',
    open: false,
    watch: {
      // На Windows watcher иногда пропускает атомарную перезапись файлов
      // (редактор пишет во временную папку и делает rename), из-за чего
      // dev-сервер отдаёт старый модуль. Polling делает HMR предсказуемым.
      usePolling: true,
      interval: 300,
      ignored: [
        '**/.pnpm-store/**',
        '**/.dsh-tmp/**',
        '**/dist/**',
        // Временные папки атомарной записи: без игнора watcher падает с EBUSY.
        '**/.*.tmpdir/**',
        '**/*.tmpdir/**',
      ],
    },
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'radix-ui'],
  },
  build: {
    rolldownOptions: {
      output: {
        // Вендоры меняются редко: отдельные чанки лучше кешируются.
        advancedChunks: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
          ],
        },
      },
    },
  },
});