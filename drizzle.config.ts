import { defineConfig } from "drizzle-kit";

// マイグレーションの生成だけに使う（npx drizzle-kit generate）。適用は wrangler が行う（docs/deployment.md §1）。
// 出力先は wrangler.toml.example の migrations_dir と同じ（coding-guide §8、Issue #18 で確認）
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./migrations",
});
