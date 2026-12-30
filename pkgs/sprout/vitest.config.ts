import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    alias: { "cloudflare:workers": new URL("./tests/d1.mjs", import.meta.url).pathname },
  },
});
