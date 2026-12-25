import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/__tests__/**/*.test.ts"],
    // Each file starts its own throwaway PostgreSQL.
    hookTimeout: 60_000,
    testTimeout: 20_000,
  },
});
