import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // `pnpm dev` talks to the Compose stack.
    proxy: {
      "/api": "http://localhost:8080",
      "/.well-known/mercure": "http://localhost:8080",
    },
    fs: { allow: [".."] },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
