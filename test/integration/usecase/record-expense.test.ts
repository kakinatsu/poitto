// 支出の記録（要件 §5.2）と、合計の上限による記録時の拒否（要件 §6 合計の上限、domain-design §8）

import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { PlainDate } from "../../../src/domain/calendar/plain-date";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import { updateCategories } from "../../../src/usecase/category/categories";
import { editExpense, editTopUp, recordTopUp } from "../../../src/usecase/expense/manage-records";
import {
  type RecordExpenseInput,
  recordExpense,
} from "../../../src/usecase/expense/record-expense";
import { requireSetup } from "../../../src/usecase/setup/require-setup";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();

const date = (y: number, m: number, d: number) => PlainDate.of(y, m, d).unwrap();
const food = Id.of<"Category">(1).unwrap();

const entry = (overrides: Partial<RecordExpenseInput> = {}): RecordExpenseInput => ({
  amount: Yen.input.positive(1_200).unwrap(),
  categoryId: food,
  paymentKind: null,
  occurredOn: null,
  memo: null,
  source: "web",
  ...overrides,
});

/** 2026-12-03（木）09:00 にセットアップし、食費（既定はデビット）と Suica（既定は外部払い）を登録する */
const setUpDeps = async () => {
  const deps = buildDeps(jst("2026-12-03T09:00"));
  await setUp(deps, {
    payday: DayOfMonth.of(25).unwrap(),
    defaultSalary: Yen.input.nonNegative(250_000).unwrap(),
    variableBudget: Yen.input.nonNegative(50_000).unwrap(),
    debitOpeningBalance: null,
  });
  const category = (name: string, kind: "debit" | "external", archived = false) => ({
    id: null,
    name: NonEmptyText.of(name).unwrap(),
    defaultPaymentKind: kind,
    cycleLimit: null,
    countsTowardDailyCap: false,
    archived,
  });
  await updateCategories(deps, [
    category("食費", "debit"),
    category("交通", "external"),
    category("旧", "debit", true),
  ]);
  deps.clock.set(jst("2026-12-07T21:30"));
  return deps;
};

describe("recordExpense（要件 §5.2）", () => {
  it("発生日を省略すると今日（JST）、支払方法を省略するとカテゴリの既定で記録する", async () => {
    const deps = await setUpDeps();
    const result = await recordExpense(deps, entry());
    expect(result).toEqual(
      Result.ok({
        id: 1,
        cycleId: 1,
        createdAt: deps.clock.now(),
        occurredOn: date(2026, 12, 7),
        amount: 1_200,
        categoryId: 1,
        paymentKind: "debit",
        memo: null,
        source: "web",
      }),
    );
    // デビット払いなので、変更回数のトリガーが動く（schema §4.4）
    const state = (await requireSetup(deps.setup)).unwrap();
    expect(state.cycle.debitChangeCount).toBe(1);
  });

  it("JST の 0 時をまたぐと、日付は JST で決まる（UTC ではまだ前日）", async () => {
    const deps = await setUpDeps();
    deps.clock.set(jst("2026-12-08T00:30"));
    const r = await recordExpense(deps, entry());
    expect(r.unwrap().occurredOn).toBe(date(2026, 12, 8));
  });

  it("支払方法・発生日・メモを指定すると、そのとおりに記録する", async () => {
    const deps = await setUpDeps();
    const r = await recordExpense(
      deps,
      entry({
        paymentKind: "external",
        occurredOn: date(2026, 12, 3),
        memo: NonEmptyText.of("ランチ").unwrap(),
      }),
    );
    expect(r.unwrap()).toMatchObject({
      paymentKind: "external",
      occurredOn: date(2026, 12, 3),
      memo: "ランチ",
    });
  });

  it("発生日は今のサイクルの開始日〜今日に限る", async () => {
    const deps = await setUpDeps();
    const outOfRange = Result.err({
      type: "OccurredOnOutOfRange",
      earliest: date(2026, 12, 3),
      latest: date(2026, 12, 7),
    });
    expect(await recordExpense(deps, entry({ occurredOn: date(2026, 12, 2) }))).toEqual(outOfRange);
    expect(await recordExpense(deps, entry({ occurredOn: date(2026, 12, 8) }))).toEqual(outOfRange);
  });

  it("無いカテゴリは CategoryNotFound、アーカイブ済みは CategoryArchived", async () => {
    const deps = await setUpDeps();
    expect(await recordExpense(deps, entry({ categoryId: Id.of<"Category">(9).unwrap() }))).toEqual(
      Result.err({ type: "CategoryNotFound", id: 9 }),
    );
    expect(await recordExpense(deps, entry({ categoryId: Id.of<"Category">(3).unwrap() }))).toEqual(
      Result.err({ type: "CategoryArchived" }),
    );
  });

  it("セットアップ前は NotSetUp", async () => {
    const deps = buildDeps(jst("2026-12-07T21:30"));
    expect(await recordExpense(deps, entry())).toEqual(Result.err({ type: "NotSetUp" }));
  });
});

