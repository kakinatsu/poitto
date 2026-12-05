// Issue #18：本物のローカル D1 で db・usecase をテストする方針が成り立つかを、継続して確かめる。
// テーブル定義は fixtures/migrations/ のテスト専用のもの。段階 3 で本物のマイグレーションに置き換える。
import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

beforeEach(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

afterEach(async () => {
  await reset();
});

const openCycle = async (): Promise<number> => {
  const row = await env.DB.prepare(
    "INSERT INTO cycles (started_at, debit_opening_balance, variable_budget) VALUES ('2026-12-01T00:00:00Z', 50000, 50000) RETURNING id",
  ).first<{ readonly id: number }>();
  expect(row).not.toBeNull();
  return row?.id ?? 0;
};

const changeCount = async (cycleId: number): Promise<number | undefined> => {
  const row = await env.DB.prepare("SELECT debit_change_count AS n FROM cycles WHERE id = ?")
    .bind(cycleId)
    .first<{ readonly n: number }>();
  return row?.n;
};

const insertExpense = (cycleId: number, amount: number, paymentKind: string) =>
  env.DB.prepare(
    "INSERT INTO expenses (cycle_id, occurred_on, amount, payment_kind) VALUES (?, '2026-12-05', ?, ?) RETURNING id",
  )
    .bind(cycleId, amount, paymentKind)
    .first<{ readonly id: number }>();

describe("(a') トリガーがテストの中で動く［schema §4.4］", () => {
  it("デビット支出を追加すると、変更回数が 1 増える", async () => {
    const cycleId = await openCycle();
    await insertExpense(cycleId, 1000, "debit");
    expect(await changeCount(cycleId)).toBe(1);
  });

  it("外部払いの支出を追加しても、変更回数は増えない", async () => {
    const cycleId = await openCycle();
    await insertExpense(cycleId, 1000, "external");
    expect(await changeCount(cycleId)).toBe(0);
  });

  it("デビット支出を削除すると、変更回数が 1 増える", async () => {
    const cycleId = await openCycle();
    const expense = await insertExpense(cycleId, 1000, "debit");
    await env.DB.prepare("DELETE FROM expenses WHERE id = ?")
      .bind(expense?.id ?? 0)
      .run();
    expect(await changeCount(cycleId)).toBe(2);
  });
});

describe("CHECK 制約と部分ユニークインデックスがテストの中で効く", () => {
  it("0 円の支出は CHECK 制約で拒まれる［schema §4.2］", async () => {
    const cycleId = await openCycle();
    await expect(insertExpense(cycleId, 0, "debit")).rejects.toThrow(/CHECK constraint failed/);
  });

  it("開いているサイクルは 2 件目を作れない［schema §4.1］", async () => {
    await openCycle();
    await expect(openCycle()).rejects.toThrow(/UNIQUE constraint failed/);
  });
});

describe("(a) テストごとに、空の D1 へマイグレーションを当てられる", () => {
  it("前のテストで作った行が残っていない", async () => {
    const row = await env.DB.prepare("SELECT count(*) AS n FROM cycles").first<{
      readonly n: number;
    }>();
    expect(row?.n).toBe(0);
  });
});
