import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { type BudgetBoxId, type CardId, type CycleId, Id } from "./ids";
import { NonEmptyText } from "./non-empty-text";

describe("Id.of", () => {
  it("1 以上の安全な整数を受け入れ、それ以外を拒む", () => {
    const cycleId: CycleId = Id.of<"Cycle">(1).unwrap();
    const budgetBoxId: BudgetBoxId = Id.of<"BudgetBox">(2).unwrap();
    const cardId: CardId = Id.of<"Card">(3).unwrap();
    expect([cycleId, budgetBoxId, cardId]).toEqual([1, 2, 3]);
    for (const n of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(Id.of<"Cycle">(n)).toEqual(Result.err({ type: "InvalidId", value: n }));
    }
  });
});

describe("NonEmptyText.of（schema §1.7）", () => {
  it("前後の空白を除いて 1 文字以上なら受け入れ、前後の空白は除いて持つ", () => {
    expect(NonEmptyText.of(" 食費 ")).toEqual(Result.ok("食費"));
    expect(NonEmptyText.of("a")).toEqual(Result.ok("a"));
  });

  it("空文字と空白だけの文字列を拒む", () => {
    for (const s of ["", " ", "　\n"]) {
      expect(NonEmptyText.of(s)).toEqual(Result.err({ type: "EmptyText" }));
    }
  });
});
