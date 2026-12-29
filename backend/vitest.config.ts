import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    // Blank keys select ConsoleEmailSender, so tests never send real email even if .env has keys.
    env: { MAILJET_API_KEY: '', MAILJET_SECRET_KEY: '' },
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
    },
  },
});

