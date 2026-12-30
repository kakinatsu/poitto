import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { readRecurringCostEntry } from "../../../src/db/repositories/recurring-cost-repository";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import type { CategoryInput } from "../../../src/domain/category/category";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import type {
  RecurringCostInput,
  RecurringCostWrite,
} from "../../../src/domain/recurring-cost/recurring-cost";
import { updateCategories } from "../../../src/usecase/category/categories";
import { updateRecurringCosts } from "../../../src/usecase/recurring-cost/recurring-costs";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();

const at = jst("2026-12-10T08:00");
const name = NonEmptyText.of("費用").unwrap();
const input: RecurringCostInput = {
  id: null,
  archived: false,
  details: {
    name,
    costGroup: "living",
    chargeDay: DayOfMonth.of(25).unwrap(),
    kind: "fixed",
    amount: Yen.input.nonNegative(100).unwrap(),
  },
};
const insert: RecurringCostWrite = {
  operation: "insert",
  details: input.details,
  archivedAt: null,
  sortOrder: 0,
};

const initialized = async () => {
  const deps = buildDeps(at);
  const setup = await setUp(deps, {
    payday: DayOfMonth.of(25).unwrap(),
    defaultSalary: Yen.zero,
    lunchDailyAmount: Yen.zero,
    otherCycleAmount: Yen.zero,
    firstCycleOtherAmount: Yen.zero,
    balances: {
      main: Yen.zero,
      debit: Yen.zero,
      suica: Yen.zero,
      paypay: Yen.zero,
      cash: Yen.zero,
      cards: [],
    },
  });
  return { deps, settings: setup.unwrap().settings };
};

describe("定期支出と設定の D1 制約", () => {
  it.each([
    ["annual_reserve", 1, null],
    ["annual_reserve", null, 1],
    ["annual_reserve", 0, 1],
    ["annual_reserve", 1, 1.5],
    ["fixed", null, null],
    ["fixed", 1, 1],
    ["fixed", 1.5, null],
    ["variable", null, 1],
    ["occasional", 1, 1],
    ["invalid", null, null],
  ])("%s の不正な amount=%s, renewal_month=%s は DB が拒む", async (kind, amount, month) => {
    const query = env.DB.prepare(
      "INSERT INTO recurring_costs (name, cost_group, kind, amount, renewal_month, charge_day, sort_order) VALUES ('費用', 'living', ?, ?, ?, 25, 0)",
    );
    await expect(query.bind(kind, amount, month).run()).rejects.toThrow(/CHECK constraint failed/);
  });

  it("既存の表から列を読み戻し、CHECK によって本来あり得ない NULL は型変換で拒む", () => {
    const row = {
      id: 1,
      name: "費用",
      costGroup: "other",
      renewalMonth: null,
      chargeDay: 25,
      amount: null,
      sortOrder: 0,
      archivedAt: null,
      intervalMonths: 12,
      renewalYear: null,
    } as const;
    expect(() => readRecurringCostEntry({ ...row, kind: "fixed" })).toThrow(
      /recurring_costs.amount/,
    );
    expect(() => readRecurringCostEntry({ ...row, kind: "annual_reserve" })).toThrow(
      /recurring_costs.amount/,
    );
    expect(() => readRecurringCostEntry({ ...row, kind: "annual_reserve", amount: 1 })).toThrow(
      /recurring_costs.renewal_month/,
    );
  });

  it("同じ版から始めた第 2 の更新を拒み、第 1 の保存内容だけが残る", async () => {
    const { deps } = await initialized();
    const current = await deps.recurringCosts.snapshot();
    expect(current).toEqual({ costs: [], revision: 0 });
    expect((await deps.recurringCosts.save([insert], current.revision)).isOk()).toBe(true);
    const stale = await deps.recurringCosts.save([insert], current.revision);
    expect({ ...stale }).toMatchObject({ error: { type: "RecurringCostsChanged" } });
    const latest = await deps.recurringCosts.snapshot();
    expect(latest.revision).toBe(1);
    expect(latest.costs.map((cost) => cost.id)).toEqual([1]);
  });

  it("途中の CHECK 違反で、一括保存の先行行と版更新も取り消される", async () => {
    const { deps } = await initialized();
    const invalid = {
      ...insert,
      details: { ...input.details, kind: "fixed", amount: Yen.bounded(100_000_001).unwrap() },
    } satisfies RecurringCostWrite;
    await expect(deps.recurringCosts.save([insert, invalid], 0)).rejects.toThrow();
    expect(await deps.recurringCosts.snapshot()).toEqual({ costs: [], revision: 0 });
  });

  it("HTTP の件数上限を使わずにユースケースを呼ぶと、1兆円超の確定額は master エラーで無変更", async () => {
    const { deps } = await initialized();
    const max = {
      ...input,
      details: {
        ...input.details,
        kind: "fixed",
        amount: Yen.input.nonNegative(100_000_000).unwrap(),
      },
    } satisfies RecurringCostInput;
    const result = await updateRecurringCosts(
      deps,
      Array.from({ length: 10_001 }, () => max),
    );
    expect({ ...result }).toMatchObject({ error: { type: "AboveTotalLimit", scope: "master" } });
    expect(await deps.recurringCosts.snapshot()).toEqual({ costs: [], revision: 0 });
  });

  it("カテゴリ更新の検証後に既定として選ばれると、アーカイブのバッチを取り消す", async () => {
    const { deps, settings } = await initialized();
    const category: CategoryInput = {
      id: null,
      name,
      budgetBoxId: Id.of<"BudgetBox">(1).unwrap(),
      archived: false,
    };
    const [created] = (await updateCategories(deps, [category])).unwrap();
    expect(created).toBeDefined();
    const chosen = { ...settings, shortcutDefaultCategoryId: Id.of<"Category">(1).unwrap() };
    const raced = await updateCategories(
      {
        ...deps,
        categories: {
          ...deps.categories,
          save: async (...args) => {
            expect((await deps.settings.save(chosen, at)).isOk()).toBe(true);
            return deps.categories.save(...args);
          },
        },
      },
      [{ ...category, id: chosen.shortcutDefaultCategoryId, archived: true }],
    );
    expect({ ...raced }).toMatchObject({ error: { type: "ShortcutDefaultCategoryArchived" } });
    expect(await deps.categories.snapshot()).toMatchObject({
      categories: [{ id: 1, archivedAt: null }],
      revision: 1,
    });
    expect((await deps.setup.load())?.settings).toEqual(chosen);
  });

  it("既定カテゴリ以外の DB 制約違反は、既定カテゴリのエラーに読み替えない", async () => {
    const { deps, settings } = await initialized();
    await expect(
      deps.settings.save({ ...settings, defaultSalary: Yen.bounded(100_000_001).unwrap() }, at),
    ).rejects.toThrow();
    expect((await deps.setup.load())?.settings).toEqual(settings);
  });
});
