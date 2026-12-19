import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
      '@app': resolve(import.meta.dirname, 'src/app'),
      '@engine': resolve(import.meta.dirname, 'src/engine'),
      '@scenes': resolve(import.meta.dirname, 'src/scenes'),
      '@components': resolve(import.meta.dirname, 'src/components'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
