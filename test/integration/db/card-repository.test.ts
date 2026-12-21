import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import { listCards, updateCards } from "../../../src/usecase/card/cards";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();

const at = jst("2026-12-10T08:00");
const text = (s: string) => NonEmptyText.of(s).unwrap();
const id = (n: number) => Id.of<"Card">(n).unwrap();

const setUpDeps = async () => {
  const deps = buildDeps(at);
  await setUp(deps, {
    payday: DayOfMonth.of(25).unwrap(),
    defaultSalary: Yen.zero,
    lunchDailyAmount: Yen.zero,
    otherCycleAmount: Yen.zero,
    firstCycleOtherAmount: Yen.zero,
    firstCycleLunchWeekdays: null,
    balances: {
      main: Yen.zero,
      debit: Yen.zero,
      suica: Yen.zero,
      paypay: Yen.zero,
      cash: Yen.zero,
      cards: [{ name: text("Aカード"), unpaid: Yen.zero }],
    },
  });
  return deps;
};

describe("cardRepository・cards ユースケース", () => {
  it("セットアップ前は NotSetUp", async () => {
    const deps = buildDeps(at);
    expect(await listCards(deps)).toEqual(Result.err({ type: "NotSetUp" }));
    expect(await updateCards(deps, [])).toEqual(Result.err({ type: "NotSetUp" }));
  });

  it("カードの追加・並び替え・名前入れ替え・アーカイブ・0 件保存ができる", async () => {
    const deps = await setUpDeps();
    const added = await updateCards(deps, [
      { id: id(1), name: text("Aカード"), archived: false },
      { id: null, name: text("Bカード"), archived: false },
    ]);
    expect(added.unwrap()).toEqual([
      { id: id(1), name: text("Aカード"), archivedAt: null },
      { id: id(2), name: text("Bカード"), archivedAt: null },
    ]);

    const swapped = await updateCards(deps, [
      { id: id(2), name: text("Aカード"), archived: false },
      { id: id(1), name: text("Bカード"), archived: true },
    ]);
    expect(swapped.unwrap()).toEqual([
      { id: id(2), name: text("Aカード"), archivedAt: null },
      { id: id(1), name: text("Bカード"), archivedAt: at },
    ]);

    // 送り忘れたアーカイブ済みはそのままで 0 件追加/アーカイブも可能
    deps.clock.set(jst("2026-12-11T08:00"));
    expect(
      (await updateCards(deps, [{ id: id(2), name: text("Aカード"), archived: true }])).isOk(),
    ).toBe(true);
    expect((await updateCards(deps, [])).unwrap()).toHaveLength(2);
    expect(await listCards(deps)).toEqual(Result.ok(expect.any(Array)));
  });

  it("同じ版から始めた第 2 の更新を拒み、想定外の DB 失敗はそのまま投げる", async () => {
    const deps = await setUpDeps();
    const { revision } = await deps.cards.snapshot();
    expect((await deps.cards.save([], revision)).isOk()).toBe(true);
    expect(await deps.cards.save([], revision)).toEqual(Result.err({ type: "CardsChanged" }));

    await env.DB.prepare("DROP TRIGGER settings_card_revision_guard").run();
    await env.DB.prepare(
      "CREATE TRIGGER boom_card BEFORE UPDATE OF card_revision ON settings BEGIN SELECT RAISE(ABORT, 'boom'); END",
    ).run();
    await expect(deps.cards.save([], revision + 1)).rejects.toThrow(/boom/);
  });
});
