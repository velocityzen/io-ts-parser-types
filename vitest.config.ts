import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      include: ["lib/**/*.ts"],
      // lib is small enough to keep fully covered: test:coverage fails below 100%
      thresholds: { 100: true },
    },
    typecheck: {
      enabled: true,
      // covers lib and tests; tsconfig.json only covers lib
      tsconfig: "./tsconfig.eslint.json",
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/*.test.ts"],
        },
      },
    ],
  },
});
