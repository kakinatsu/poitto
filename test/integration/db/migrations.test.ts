// 本物のマイグレーション（migrations/）の制約とトリガーを、ローカルの D1 で確かめる（schema §4・§8 Q1）。
// 業務の手順を通さず、SQL を直接当てて、DB だけで守れているかを見る。
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { failedWith } from "../../../src/db/client";
import { useFreshDatabase } from "../deps";

useFreshDatabase();

const run = (query: string, ...values: unknown[]) =>
  env.DB.prepare(query)
    .bind(...values)
    .run();

const openCycle = async (): Promise<number> => {
  const row = await env.DB.prepare(
    "INSERT INTO cycles (started_at, debit_opening_balance, variable_budget) VALUES ('2026-12-01T00:00:00.000Z', 50000, 50000) RETURNING id",
  ).first<{ readonly id: number }>();
  return row?.id ?? 0;
};

const addCategory = async (): Promise<number> => {
  const row = await env.DB.prepare(
    "INSERT INTO categories (name, default_payment_kind, counts_toward_daily_cap, sort_order) VALUES ('食費', 'debit', 1, 0) RETURNING id",
  ).first<{ readonly id: number }>();
  return row?.id ?? 0;
};

const addExpense = async (cycleId: number, categoryId: number, paymentKind: string) => {
  const row = await env.DB.prepare(
    "INSERT INTO expenses (cycle_id, occurred_on, amount, category_id, payment_kind, source, created_at, updated_at) VALUES (?, '2026-12-05', 1000, ?, ?, 'web', 'x', 'x') RETURNING id",
  )
    .bind(cycleId, categoryId, paymentKind)
    .first<{ readonly id: number }>();
  return row?.id ?? 0;
};

const addTopUp = async (cycleId: number) => {
  const row = await env.DB.prepare(
    "INSERT INTO debit_top_ups (cycle_id, occurred_on, amount, created_at, updated_at) VALUES (?, '2026-12-05', 5000, 'x', 'x') RETURNING id",
  )
    .bind(cycleId)
    .first<{ readonly id: number }>();
  return row?.id ?? 0;
};

const changeCount = async (cycleId: number) =>
  (
    await env.DB.prepare("SELECT debit_change_count AS n FROM cycles WHERE id = ?")
      .bind(cycleId)
      .first<{ readonly n: number }>()
  )?.n;

const close = (cycleId: number) =>
  run("UPDATE cycles SET closed_at = '2026-12-27T00:00:00.000Z' WHERE id = ?", cycleId);

describe("デビット関連の変更回数のトリガー（schema §4.4、決定 Q1）", () => {
  it("デビット払いの支出の追加・修正・削除で 1 ずつ増え、外部払いだけの操作では増えない", async () => {
    const cycleId = await openCycle();
    const categoryId = await addCategory();
    const debit = await addExpense(cycleId, categoryId, "debit");
    expect(await changeCount(cycleId)).toBe(1);
    await run("UPDATE expenses SET amount = 2000 WHERE id = ?", debit);
    expect(await changeCount(cycleId)).toBe(2);
    await run("DELETE FROM expenses WHERE id = ?", debit);
    expect(await changeCount(cycleId)).toBe(3);

    const external = await addExpense(cycleId, categoryId, "external");
    await run("UPDATE expenses SET amount = 2000 WHERE id = ?", external);
    await run("DELETE FROM expenses WHERE id = ?", external);
    expect(await changeCount(cycleId)).toBe(3);
  });

  it("支払方法をデビットへ、またはデビットから変える修正で増える", async () => {
    const cycleId = await openCycle();
    const categoryId = await addCategory();
    const id = await addExpense(cycleId, categoryId, "external");
    await run("UPDATE expenses SET payment_kind = 'debit' WHERE id = ?", id);
    expect(await changeCount(cycleId)).toBe(1);
    await run("UPDATE expenses SET payment_kind = 'external' WHERE id = ?", id);
    expect(await changeCount(cycleId)).toBe(2);
  });

  it("途中補充は、追加・修正・削除のすべてで増える", async () => {
    const cycleId = await openCycle();
    const id = await addTopUp(cycleId);
    await run("UPDATE debit_top_ups SET amount = 6000 WHERE id = ?", id);
    await run("DELETE FROM debit_top_ups WHERE id = ?", id);
    expect(await changeCount(cycleId)).toBe(3);
  });
});

