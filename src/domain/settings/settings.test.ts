import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { DayOfMonth } from "../calendar/payday";
import { Yen } from "../money/yen";
import { initialSetup, type SetUpAnswers } from "./settings";

const now = Instant.of(1_765_000_000_000).unwrap();
const answers: SetUpAnswers = {
  payday: DayOfMonth.of(25).unwrap(),
  defaultSalary: Yen.input.nonNegative(250_000).unwrap(),
  variableBudget: Yen.input.nonNegative(50_000).unwrap(),
  debitOpeningBalance: Yen.input.nonNegative(20_000).unwrap(),
};

describe("initialSetup（要件 §5.9）", () => {
  it("答えた 4 問のほかは、既定値（目安日まで 3 日・Suica・全額貯金・通知なし）にする", () => {
    expect(initialSetup(answers, now).settings).toEqual({
      payday: 25,
      reminderOffsetDays: 3,
      defaultSalary: 250_000,
      variableBudget: 50_000,
      dailyCapAmount: null,
      pushEnabled: false,
      externalPaymentLabel: "Suica",
      shortcutDefaultCategoryId: null,
      sweepRule: { kind: "savings_only" },
    });
  });

  it("要件 §5.9 の例：月枠 50,000・残高 20,000 なら、初回サイクルの開始残高と枠は 20,000", () => {
    expect(initialSetup(answers, now).cycle).toEqual({
      startedAt: now,
      debitOpeningBalance: 20_000,
      variableBudget: 20_000,
    });
  });

  it("残高を省略したら、月枠と同額にする（要件 §5.4）", () => {
    expect(initialSetup({ ...answers, debitOpeningBalance: null }, now).cycle).toEqual({
      startedAt: now,
      debitOpeningBalance: 50_000,
      variableBudget: 50_000,
    });
  });
});
