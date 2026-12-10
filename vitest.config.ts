import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// 本番と同じマイグレーション（docs/deployment.md §1）を、Workers 上のテストの前に当てる
const migrations = await readD1Migrations("migrations");

// テストの棲み分けは coding-guide §5.1。
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          setupFiles: ["./vitest.setup.ts"],
          include: [
            "src/domain/**/*.test.ts",
            "src/contract/**/*.test.ts",
            "src/web/format/**/*.test.ts",
          ],
        },
      },
      {
        test: {
          name: "web",
          environment: "jsdom",
          include: ["src/web/{ui,state,screens}/**/*.test.{ts,tsx}"],
        },
      },
      {
        // Workers ＋ ローカルの D1 で動かす（coding-guide §5.1）
        plugins: [
          cloudflareTest({
            // wrangler.toml はリポジトリに置かないので（architecture §4.2）、設定を直接渡す
            miniflare: {
              compatibilityDate: "2026-12-05",
              d1Databases: ["DB"],
              bindings: { TEST_MIGRATIONS: migrations },
            },
          }),
        ],
        test: {
          name: "integration",
          setupFiles: ["./vitest.setup.ts"],
          include: ["test/integration/**/*.test.ts", "test/scenarios/**/*.test.ts"],
        },
      },
    ],
    coverage: {
      // Workers 上のテストは V8 のカバレッジに対応しないため、Node.js 側も Istanbul にそろえる（coding-guide §3.1）。
      // Workers 上のテストでも Istanbul で行・分岐を測れることは、Issue #18 で確かめた。
      provider: "istanbul",
      include: [
        "src/domain/**/*.ts",
        "src/contract/**/*.ts",
        "src/db/**/*.ts",
        "src/usecase/**/*.ts",
        "src/web/format/**/*.ts",
      ],
      exclude: ["**/*.test.ts"],
      reporter: ["text", "json-summary"],
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