describe("閉じたサイクルへの書き込みを防ぐトリガー（schema §4.5）", () => {
  it("閉じたサイクルの支出は、追加・修正・削除できない。失敗は cycle_closed で見分けられる", async () => {
    const cycleId = await openCycle();
    const categoryId = await addCategory();
    const id = await addExpense(cycleId, categoryId, "debit");
    await close(cycleId);
    for (const attempt of [
      () => addExpense(cycleId, categoryId, "debit"),
      () => run("UPDATE expenses SET amount = 5 WHERE id = ?", id),
      () => run("DELETE FROM expenses WHERE id = ?", id),
    ]) {
      const error = await attempt().then(
        () => null,
        (e: unknown) => e,
      );
      expect(failedWith(error, "cycle_closed")).toBe(true);
    }
  });

  it("閉じたサイクルの途中補充も、追加・修正・削除できない", async () => {
    const cycleId = await openCycle();
    const id = await addTopUp(cycleId);
    await close(cycleId);
    await expect(addTopUp(cycleId)).rejects.toThrow(/cycle_closed/);
    await expect(run("UPDATE debit_top_ups SET amount = 1 WHERE id = ?", id)).rejects.toThrow(
      /cycle_closed/,
    );
    await expect(run("DELETE FROM debit_top_ups WHERE id = ?", id)).rejects.toThrow(/cycle_closed/);
  });

  it("開いているサイクルへ支出を移す修正も、元のサイクルが閉じていれば拒む", async () => {
    const closed = await openCycle();
    const categoryId = await addCategory();
    const id = await addExpense(closed, categoryId, "debit");
    await close(closed);
    const open = await openCycle();
    await expect(run("UPDATE expenses SET cycle_id = ? WHERE id = ?", open, id)).rejects.toThrow(
      /cycle_closed/,
    );
    const topUp = await addTopUp(open);
    await expect(
      run("UPDATE debit_top_ups SET cycle_id = ? WHERE id = ?", closed, topUp),
    ).rejects.toThrow(/cycle_closed/);
  });

  it("バッチの途中でトリガーが失敗すると、バッチ全体が取り消される（段階 3 で確かめる項目）", async () => {
    const cycleId = await openCycle();
    const categoryId = await addCategory();
    await close(cycleId);
    const batch = env.DB.batch([
      env.DB.prepare(
        "INSERT INTO categories (name, default_payment_kind, counts_toward_daily_cap, sort_order) VALUES ('日用品', 'debit', 0, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO expenses (cycle_id, occurred_on, amount, category_id, payment_kind, source, created_at, updated_at) VALUES (?, '2026-12-05', 1000, ?, 'debit', 'web', 'x', 'x')",
      ).bind(cycleId, categoryId),
    ]);
    await expect(batch).rejects.toThrow(/cycle_closed/);
    const count = await env.DB.prepare("SELECT count(*) AS n FROM categories").first<{
      readonly n: number;
    }>();
    expect(count?.n).toBe(1);
  });
});

describe("CHECK 制約と部分ユニークインデックス", () => {
  it("開いているサイクルは 2 件目を作れない（schema §4.1）", async () => {
    await openCycle();
    await expect(openCycle()).rejects.toThrow(/UNIQUE constraint failed/);
  });

  it("支出の金額は 1〜1億円（schema §4.2、要件 §6 金額の制約）", async () => {
    const cycleId = await openCycle();
    const categoryId = await addCategory();
    const insert = (amount: number) =>
      run(
        "INSERT INTO expenses (cycle_id, occurred_on, amount, category_id, payment_kind, source, created_at, updated_at) VALUES (?, '2026-12-05', ?, ?, 'debit', 'web', 'x', 'x')",
        cycleId,
        amount,
        categoryId,
      );
    await expect(insert(0)).rejects.toThrow(/CHECK constraint failed/);
    await expect(insert(100_000_001)).rejects.toThrow(/CHECK constraint failed/);
    await expect(insert(100_000_000)).resolves.toBeDefined();
  });

  it("設定は 1 行だけで、配分ルールと返済の列の組み合わせを守る（schema §3.1）", async () => {
    const insert = (id: number, rule: string, label: string | null, fixed: number | null) =>
      run(
        "INSERT INTO settings (id, default_salary, variable_budget, payday, reminder_offset_days, push_enabled, external_payment_label, sweep_rule, sweep_repay_label, sweep_repay_fixed, updated_at) VALUES (?, 0, 0, 25, 3, 0, 'Suica', ?, ?, ?, 'x')",
        id,
        rule,
        label,
        fixed,
      );
    await expect(insert(2, "savings_only", null, null)).rejects.toThrow(/CHECK constraint failed/);
    await expect(insert(1, "fixed", null, 1000)).rejects.toThrow(/CHECK constraint failed/);
    await expect(insert(1, "savings_only", "返済", null)).rejects.toThrow(
      /CHECK constraint failed/,
    );
    await expect(insert(1, "fixed", "返済", 1000)).resolves.toBeDefined();
  });

  it("カテゴリの名前は空白だけにできず、重複もできない（schema §1.7・§3.2）", async () => {
    await addCategory();
    await expect(addCategory()).rejects.toThrow(/UNIQUE constraint failed/);
    await expect(
      run(
        "INSERT INTO categories (name, default_payment_kind, counts_toward_daily_cap, sort_order) VALUES ('  ', 'debit', 0, 0)",
      ),
    ).rejects.toThrow(/CHECK constraint failed/);
  });

  it("外部キーは既定で検査される（schema §1.7）", async () => {
    await expect(addExpense(999, 999, "debit")).rejects.toThrow(/FOREIGN KEY constraint failed/);
  });
});
