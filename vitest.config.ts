import { defineConfig } from 'vitest/config';

// Resolve the project root from this file's URL without needing Node type
// definitions. On Windows the pathname is "/C:/...", so strip the leading slash.
const root = decodeURIComponent(new URL('.', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');

export default defineConfig({
  resolve: {
    alias: {
      '@': root,
    },
  },
  test: {
    environment: 'node',
    include: ['lib/**/*.test.{ts,tsx}', 'entrypoints/**/*.test.{ts,tsx}'],
    // jsdom setup and the first DOM test can be slow on cold or busy machines.
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
