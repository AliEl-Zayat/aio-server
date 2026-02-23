import { defineConfig } from "vitest/config";
import tsconfig from "./tsconfig.json" with { type: "json" };

// Minimal env so config and Prisma can load (use test DB or leave unconnected for unit-only)
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = "postgresql://localhost:5432/aio_test?schema=public";
}
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "test-jwt-secret-at-least-32-characters";
}

export default defineConfig({
  test: {
    globals: false,
    environment: "node",
    include: ["__tests__/**/*.test.ts"],
  },
  resolve: {
    extensions: [".ts"],
  },
  esbuild: {
    target: (tsconfig.compilerOptions as { target?: string }).target ?? "ES2022",
  },
});
