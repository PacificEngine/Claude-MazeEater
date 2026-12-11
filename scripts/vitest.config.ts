import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['scripts/**/*.bot.ts'],
    testTimeout: 600000,
    silent: false,
  },
})
