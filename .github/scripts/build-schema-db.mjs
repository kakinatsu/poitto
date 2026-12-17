// migrations/ の SQL を、空の SQLite に順に当てる。できた DB を tbls が読み、docs/generated/db/ の表定義を作る。
//
// 当てる順は migrations/meta/_journal.json の entries の順とする。D1 と drizzle-kit が当てる順と同じにするためである。
// SQL は drizzle-kit の区切り（--> statement-breakpoint）ごとに分けず、ファイル全体を 1 回で実行する。
// exec は複数の文を順に実行するので、区切りで分ける必要がない。
//
// 使い方：
//   node .github/scripts/build-schema-db.mjs [出力先]   # 既定の出力先は schema-docs.sqlite（.gitignore の *.sqlite* で除外）
// 終了コード：0 = 作れた、1 = 作れなかった（SQL の失敗、ファイルがない、など）

import { existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(import.meta.url), "../../..");
const migrationsDir = join(root, "migrations");
const output = resolve(process.argv[2] ?? join(root, "schema-docs.sqlite"));

const journal = JSON.parse(readFileSync(join(migrationsDir, "meta/_journal.json"), "utf8"));
const tags = journal.entries.map((entry) => entry.tag);
if (tags.length === 0) {
  console.error("migrations/meta/_journal.json に entries がありません。");
  process.exit(1);
}

// 前回の DB が残っていると、同じ表を作ろうとして失敗するか、消した表が残る。毎回作り直す
rmSync(output, { force: true });
const db = new DatabaseSync(output);
try {
  // D1 と同じく、外部キーの検査を有効にする（schema.md §1.7）
  db.exec("PRAGMA foreign_keys = ON;");
  for (const tag of tags) {
    const file = join(migrationsDir, `${tag}.sql`);
    if (!existsSync(file)) {
      throw new Error(`_journal.json にある ${tag}.sql が migrations/ にありません。`);
    }
    db.exec(readFileSync(file, "utf8"));
    console.log(`適用しました：${tag}.sql`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  db.close();
}
if (process.exitCode === 1) {
  rmSync(output, { force: true });
} else {
  console.log(`作りました：${output}`);
}
