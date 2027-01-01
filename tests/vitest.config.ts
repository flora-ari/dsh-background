import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    // Let jsdom provide per-window storage instead of Node's file-backed global.
    execArgv: ['--no-experimental-webstorage'],
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
    clearMocks: true,
  },
})
