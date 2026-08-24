import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    env: { AUTH_MODE: 'dev', DB_PATH: ':memory:' },
  },
})
