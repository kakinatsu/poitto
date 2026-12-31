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
    "INSERT INTO cycles (started_at, opening_net_balance) VALUES ('2026-12-01T00:00:00.000Z', 50000) RETURNING id",
  ).first<{ readonly id: number }>();
  return row?.id ?? 0;
};

const addBudgetBox = async (name = "それ以外", sortOrder = 0): Promise<number> => {
  const row = await env.DB.prepare(
    "INSERT INTO budget_boxes (name, kind, amount, sort_order) VALUES (?, 'period', 50000, ?) RETURNING id",
  )
    .bind(name, sortOrder)
    .first<{ readonly id: number }>();
  return row?.id ?? 0;
};

const addCategory = async (budgetBoxId: number, name = "食費"): Promise<number> => {
  const row = await env.DB.prepare(
    "INSERT INTO categories (name, budget_box_id, sort_order) VALUES (?, ?, 0) RETURNING id",
  )
    .bind(name, budgetBoxId)
    .first<{ readonly id: number }>();
  return row?.id ?? 0;
};

const addExpense = async (cycleId: number, categoryId: number, amount = 1000, pointsUsed = 0) => {
  const row = await env.DB.prepare(
    "INSERT INTO expenses (cycle_id, occurred_on, amount, points_used, category_id, source, created_at, updated_at) VALUES (?, '2026-12-05', ?, ?, ?, 'web', 'x', 'x') RETURNING id",
  )
    .bind(cycleId, amount, pointsUsed, categoryId)
    .first<{ readonly id: number }>();
  return row?.id ?? 0;
};

const changeCount = async (cycleId: number) =>
  (
    await env.DB.prepare("SELECT expense_change_count AS n FROM cycles WHERE id = ?")
      .bind(cycleId)
      .first<{ readonly n: number }>()
  )?.n;

const close = (cycleId: number) =>
  run("UPDATE cycles SET closed_at = '2026-12-27T00:00:00.000Z' WHERE id = ?", cycleId);

describe("支出の変更回数のトリガー（schema §4.4）", () => {
  it("支出の追加・修正・削除のすべてで 1 ずつ増え、サイクル移動時は両方で増える", async () => {
    const cycleId = await openCycle();
    const boxId = await addBudgetBox();
    const categoryId = await addCategory(boxId);
    const id = await addExpense(cycleId, categoryId);
    expect(await changeCount(cycleId)).toBe(1);
    await run("UPDATE expenses SET amount = 2000 WHERE id = ?", id);
    expect(await changeCount(cycleId)).toBe(2);
    await run("UPDATE expenses SET points_used = 500 WHERE id = ?", id);
    expect(await changeCount(cycleId)).toBe(3);
    await run("DELETE FROM expenses WHERE id = ?", id);
    expect(await changeCount(cycleId)).toBe(4);
  });
});