describe("recordExpense の合計の上限（要件 §6 合計の上限）", () => {
  // 1 件 1億円以下の支出を 1 万件入れるのは遅いので、合計だけを持つ行を SQL で直接入れる。
  // CHECK（1 件 1億円以下）を通すため、1億円の行を必要な数だけ入れる
  const fill = async (cycleId: number, occurredOn: string, count: number) => {
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
       INSERT INTO expenses (cycle_id, occurred_on, amount, category_id, payment_kind, source, created_at, updated_at)
       SELECT ?, ?, 100000000, 1, 'external', 'web', 'x', 'x' FROM n`,
    )
      .bind(count, cycleId, occurredOn)
      .run();
  };

  it("サイクルの合計が 1兆円を超える支出は cycle_expenses で拒み、何も書かない", async () => {
    const deps = await setUpDeps();
    // 前の週（12/3〜12/6 は 12/7 と別の週）に、1兆円 − 1,000円 まで入れる
    await fill(1, "2026-12-04", 9_999);
    await env.DB.prepare(
      "INSERT INTO expenses (cycle_id, occurred_on, amount, category_id, payment_kind, source, created_at, updated_at) VALUES (1, '2026-12-05', 99999000, 1, 'external', 'web', 'x', 'x')",
    ).run();
    expect(
      (await recordExpense(deps, entry({ amount: Yen.input.positive(1_000).unwrap() }))).isOk(),
    ).toBe(true);
    expect(
      await editExpense(deps, Id.of<"Expense">(10001).unwrap(), {
        amount: Yen.input.positive(1001).unwrap(),
      }),
    ).toEqual(Result.err({ type: "AboveTotalLimit", scope: "cycle_expenses" }));
    expect(await recordExpense(deps, entry({ amount: Yen.input.positive(1).unwrap() }))).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "cycle_expenses" }),
    );
  });

  it("暦週の合計は、前のサイクルの同じ週の支出も合わせて数える（week_expenses）", async () => {
    const deps = await setUpDeps();
    // 前のサイクル（12/1 に閉じたもの）に、12/3 と同じ週（11/30〜12/6）の 12/1 の支出を 1兆円ちょうど入れる。
    // 閉じたサイクルには書けないので（schema §4.5）、開いた状態で入れてから閉じる
    const sql = (query: string) => env.DB.prepare(query).run();
    await sql("UPDATE cycles SET closed_at = '2026-12-03T00:00:00.000Z' WHERE id = 1");
    await sql(
      "INSERT INTO cycles (id, started_at, debit_opening_balance, variable_budget) VALUES (99, '2026-11-01T00:00:00.000Z', 0, 0)",
    );
    await fill(99, "2026-12-01", 10_000);
    await sql("UPDATE cycles SET closed_at = '2026-12-01T00:00:00.000Z' WHERE id = 99");
    await sql("UPDATE cycles SET closed_at = NULL WHERE id = 1");

    // 同じ週の 12/3 は拒む。今のサイクルの合計は 0 円なので、サイクルの上限ではない
    expect(await recordExpense(deps, entry({ occurredOn: date(2026, 12, 3) }))).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "week_expenses" }),
    );
    const original = (await recordExpense(deps, entry())).unwrap();
    expect(await editExpense(deps, original.id, { occurredOn: date(2026, 12, 3) })).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "week_expenses" }),
    );
    // 次の週の 12/7 は受け付ける
    expect((await recordExpense(deps, entry())).isOk()).toBe(true);
  });
});

describe("明細の変更", () => {
  it("発生日・カテゴリの変更とアーカイブ済みの選択", async () => {
    const deps = await setUpDeps();
    const old = (await recordExpense(deps, entry())).unwrap();
    const categoryId = Id.of<"Category">(2).unwrap();
    expect(
      (await editExpense(deps, old.id, { categoryId, occurredOn: date(2026, 12, 4) })).unwrap(),
    ).toMatchObject({ categoryId, paymentKind: "debit", occurredOn: date(2026, 12, 4) });
    expect(await editExpense(deps, old.id, { categoryId: Id.of<"Category">(3).unwrap() })).toEqual(
      Result.err({ type: "CategoryArchived" }),
    );
    expect(await editExpense(deps, old.id, { categoryId: Id.of<"Category">(99).unwrap() })).toEqual(
      Result.err({ type: "CategoryNotFound", id: 99 }),
    );
  });
  it("途中補充の合計が上限のとき増額と追加だけを拒む", async () => {
    const deps = await setUpDeps();
    const old = (
      await recordTopUp(deps, {
        amount: Yen.input.positive(99999999).unwrap(),
        occurredOn: date(2026, 12, 4),
      })
    ).unwrap();
    await env.DB.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<9999)
 INSERT INTO debit_top_ups (cycle_id,occurred_on,amount,created_at,updated_at) SELECT 1,'2026-12-04',100000000,'x','x' FROM n`).run();
    const one = Yen.input.positive(1).unwrap();
    expect((await recordTopUp(deps, { amount: one })).isOk()).toBe(true);
    expect(await recordTopUp(deps, { amount: one })).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "cycle_top_ups" }),
    );
    expect(
      await editTopUp(deps, old.id, { amount: Yen.input.positive(100000000).unwrap() }),
    ).toEqual(Result.err({ type: "AboveTotalLimit", scope: "cycle_top_ups" }));
    expect(
      (await editTopUp(deps, old.id, { occurredOn: date(2026, 12, 5) })).unwrap().occurredOn,
    ).toBe(date(2026, 12, 5));
  });
  it("読み取り後に別の操作が明細を削除しても書き戻さない", async () => {
    const deps = await setUpDeps();
    const expense = (await recordExpense(deps, entry())).unwrap();
    const topUp = (await recordTopUp(deps, { amount: expense.amount })).unwrap();
    const records = {
      ...deps.records,
      updateExpense: async (...args: Parameters<typeof deps.records.updateExpense>) => {
        await deps.records.deleteExpense(args[0], args[1]);
        return deps.records.updateExpense(...args);
      },
      updateTopUp: async (...args: Parameters<typeof deps.records.updateTopUp>) => {
        await deps.records.deleteTopUp(args[0], args[1]);
        return deps.records.updateTopUp(...args);
      },
    };
    expect(await editExpense({ ...deps, records }, expense.id, { memo: null })).toEqual(
      Result.err({ type: "RecordNotFound", resource: "expense" }),
    );
    expect(await editTopUp({ ...deps, records }, topUp.id, { memo: null })).toEqual(
      Result.err({ type: "RecordNotFound", resource: "top_up" }),
    );
  });
});
