import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  test: {
    environment: 'jsdom',
    globals: false,
    restoreMocks: true,
    setupFiles: ['tests/setup.js'],
    include: ['tests/**/*.test.{js,jsx}'],
    // Песочница Windows не даёт запускать дочерние процессы (spawn EPERM),
    // поэтому тесты идут в потоках, а не в отдельных форках.
    pool: 'threads',
    maxWorkers: 1,
    fileParallelism: false,
  },
});
