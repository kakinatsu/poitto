// カテゴリの一覧と更新（要件 §5.4、domain-design §7.1）。判定の細部はドメインの単体テストで確かめているので、
// ここでは DB への書き込み（並び順・アーカイブの時刻・名前の入れ替え）と、手順の途中の失敗を見る

import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { describe, expect, it } from "vitest";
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
const input = (n: number | null, name: string, archived = false): CategoryInput => ({
  id: n === null ? null : id(n),
  name: NonEmptyText.of(name).unwrap(),
  defaultPaymentKind: "debit",
  cycleLimit: null,
  countsTowardDailyCap: false,
  archived,
});

const setUpDeps = async () => {
  const deps = buildDeps(jst("2026-12-10T09:00"));
  await setUp(deps, {
    payday: DayOfMonth.of(25).unwrap(),
    defaultSalary: Yen.input.nonNegative(250_000).unwrap(),
    variableBudget: Yen.input.nonNegative(50_000).unwrap(),
    debitOpeningBalance: null,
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
    const lunch: CategoryInput = {
      ...input(null, "昼ごはん"),
      defaultPaymentKind: "external",
      cycleLimit: Yen.input.nonNegative(10_000).unwrap(),
      countsTowardDailyCap: true,
    };
    const saved = await updateCategories(deps, [input(null, "食費"), lunch]);
    expect(saved).toEqual(
      Result.ok([
        {
          id: 1,
          name: "食費",
          defaultPaymentKind: "debit",
          cycleLimit: null,
          countsTowardDailyCap: false,
          archivedAt: null,
        },
        {
          id: 2,
          name: "昼ごはん",
          defaultPaymentKind: "external",
          cycleLimit: 10_000,
          countsTowardDailyCap: true,
          archivedAt: null,
        },
      ]),
    );
    expect(await listCategories(deps)).toEqual(saved);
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
});
