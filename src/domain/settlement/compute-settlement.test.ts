import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import type { OpenCycle } from "../cycle/cycle";
import { type CycleId, Id } from "../ids";
import { RatioBp } from "../money/ratio-bp";
import { type NonNegativeYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import type { CostLine } from "../recurring-cost/cost-line";
import { computeSettlement, type SettlementResult } from "./compute-settlement";
import { ReadySettlement } from "./ready-settlement";
import type { SweepRule } from "./sweep-rule";

// 数値はすべて要件 §6 の計算トレースのダミー値（architecture §4.2）
const yen = (n: number): NonNegativeYen => Yen.nonNegative(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const cycleId: CycleId = Id.of<"Cycle">(1).unwrap();

const ratio30: SweepRule = {
  kind: "ratio",
  label: text("借り入れ"),
  ratio: RatioBp.of(3000).unwrap(),
};
const savingsOnly: SweepRule = { kind: "savings_only" };

type Scenario = {
  readonly salary: number;
  readonly extraIncome?: number;
  readonly costs: readonly number[];
  readonly opening: number;
  /** 今のサイクルの変動費の月枠。省略時は opening と同じ（導入初月以外は、開始残高 ＝ 月枠になる） */
  readonly budget?: number;
  readonly nextBudget: number;
  readonly debitRecorded: number;
  readonly externalRecorded: number;
  readonly topUp: number;
  readonly actual: number;
  readonly externalActual: number;
  readonly rule: SweepRule;
};

/** 失敗しない入力の計算結果。失敗の例は「安全な整数の範囲」の describe で確かめる */
const settle = (input: ReadySettlement): SettlementResult => computeSettlement(input).unwrap();

/** 下書きから、検証を通して ReadySettlement を作る（ReadySettlement は検証でしか作れない） */
const ready = (s: Scenario): ReadySettlement => {
  const cycle: OpenCycle = {
    status: "open",
    id: cycleId,
    startedAt: Instant.of(0).unwrap(),
    debitOpeningBalance: yen(s.opening),
    variableBudget: yen(s.budget ?? s.opening),
    debitChangeCount: 0,
  };
  const costLines: readonly CostLine[] = s.costs.map((amount, i) => ({
    state: "confirmed",
    source: "adhoc",
    name: text(`項目${i}`),
    amount: yen(amount),
  }));
  return ReadySettlement.validateForCompletion(
    {
      cycleId,
      currentStep: 6,
      salary: yen(s.salary),
      extraIncome: yen(s.extraIncome ?? 0),
      costLines,
      debitBalance: { balance: yen(s.actual), atChangeCount: 0 },
      external: { recordedTotal: yen(s.externalRecorded), actual: yen(s.externalActual) },
    },
    cycle,
    {
      cycleId,
      debitRecordedTotal: yen(s.debitRecorded),
      topUpTotal: yen(s.topUp),
      externalRecordedTotal: yen(s.externalRecorded),
    },
    { variableBudget: yen(s.nextBudget), rule: s.rule },
    new Map(),
    { lowVariable: false },
  ).unwrap();
};

describe("総スイープ額（要件 §6 計算トレース）", () => {
  it("例1：通常月（日次入力漏れあり・Suica 枠内）", () => {
    const r = settle(
      ready({
        salary: 250_000,
        costs: [150_000],
        opening: 50_000,
        nextBudget: 50_000,
        debitRecorded: 30_000,
        externalRecorded: 8_000,
        topUp: 0,
        actual: 18_000,
        externalActual: 8_000,
        rule: ratio30,
      }),
    );
    expect(r).toEqual({
      debitSpent: 32_000,
      unrecordedAmount: 2_000,
      mainSurplus: 50_000,
      variableSurplus: 10_000,
      totalSweep: 60_000,
      debitRefill: 32_000,
      allocation: { kind: "surplus", extraRepayment: 18_000, savings: 42_000 },
      transfers: [
        { kind: "debit_refill", amount: 32_000 },
        { kind: "extra_repayment", label: "借り入れ", amount: 18_000 },
        { kind: "savings", amount: 42_000 },
      ],
    });
    // 変動費の実績合計 ＝ デビット支払い実績 ＋ 外部払い実績 ＝ 40,000
    expect(r.debitSpent + 8_000).toBe(40_000);
  });

  it("例2：途中補充 ＋ Suica 枠超過 ＋ 年払い積立・比率配分の端数あり", () => {
    const r = settle(
      ready({
        salary: 250_000,
        costs: [150_000, 417],
        opening: 50_000,
        nextBudget: 50_000,
        debitRecorded: 48_000,
        externalRecorded: 12_000,
        topUp: 10_000,
        actual: 12_000,
        externalActual: 12_000,
        rule: ratio30,
      }),
    );
    expect(r).toEqual({
      debitSpent: 48_000,
      unrecordedAmount: 0,
      mainSurplus: 49_583,
      variableSurplus: -10_000,
      totalSweep: 39_583,
      debitRefill: 38_000,
      allocation: { kind: "surplus", extraRepayment: 11_874, savings: 27_709 },
      transfers: [
        { kind: "debit_refill", amount: 38_000 },
        { kind: "extra_repayment", label: "借り入れ", amount: 11_874 },
        { kind: "savings", amount: 27_709 },
      ],
    });
  });

  it("例3：赤字月（臨時固定費発生）。来月枠は削らず、不足額を貯金から補填する", () => {
    const r = settle(
      ready({
        salary: 250_000,
        costs: [150_000, 70_000],
        opening: 50_000,
        nextBudget: 50_000,
        debitRecorded: 35_000,
        externalRecorded: 10_000,
        topUp: 0,
        actual: 15_000,
        externalActual: 10_000,
        rule: ratio30,
      }),
    );
    expect(r).toEqual({
      debitSpent: 35_000,
      unrecordedAmount: 0,
      mainSurplus: -20_000,
      variableSurplus: 5_000,
      totalSweep: -15_000,
      debitRefill: 35_000,
      allocation: { kind: "deficit", shortfall: 15_000 },
      transfers: [
        { kind: "debit_refill", amount: 35_000 },
        { kind: "savings_withdrawal", amount: 15_000 },
      ],
    });
  });

  it("例4：枠減額による逆方向補充（余剰回収）", () => {
    const r = settle(
      ready({
        salary: 250_000,
        costs: [150_000],
        opening: 50_000,
        nextBudget: 30_000,
        debitRecorded: 10_000,
        externalRecorded: 5_000,
        topUp: 0,
        actual: 40_000,
        externalActual: 5_000,
        rule: savingsOnly,
      }),
    );
    expect(r).toEqual({
      debitSpent: 10_000,
      unrecordedAmount: 0,
      mainSurplus: 70_000,
      variableSurplus: 35_000,
      totalSweep: 105_000,
      debitRefill: -10_000,
      allocation: { kind: "surplus", extraRepayment: 0, savings: 105_000 },
      transfers: [
        { kind: "debit_return", amount: 10_000 },
        { kind: "savings", amount: 105_000 },
      ],
    });
  });

  it("二重入力や返金で、未記録分が負になっても止めない（要件 §5.3-3）", () => {
    const r = settle(
      ready({
        salary: 250_000,
        costs: [150_000],
        opening: 50_000,
        nextBudget: 50_000,
        debitRecorded: 30_000,
        externalRecorded: 0,
        topUp: 0,
        actual: 21_000,
        externalActual: 0,
        rule: savingsOnly,
      }),
    );
    expect(r.debitSpent).toBe(29_000);
    expect(r.unrecordedAmount).toBe(-1_000);
  });

  it("臨時収入は、メイン口座の余りに足す（要件 §5.3-1）", () => {
    const base = {
      salary: 250_000,
      costs: [150_000, 70_000],
      opening: 50_000,
      nextBudget: 50_000,
      debitRecorded: 35_000,
      externalRecorded: 10_000,
      topUp: 0,
      actual: 15_000,
      externalActual: 10_000,
      rule: savingsOnly,
    };
    const r = settle(ready({ ...base, extraIncome: 15_000 }));
    expect(r.mainSurplus).toBe(-5_000);
    expect(r.totalSweep).toBe(0);
    // 総スイープ額が 0 円なら、振替は来月補充だけになる（0 円の振替は省く）
    expect(r.transfers).toEqual([{ kind: "debit_refill", amount: 35_000 }]);
  });
});

describe("導入初月（要件 §2・§5.3-2・§5.4。architecture §5.1 の 1）", () => {
  it("初回の実開始残高が月枠と違い、前月分の未払クレカ請求を臨時固定費に入れる", () => {
    // 月枠 50,000 円に対し、導入時のデビットの実残高は 32,000 円だった（要件 §5.4 初回開始残高）。
    // 前月分の未払クレカ請求 40,000 円は、臨時固定費として差し引く（要件 §2 クレカ・Suica のタイムラグ）
    const s: Scenario = {
      salary: 250_000,
      costs: [150_000, 40_000],
      opening: 32_000,
      budget: 50_000,
      nextBudget: 50_000,
      debitRecorded: 20_000,
      externalRecorded: 5_000,
      topUp: 0,
      actual: 9_000,
      externalActual: 5_000,
      rule: savingsOnly,
    };
    const r = settle(ready(s));
    // デビット支払い実績 ＝ 32,000（月枠ではなく実開始残高）＋ 0 − 9,000 ＝ 23,000
    expect(r.debitSpent).toBe(23_000);
    // 未記録分 ＝ 23,000 − 20,000 ＝ 3,000（月枠 50,000 を使うと 21,000 になってしまう）
    expect(r.unrecordedAmount).toBe(3_000);
    // メイン口座の余り ＝ 250,000 −（150,000 ＋ 40,000）− 50,000 ＝ 10,000
    expect(r.mainSurplus).toBe(10_000);
    // 変動費の余り ＝ 9,000 − 5,000 − 0 ＝ 4,000
    expect(r.variableSurplus).toBe(4_000);
    expect(r.totalSweep).toBe(14_000);
    // 来月補充額 ＝ 50,000 − 9,000 ＝ 41,000
    expect(r.debitRefill).toBe(41_000);
    expect(r.transfers).toEqual([
      { kind: "debit_refill", amount: 41_000 },
      { kind: "savings", amount: 14_000 },
    ]);
  });
});

describe("安全な整数の範囲（途中の値が範囲を超えたら失敗する）", () => {
  const MAX = Number.MAX_SAFE_INTEGER;
  const quiet: Scenario = {
    salary: 0,
    costs: [],
    opening: 0,
    nextBudget: 0,
    debitRecorded: 0,
    externalRecorded: 0,
    topUp: 0,
    actual: 0,
    externalActual: 0,
    rule: savingsOnly,
  };
  const outOfSafeRange = (operation: "add" | "sub") =>
    Result.err({ type: "OutOfSafeRange", operation });

  it("デビット開始残高 ＋ 途中補充額合計が上限を超える", () => {
    expect(computeSettlement(ready({ ...quiet, opening: MAX, topUp: 1 }))).toEqual(
      outOfSafeRange("add"),
    );
  });

  it("未記録分が下限を下回る", () => {
    expect(computeSettlement(ready({ ...quiet, actual: MAX, debitRecorded: MAX }))).toEqual(
      outOfSafeRange("sub"),
    );
  });

  it("給料 ＋ 臨時収入が上限を超える", () => {
    expect(computeSettlement(ready({ ...quiet, salary: MAX, extraIncome: 1 }))).toEqual(
      outOfSafeRange("add"),
    );
  });

  it("メイン口座の余りが下限を下回る", () => {
    expect(computeSettlement(ready({ ...quiet, costs: [MAX], nextBudget: 1 }))).toEqual(
      outOfSafeRange("sub"),
    );
  });

  it("変動費の余りが下限を下回る", () => {
    expect(computeSettlement(ready({ ...quiet, externalActual: MAX, topUp: 1 }))).toEqual(
      outOfSafeRange("sub"),
    );
  });

  it("総スイープ額が下限を下回る", () => {
    expect(computeSettlement(ready({ ...quiet, nextBudget: MAX, externalActual: 1 }))).toEqual(
      outOfSafeRange("add"),
    );
  });

  it("どの値も範囲内に収まれば、上限に近くても成功する", () => {
    const r = computeSettlement(ready({ ...quiet, salary: MAX, actual: MAX, nextBudget: MAX }));
    expect(r.isOk()).toBe(true);
    expect(r.map((v) => v.totalSweep)).toEqual(Result.ok(MAX));
  });
});

describe("計算の性質（domain-design §4.2）", () => {
  const upTo = (max: number) => fc.integer({ min: 0, max });
  const scenario = fc.record({
    salary: upTo(100_000_000),
    extraIncome: upTo(100_000_000),
    costs: fc.array(upTo(100_000_000), { maxLength: 5 }),
    opening: upTo(100_000_000),
    nextBudget: upTo(100_000_000),
    debitRecorded: upTo(100_000_000),
    externalRecorded: upTo(100_000_000),
    topUp: upTo(100_000_000),
    actual: upTo(100_000_000),
    externalActual: upTo(100_000_000),
    rule: fc.constantFrom(ratio30, savingsOnly),
  });

  it("総スイープ額 ＝ メイン口座の余り ＋ 変動費の余り、未記録分 ＝ デビット理論残高 − 実残高", () => {
    fc.assert(
      fc.property(scenario, (s) => {
        const r = settle(ready(s));
        expect(r.totalSweep).toBe(r.mainSurplus + r.variableSurplus);
        const theoretical = s.opening + s.topUp - s.debitRecorded;
        expect(r.unrecordedAmount).toBe(theoretical - s.actual);
        expect(r.debitRefill).toBe(s.nextBudget - s.actual);
        expect(Number.isSafeInteger(r.totalSweep)).toBe(true);
      }),
    );
  });
});
