import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      // Includes files no test loads. ../common is counted here, since the server's tests check its validation.
      include: ["**/*.ts", "../common/**/*.ts"],
      exclude: ["**/*.test.ts", "test/**", "types/**", "dist/**"],
      allowExternal: true,
      reporter: ["text", "json-summary"],
    },
  },
});
