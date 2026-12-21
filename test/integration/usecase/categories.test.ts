// カテゴリの一覧と更新（要件 §5.4、domain-design §7.1）。判定の細部はドメインの単体テストで確かめているので、
// ここでは DB への書き込み（並び順・アーカイブの時刻・名前の入れ替え）と、手順の途中の失敗を見る

import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { database } from "../../../src/db/client";
import { categoryRepository } from "../../../src/db/repositories/category-repository";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import type { Category, CategoryInput } from "../../../src/domain/category/category";
import { type CategoryId, Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import { listCategories, updateCategories } from "../../../src/usecase/category/categories";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();

const id = (n: number): CategoryId => Id.of<"Category">(n).unwrap();
const boxId = (n: number) => Id.of<"BudgetBox">(n).unwrap();
const input = (n: number | null, name: string, archived = false, box = 1): CategoryInput => ({
  id: n === null ? null : id(n),
  name: NonEmptyText.of(name).unwrap(),
  budgetBoxId: boxId(box),
  archived,
});

const setUpDeps = async () => {
  const deps = buildDeps(jst("2026-12-10T09:00"));
  await setUp(deps, {
    payday: DayOfMonth.of(25).unwrap(),
    defaultSalary: Yen.input.nonNegative(250_000).unwrap(),
    lunchDailyAmount: Yen.zero,
    otherCycleAmount: Yen.input.nonNegative(50_000).unwrap(),
    firstCycleOtherAmount: Yen.input.nonNegative(50_000).unwrap(),
    firstCycleLunchWeekdays: null,
    balances: {
      main: Yen.zero,
      debit: Yen.zero,
      suica: Yen.zero,
      paypay: Yen.zero,
      cash: Yen.zero,
      cards: [],
    },
  });
  return deps;
};

const names = (r: Result<readonly Category[], unknown>) =>
  r.unwrap().map((c) => [c.id, c.name, c.archivedAt]);

describe("listCategories・updateCategories", () => {
  it("セットアップ前は、一覧も更新も NotSetUp", async () => {
    const deps = buildDeps(jst("2026-12-10T09:00"));
    expect(await listCategories(deps)).toEqual(Result.err({ type: "NotSetUp" }));
    expect(await updateCategories(deps, [input(null, "食費")])).toEqual(
      Result.err({ type: "NotSetUp" }),
    );
  });

  it("登録した順に並び、項目の値を DB から読み戻せる", async () => {
    const deps = await setUpDeps();
    const lunch = input(null, "昼ごはん", false, 2);
    const saved = await updateCategories(deps, [input(null, "食費"), lunch]);
    expect(saved).toEqual(
      Result.ok([
        {
          id: 1,
          name: "食費",
          budgetBoxId: 1,
          archivedAt: null,
        },
        {
          id: 2,
          name: "昼ごはん",
          budgetBoxId: 2,
          archivedAt: null,
        },
      ]),
    );
    expect(await listCategories(deps)).toEqual(saved);
  });

  it("存在しない budgetBoxId は BudgetBoxNotFound で拒む", async () => {
    const deps = await setUpDeps();
    expect(await updateCategories(deps, [input(null, "未知枠", false, 99)])).toEqual(
      Result.err({ type: "BudgetBoxNotFound", id: 99 }),
    );
  });

  it("並べ替え・名前の入れ替え・アーカイブを 1 回で書ける。アーカイブ済みは送らなくても残る", async () => {
    const deps = await setUpDeps();
    await updateCategories(deps, [input(null, "食費"), input(null, "日用品"), input(null, "外食")]);
    deps.clock.set(jst("2026-12-11T09:00"));
    const result = await updateCategories(deps, [
      input(2, "食費"),
      input(1, "日用品"),
      input(3, "外食", true),
    ]);
    expect(names(result)).toEqual([
      [2, "食費", null],
      [1, "日用品", null],
      [3, "外食", jst("2026-12-11T09:00")],
    ]);
    // アーカイブ済みは送らなくてよい。並び順を変えずに残る
    deps.clock.set(jst("2026-12-12T09:00"));
    expect(names(await updateCategories(deps, [input(1, "日用品"), input(2, "食費")]))).toEqual([
      [1, "日用品", null],
      [2, "食費", null],
      [3, "外食", jst("2026-12-11T09:00")],
    ]);
  });

  it("新規を先頭に置き、既存の名前を新規に譲る（食費→外食、新しい食費）こともできる", async () => {
    const deps = await setUpDeps();
    await updateCategories(deps, [input(null, "食費")]);
    expect(names(await updateCategories(deps, [input(null, "食費"), input(1, "外食")]))).toEqual([
      [2, "食費", null],
      [1, "外食", null],
    ]);
  });

  it("仮の名前と同じ名前の、送らなかったアーカイブ済みがあっても、名前を変えられる", async () => {
    const deps = await setUpDeps();
    // 契約の名前は制御文字も通す。修正前の仮の名前（char(1) || id）と同じ「\u00012」を、アーカイブ済みにしておく
    await updateCategories(deps, [input(null, "\u00012"), input(null, "食費")]);
    await updateCategories(deps, [input(1, "\u00012", true), input(2, "食費")]);
    expect(await updateCategories(deps, [input(2, "日用品")])).toEqual(
      Result.ok([
        expect.objectContaining({ id: 1, name: "\u00012", archivedAt: expect.any(Number) }),
        expect.objectContaining({ id: 2, name: "日用品", archivedAt: null }),
      ]),
    );
  });

  it("契約の上限（100 件）ちょうどの既存カテゴリを一度に更新しても、1 文のバインド値が 100 個を超えない", async () => {
    const deps = await setUpDeps();
    const count = 100;
    const all = Array.from({ length: count }, (_, i) => i + 1);
    await updateCategories(
      deps,
      all.map((n) => input(null, `項目${n}`)),
    );
    // D1 の上限（1 文につき 100 個。https://developers.cloudflare.com/d1/platform/limits/）を、ローカルの D1 で模す
    const bindCounts: number[] = [];
    const limited = new Proxy(env.DB, {
      get(target, key) {
        if (key !== "prepare") {
          const value: unknown = Reflect.get(target, key);
          return typeof value === "function" ? value.bind(target) : value;
        }
        return (query: string) => {
          const statement = target.prepare(query);
          return new Proxy(statement, {
            get(st, k) {
              const value: unknown = Reflect.get(st, k);
              if (k === "bind" && typeof value === "function") {
                return (...args: unknown[]) => {
                  bindCounts.push(args.length);
                  if (args.length > 100) {
                    throw new Error(`バインド値が ${args.length} 個`);
                  }
                  return st.bind(...args);
                };
              }
              return typeof value === "function" ? value.bind(st) : value;
            },
          });
        };
      },
    });
    const limitedDeps = { ...deps, categories: categoryRepository(database(limited)) };
    const result = await updateCategories(
      limitedDeps,
      all.map((n) => input(n, `項目${count + 1 - n}`)),
    );
    expect(result.isOk()).toBe(true);
    expect(Math.max(...bindCounts)).toBeLessThanOrEqual(100);
    expect(names(await listCategories(deps)).slice(0, 2)).toEqual([
      [1, "項目100", null],
      [2, "項目99", null],
    ]);
  });

  it("送るものが無ければ何も書かない", async () => {
    const deps = await setUpDeps();
    expect(await updateCategories(deps, [])).toEqual(Result.ok([]));
  });

  it("ドメインが拒んだ更新は、何も書かない", async () => {
    const deps = await setUpDeps();
    await updateCategories(deps, [input(null, "食費"), input(null, "日用品")]);
    expect(await updateCategories(deps, [input(1, "食費")])).toEqual(
      Result.err({ type: "ActiveCategoryMissing", id: 2 }),
    );
    expect(names(await listCategories(deps))).toEqual([
      [1, "食費", null],
      [2, "日用品", null],
    ]);
  });

  it("ショートカットの既定カテゴリは、設定から読んでアーカイブを拒む（schema §8 Q5）", async () => {
    const deps = await setUpDeps();
    await updateCategories(deps, [input(null, "食費")]);
    await env.DB.prepare("UPDATE settings SET shortcut_default_category_id = 1").run();
    expect(await updateCategories(deps, [input(1, "食費", true)])).toEqual(
      Result.err({ type: "ShortcutDefaultCategoryArchived" }),
    );
  });

  describe("同時の更新（domain-design §7.1：古い一覧からの更新は拒む）", () => {
    const sortOrders = async () =>
      (
        await env.DB.prepare("SELECT name, sort_order FROM categories ORDER BY id").all<{
          name: string;
          sort_order: number;
        }>()
      ).results.map((r) => [r.name, r.sort_order]);

    it("同じ一覧を読んだ 2 つの更新のうち、後から書くほうは何も書かずに CategoriesChanged", async () => {
      const deps = await setUpDeps();
      await updateCategories(deps, [input(null, "食費")]);
      // 後の更新（交通費の追加）が一覧を読んで確かめた後、書く直前に、先の更新（日用品の追加）が割り込む
      const interrupted = {
        ...deps,
        categories: {
          ...deps.categories,
          save: async (...args: Parameters<typeof deps.categories.save>) => {
            const first = await updateCategories(deps, [input(1, "食費"), input(null, "日用品")]);
            expect(first.isOk()).toBe(true);
            return deps.categories.save(...args);
          },
        },
      };
      expect(
        await updateCategories(interrupted, [input(1, "食費"), input(null, "交通費")]),
      ).toEqual(Result.err({ type: "CategoriesChanged" }));
      // 交通費は書かれず、並び順も重ならない（取り消し前は、日用品と交通費がどちらも sort_order 1 になった）
      expect(await sortOrders()).toEqual([
        ["食費", 0],
        ["日用品", 1],
      ]);
    });

    it("割り込まれた側も、読み直した一覧から作り直せば通る", async () => {
      const deps = await setUpDeps();
      await updateCategories(deps, [input(null, "食費")]);
      await updateCategories(deps, [input(1, "食費"), input(null, "日用品")]);
      expect(
        (
          await updateCategories(deps, [
            input(1, "食費"),
            input(2, "日用品"),
            input(null, "交通費"),
          ])
        ).isOk(),
      ).toBe(true);
      expect(await sortOrders()).toEqual([
        ["食費", 0],
        ["日用品", 1],
        ["交通費", 2],
      ]);
    });

    it("版は、書き換えるたびに 1 ずつ増える", async () => {
      const deps = await setUpDeps();
      expect((await deps.categories.snapshot()).revision).toBe(0);
      await updateCategories(deps, [input(null, "食費")]);
      await updateCategories(deps, [input(1, "外食")]);
      expect((await deps.categories.snapshot()).revision).toBe(2);
    });

    it("想定外の失敗（版の照合以外）は、そのまま例外にする", async () => {
      const deps = await setUpDeps();
      await env.DB.prepare("DROP TRIGGER settings_category_revision_guard").run();
      await env.DB.prepare(
        "CREATE TRIGGER boom BEFORE UPDATE OF category_revision ON settings BEGIN SELECT RAISE(ABORT, 'boom'); END",
      ).run();
      await expect(updateCategories(deps, [input(null, "食費")])).rejects.toThrow();
    });
  });
});
