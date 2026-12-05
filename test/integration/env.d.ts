// Workers 上のテストで使うバインディングの型（vitest.config.ts の integration プロジェクトで渡す）
declare namespace Cloudflare {
  interface Env {
    readonly DB: D1Database;
    readonly TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}
