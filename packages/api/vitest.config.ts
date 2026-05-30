import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": new URL("./convex", import.meta.url).pathname,
    },
  },
  test: {
    environment: "node",
    include: ["convex/**/*.test.ts"],
  },
});
