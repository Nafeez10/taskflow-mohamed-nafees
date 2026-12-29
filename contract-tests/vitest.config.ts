import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Vite replaces BASE_URL with its own "/" inside test workers, so hand it over under another name.
    env: { CONTRACT_BASE_URL: process.env.BASE_URL ?? '' },
    globalSetup: ['src/global-setup.ts'],
    // Every test seeds its own users and rows and uses its own client IP, so all of them may overlap.
    sequence: { concurrent: true },
    maxConcurrency: 8,
    maxWorkers: 4,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
