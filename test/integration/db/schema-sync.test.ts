// src/db/schema.ts（Drizzle の定義）と migrations/ の SQL がずれていないかを確かめる。
// schema.ts だけを直して drizzle-kit generate を忘れると、型と本番のテーブルが食い違う
import { env } from "cloudflare:workers";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import {
  categories,
  cycles,
  debitTopUps,
  expenses,
  recurringCosts,
  reflectionDeliveries,
  settings,
  settlementCostLines,
  settlements,
  settlementTransfers,
} from "../../../src/db/schema";

const migrationSql = env.TEST_MIGRATIONS.flatMap((m) => m.queries).join("\n");

describe("schema.ts と migrations/ の対応", () => {
  for (const table of [
    categories,
    settings,
    cycles,
    expenses,
    debitTopUps,
    recurringCosts,
    reflectionDeliveries,
    settlements,
    settlementCostLines,
    settlementTransfers,
  ]) {
    const config = getTableConfig(table);
    it(`${config.name}：テーブル・列・CHECK・インデックスが、マイグレーションにある`, () => {
      expect(migrationSql).toContain(`CREATE TABLE \`${config.name}\``);
      for (const column of config.columns) {
        expect(migrationSql).toContain(`\`${column.name}\``);
      }
      for (const check of config.checks) {
        expect(migrationSql).toContain(`CONSTRAINT "${check.name}"`);
      }
      for (const index of config.indexes) {
        expect(migrationSql).toContain(`\`${index.config.name}\``);
      }
      // 外部キーの参照先（drizzle の遅延評価の関数を実行する）
      for (const fk of config.foreignKeys) {
        expect(migrationSql).toContain(
          `REFERENCES \`${getTableConfig(fk.reference().foreignTable).name}\``,
        );
      }
    });
  }
});
