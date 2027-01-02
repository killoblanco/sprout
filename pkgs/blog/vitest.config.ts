import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    alias: { "cloudflare:workers": new URL("../sprout/tests/d1.mjs", import.meta.url).pathname },
  },
});
