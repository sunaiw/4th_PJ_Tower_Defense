import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  // `npm run dev` + `npm run dev:server` (wrangler dev on 8787): the CO-OP API / WebSocket go to the local worker
  server: { proxy: { "/api": { target: "http://127.0.0.1:8787", ws: true } } },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