describe("閉じたサイクルへの書き込みを防ぐトリガー（schema §4.5）", () => {
  it("閉じたサイクルの支出は、追加・修正・削除できない。失敗は cycle_closed で見分けられる", async () => {
    const cycleId = await openCycle();
    const boxId = await addBudgetBox();
    const categoryId = await addCategory(boxId);
    const id = await addExpense(cycleId, categoryId);
    await close(cycleId);
    for (const attempt of [
      () => addExpense(cycleId, categoryId),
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

  it("開いているサイクルへ支出を移す修正も、元のサイクルが閉じていれば拒む", async () => {
    const closed = await openCycle();
    const boxId = await addBudgetBox();
    const categoryId = await addCategory(boxId);
    const id = await addExpense(closed, categoryId);
    await close(closed);
    const open = await openCycle();
    await expect(run("UPDATE expenses SET cycle_id = ? WHERE id = ?", open, id)).rejects.toThrow(
      /cycle_closed/,
    );
  });

  it("バッチの途中でトリガーが失敗すると、バッチ全体が取り消される", async () => {
    const cycleId = await openCycle();
    const boxId = await addBudgetBox();
    const categoryId = await addCategory(boxId);
    await close(cycleId);
    const batch = env.DB.batch([
      env.DB.prepare(
        "INSERT INTO categories (name, budget_box_id, sort_order) VALUES ('日用品', ?, 1)",
      ).bind(boxId),
      env.DB.prepare(
        "INSERT INTO expenses (cycle_id, occurred_on, amount, points_used, category_id, source, created_at, updated_at) VALUES (?, '2026-12-05', 1000, 0, ?, 'web', 'x', 'x')",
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

  it("支出は cash とポイント各 0〜1億円、合計 1 円以上（schema §4.2、要件 §6）", async () => {
    const cycleId = await openCycle();
    const boxId = await addBudgetBox();
    const categoryId = await addCategory(boxId);
    await expect(addExpense(cycleId, categoryId, 0, 0)).rejects.toThrow(/CHECK constraint failed/);
    await expect(addExpense(cycleId, categoryId, 100_000_001, 0)).rejects.toThrow(
      /CHECK constraint failed/,
    );
    await expect(addExpense(cycleId, categoryId, 0, 100_000_001)).rejects.toThrow(
      /CHECK constraint failed/,
    );
    await expect(addExpense(cycleId, categoryId, 0, 1)).resolves.toBeGreaterThan(0);
    await expect(
      addExpense(cycleId, categoryId, 100_000_000, 100_000_000),
    ).resolves.toBeGreaterThan(0);
  });

  it("設定は 1 行だけで、配分ルールと返済の列の組み合わせを守る（schema §3.1）", async () => {
    const insert = (id: number, rule: string, label: string | null, fixed: number | null) =>
      run(
        "INSERT INTO settings (id, default_salary, payday, reminder_offset_days, push_enabled, sweep_rule, sweep_repay_label, sweep_repay_fixed, updated_at) VALUES (?, 0, 25, 3, 0, ?, ?, ?, 'x')",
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

  it("予算の枠・カテゴリ・カードの名前は空白だけにできず、重複もできない（schema §1.7・§3）", async () => {
    const boxId = await addBudgetBox();
    await expect(addBudgetBox()).rejects.toThrow(/UNIQUE constraint failed/);
    await expect(
      run(
        "INSERT INTO budget_boxes (name, kind, amount, sort_order) VALUES ('  ', 'period', 0, 1)",
      ),
    ).rejects.toThrow(/CHECK constraint failed/);

    await addCategory(boxId);
    await expect(addCategory(boxId)).rejects.toThrow(/UNIQUE constraint failed/);
    await expect(
      run("INSERT INTO categories (name, budget_box_id, sort_order) VALUES ('  ', ?, 0)", boxId),
    ).rejects.toThrow(/CHECK constraint failed/);

    await run("INSERT INTO cards (name, sort_order) VALUES ('Aカード', 0)");
    await expect(run("INSERT INTO cards (name, sort_order) VALUES ('Aカード', 1)")).rejects.toThrow(
      /UNIQUE constraint failed/,
    );
    await expect(run("INSERT INTO cards (name, sort_order) VALUES ('  ', 1)")).rejects.toThrow(
      /CHECK constraint failed/,
    );
  });

  it("外部キーは既定で検査される（schema §1.7）", async () => {
    await expect(addExpense(999, 999)).rejects.toThrow(/FOREIGN KEY constraint failed/);
  });
});

it("定期支出の発生パターンと区分は片方だけでも NULL にできない", async () => {
  const cycle = await openCycle();
  await run(
    "INSERT INTO settlements (cycle_id,status,current_step,started_at) VALUES (?, 'draft',1,?)",
    cycle,
    "2026-12-01T00:00:00.000Z",
  );
  await run(
    "INSERT INTO recurring_costs (name,cost_group,kind,amount,charge_day,sort_order) VALUES ('家賃','living','fixed',70000,27,0)",
  );
  const insert = (kind: string | null, group: string | null) =>
    run(
      "INSERT INTO settlement_cost_lines (settlement_id,source,recurring_cost_id,rule_kind,cost_group,name,charge_day,amount,confirmed,sort_order) VALUES (1,'recurring_cost',1,?,?,'家賃',27,70000,1,0)",
      kind,
      group,
    );
  await expect(insert(null, "living")).rejects.toThrow(
    /settlement_cost_lines_source_columns_check/,
  );
  await expect(insert("fixed", null)).rejects.toThrow(/settlement_cost_lines_source_columns_check/);
  await insert("fixed", "living");
});

describe("from_savings の制約とマイグレーション（Issue #182）", () => {
  it("from_savings は 0 か 1 だけを受け付け、更新で expense_change_count が増える", async () => {
    const cycleId = await openCycle();
    const boxId = await addBudgetBox();
    const categoryId = await addCategory(boxId);
    const id = await addExpense(cycleId, categoryId);
    expect(await changeCount(cycleId)).toBe(1);
    await expect(run("UPDATE expenses SET from_savings = 2 WHERE id = ?", id)).rejects.toThrow(
      /CHECK constraint failed/,
    );
    await run("UPDATE expenses SET from_savings = 1 WHERE id = ?", id);
    expect(await changeCount(cycleId)).toBe(2);
  });

  it("既存の支出がある DB に 0003 を当てるとすべて 0 になり、expenses のトリガー 6 個が残る", async () => {
    const { applyD1Migrations, reset } = await import("cloudflare:test");
    await reset();
    const prior = env.TEST_MIGRATIONS.filter((m) => m.name !== "0003_expense_from_savings.sql");
    const target = env.TEST_MIGRATIONS.filter((m) => m.name === "0003_expense_from_savings.sql");
    expect(target).toHaveLength(1);
    await applyD1Migrations(env.DB, prior);
    const cycleId = await openCycle();
    const boxId = await addBudgetBox();
    const categoryId = await addCategory(boxId);
    await addExpense(cycleId, categoryId, 1_500);
    await addExpense(cycleId, categoryId, 2_500);

    await applyD1Migrations(env.DB, target);
    const rows = (
      await env.DB.prepare("SELECT amount, from_savings FROM expenses ORDER BY id").all<{
        readonly amount: number;
        readonly from_savings: number;
      }>()
    ).results;
    expect(rows).toEqual([
      { amount: 1_500, from_savings: 0 },
      { amount: 2_500, from_savings: 0 },
    ]);
    const triggers = (
      await env.DB.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'expenses' ORDER BY name",
      ).all<{ readonly name: string }>()
    ).results;
    expect(triggers).toHaveLength(6);
  });
});

describe("interval_months と renewal_year の制約とマイグレーション 0004（Issue #196）", () => {
  it("recurring_costs と settlement_cost_lines の不正な N・年の組み合わせを DB が拒む", async () => {
    const insertMaster = (kind: string, n: number | string, year: number | null) =>
      run(
        "INSERT INTO recurring_costs (name, cost_group, kind, amount, renewal_month, charge_day, sort_order, interval_months, renewal_year) VALUES ('費用', 'subscription', ?, ?, ?, 20, 0, ?, ?)",
        kind,
        kind === "fixed" || kind === "annual_reserve" ? 12_000 : null,
        kind === "annual_reserve" ? 1 : null,
        n,
        year,
      );
    for (const [kind, n, year] of [
      ["annual_reserve", 1, null],
      ["annual_reserve", 61, 2027],
      ["annual_reserve", 2.5, 2027],
      ["annual_reserve", 5, null],
      ["annual_reserve", 24, null],
      ["annual_reserve", 2, 2027],
      ["annual_reserve", 12, 2027],
      ["annual_reserve", 5, 1899],
      ["annual_reserve", 5, 10000],
      ["fixed", 2, null],
      ["fixed", 12, 2027],
      ["variable", 6, null],
      ["occasional", 3, null],
    ] as const) {
      await expect(insertMaster(kind, n, year)).rejects.toThrow(/CHECK constraint failed/);
    }
    await expect(insertMaster("annual_reserve", 2, null)).resolves.toBeDefined();
    await expect(insertMaster("annual_reserve", 5, 2027)).resolves.toBeDefined();

    const cycleId = await openCycle();
    await run(
      "INSERT INTO settlements (cycle_id, status, current_step, started_at) VALUES (?, 'draft', 1, '2026-12-01T00:00:00.000Z')",
      cycleId,
    );
    const insertLine = (
      source: "recurring_cost" | "adhoc",
      ruleKind: string | null,
      n: number | string,
      year: number | null,
      sortOrder: number,
    ) =>
      run(
        "INSERT INTO settlement_cost_lines (settlement_id, source, recurring_cost_id, rule_kind, cost_group, name, charge_day, renewal_month, annual_amount, amount, confirmed, edited, sort_order, interval_months, renewal_year) VALUES (1, ?, ?, ?, ?, '項目', ?, ?, ?, 1000, 1, 0, ?, ?, ?)",
        source,
        source === "recurring_cost" ? 1 : null,
        ruleKind,
        source === "recurring_cost" ? "subscription" : null,
        source === "recurring_cost" ? 20 : null,
        ruleKind === "annual_reserve" ? 1 : null,
        ruleKind === "annual_reserve" ? 12_000 : null,
        sortOrder,
        n,
        year,
      );
    for (const [source, ruleKind, n, year] of [
      ["recurring_cost", "annual_reserve", 1, null],
      ["recurring_cost", "annual_reserve", 61, 2027],
      ["recurring_cost", "annual_reserve", 2.5, 2027],
      ["recurring_cost", "annual_reserve", 5, null],
      ["recurring_cost", "annual_reserve", 24, null],
      ["recurring_cost", "annual_reserve", 2, 2027],
      ["recurring_cost", "annual_reserve", 5, 1899],
      ["recurring_cost", "annual_reserve", 5, 10000],
      ["recurring_cost", "fixed", 2, null],
      ["adhoc", null, 2, null],
      ["adhoc", null, 12, 2027],
    ] as const) {
      await expect(insertLine(source, ruleKind, n, year, 0)).rejects.toThrow(
        /CHECK constraint failed/,
      );
    }
    await expect(insertLine("recurring_cost", "annual_reserve", 5, 2027, 0)).resolves.toBeDefined();
    await expect(insertLine("adhoc", null, 12, null, 1)).resolves.toBeDefined();
  });

  it("既存の年払い行（マスタ・下書き・確定済み）がある DB に 0004 を当てても残り、N=12 として同じ計算になる", async () => {
    const { applyD1Migrations, reset } = await import("cloudflare:test");
    const { buildDeps, jst } = await import("../deps");
    const { getSettlementDraft } = await import("../../../src/usecase/settlement/settlement-draft");
    await reset();
    const prior = env.TEST_MIGRATIONS.filter((m) => m.name !== "0004_recurring_cost_interval.sql");
    const target = env.TEST_MIGRATIONS.filter((m) => m.name === "0004_recurring_cost_interval.sql");
    expect(target).toHaveLength(1);
    await applyD1Migrations(env.DB, prior);

    await run(
      "INSERT INTO settings (id, default_salary, payday, reminder_offset_days, push_enabled, sweep_rule, updated_at) VALUES (1, 250000, 25, 3, 0, 'savings_only', '2026-11-01T00:00:00.000Z')",
    );
    await run(
      "INSERT INTO budget_boxes (name, kind, amount, sort_order) VALUES ('それ以外', 'period', 50000, 0)",
    );
    await run(
      "INSERT INTO recurring_costs (name, cost_group, kind, amount, renewal_month, charge_day, sort_order) VALUES ('年払いA', 'subscription', 'annual_reserve', 12000, 12, 20, 0)",
    );
    // 確定済みの精算（1 件目）
    await run(
      "INSERT INTO cycles (started_at, opening_net_balance, closed_at) VALUES ('2026-10-28T00:00:00.000Z', 100000, '2026-11-28T00:00:00.000Z')",
    );
    await run(
      "INSERT INTO settlements (cycle_id, status, current_step, salary, balances_change_count, next_variable_budget, net_balance, charged_cost_total, previous_outflow, expected_net_balance, unrecorded_amount, flow_sweep, main_required, total_sweep, debit_refill, extra_repayment, savings, started_at, completed_at, pay_month) VALUES (1, 'completed', 5, 250000, 0, 50000, 100000, 0, 0, 100000, 0, 50000, 1000, 49000, 50000, 0, 49000, '2026-11-28T00:00:00.000Z', '2026-11-28T00:00:00.000Z', 202611)",
    );
    await run(
      "INSERT INTO settlement_cost_lines (settlement_id, source, recurring_cost_id, rule_kind, cost_group, name, charge_day, renewal_month, annual_amount, amount, confirmed, edited, sort_order) VALUES (1, 'recurring_cost', 1, 'annual_reserve', 'subscription', '年払いA', 20, 12, 12000, 1000, 1, 0, 0)",
    );
    // 下書き（2 件目）
    await run(
      "INSERT INTO cycles (started_at, opening_net_balance) VALUES ('2026-11-28T00:00:00.000Z', 100000)",
    );
    await run(
      "INSERT INTO cycle_budget_boxes (cycle_id, budget_box_id, kind, cycle_amount) VALUES (2, 1, 'period', 50000)",
    );
    await run(
      "INSERT INTO settlements (cycle_id, status, current_step, salary, balances_change_count, started_at) VALUES (2, 'draft', 4, 250000, 0, '2026-12-28T00:00:00.000Z')",
    );
    await run(
      "INSERT INTO settlement_cost_lines (settlement_id, source, recurring_cost_id, rule_kind, cost_group, name, charge_day, renewal_month, annual_amount, amount, confirmed, edited, sort_order) VALUES (2, 'recurring_cost', 1, 'annual_reserve', 'subscription', '年払いA', 20, 12, 12000, 1000, 1, 0, 0)",
    );
    await run(
      "INSERT INTO settlement_balances (settlement_id, place, amount) VALUES (2, 'main', 200000), (2, 'debit', 50000), (2, 'suica', 0), (2, 'paypay', 0), (2, 'cash', 0)",
    );

    await applyD1Migrations(env.DB, target);

    const masterRows = (
      await env.DB.prepare(
        "SELECT name, amount, renewal_month, interval_months, renewal_year FROM recurring_costs",
      ).all<{
        readonly name: string;
        readonly amount: number;
        readonly renewal_month: number;
        readonly interval_months: number;
        readonly renewal_year: number | null;
      }>()
    ).results;
    expect(masterRows).toEqual([
      {
        name: "年払いA",
        amount: 12_000,
        renewal_month: 12,
        interval_months: 12,
        renewal_year: null,
      },
    ]);

    const lineRows = (
      await env.DB.prepare(
        "SELECT settlement_id, renewal_month, annual_amount, interval_months, renewal_year FROM settlement_cost_lines ORDER BY settlement_id",
      ).all<{
        readonly settlement_id: number;
        readonly renewal_month: number;
        readonly annual_amount: number;
        readonly interval_months: number;
        readonly renewal_year: number | null;
      }>()
    ).results;
    expect(lineRows).toEqual([
      {
        settlement_id: 1,
        renewal_month: 12,
        annual_amount: 12_000,
        interval_months: 12,
        renewal_year: null,
      },
      {
        settlement_id: 2,
        renewal_month: 12,
        annual_amount: 12_000,
        interval_months: 12,
        renewal_year: null,
      },
    ]);

    const deps = buildDeps(jst("2026-12-28T09:00"));
    const draft = (await getSettlementDraft(deps)).unwrap();
    expect(draft.preview.isOk()).toBe(true);
    if (draft.preview.isOk()) {
      expect(draft.preview.value.result.chargedCostTotal).toBe(12_000);
      expect(draft.preview.value.result.netBalance).toBe(250_000);
    }
    expect(draft.draft.costLines[0]).toMatchObject({
      source: {
        kind: "annual_reserve",
        chargeAmount: 12_000,
        schedule: { intervalMonths: 12, renewalMonth: 12, renewalYear: null },
      },
      amount: 1_000,
    });
  });
});
