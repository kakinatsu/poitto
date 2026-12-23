import { defineConfig } from "vitest/config";

// ミューテーションテスト（stryker.config.json）専用の設定。
// 変異させるのは src/domain/・src/contract/ だけ（coding-guide §5.2）なので、それを確かめる Node.js のテストだけを動かす。
// Workers ＋ D1 の結合テストまで変異のたびに動かすと、CI の制限時間（ci.yml の timeout-minutes）を超えるため。
// contract-domain.test.ts は test/integration/ にあるが、contract と domain だけを読むので Node.js で動く。
export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
    include: [
      "src/domain/**/*.test.ts",
      "src/contract/**/*.test.ts",
      "test/integration/contract-domain.test.ts",
    ],
  },
});
