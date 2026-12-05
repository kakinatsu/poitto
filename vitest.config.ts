import { defineConfig } from "vitest/config";

// テストの棲み分けは coding-guide §5.1。
// Workers ＋ ローカルの D1 で動かすプロジェクト（test/integration・test/scenarios）は、段階 3 で足す。
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          setupFiles: ["./vitest.setup.ts"],
          include: ["src/domain/**/*.test.ts", "src/contract/**/*.test.ts"],
        },
      },
    ],
    coverage: {
      // Workers 上のテストは V8 のカバレッジに対応しないため、Node.js 側も Istanbul にそろえる（coding-guide §3.1）
      provider: "istanbul",
      include: ["src/domain/**/*.ts", "src/contract/**/*.ts"],
      exclude: ["**/*.test.ts"],
      reporter: ["text", "json-summary"],
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
