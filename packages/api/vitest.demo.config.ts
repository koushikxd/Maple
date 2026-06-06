import { defineConfig } from "vitest/config";

// Standalone config for the full-pipeline demo (`pnpm demo`)
export default defineConfig({
  resolve: {
    alias: {
      "@": new URL("./convex", import.meta.url).pathname,
    },
  },
  test: {
    environment: "node",
    include: ["convex/tests/demo.e2e.ts"],
    testTimeout: 300_000,
    hookTimeout: 300_000,
  },
});
