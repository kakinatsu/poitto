import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { CycleBudgetBox } from "../budget/budget-box";
import { Instant } from "../calendar/instant";
import { Month } from "../calendar/month";
import { DayOfMonth } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import type { OpenCycle } from "../cycle/net-cycle";
import { type BudgetBoxId, type CardId, type CycleId, Id, type RecurringCostId } from "../ids";
import { RatioBp } from "../money/ratio-bp";
import { type BoundedYen, type PositiveBoundedYen, type SignedBoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import type { ReserveHistory } from "../recurring-cost/cost-schedule";
import type { ConfirmedCostLine } from "../recurring-cost/recurring-cost-line";
import type { Balances } from "./balances";
import { computeSettlement } from "./net-compute-settlement";
import { ReadySettlement } from "./net-ready-settlement";
import type { SweepRule } from "./sweep-rule";

// 数値はすべて要件 §6 の計算トレースのダミー値（architecture §4.2）
const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const pos = (n: number): PositiveBoundedYen => Yen.input.positive(n).unwrap();
const signed = (n: number): SignedBoundedYen => Yen.signedBounded(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const day = (d: number): DayOfMonth => DayOfMonth.of(d).unwrap();
const month = (m: number): Month => Month.of(m).unwrap();
const cycleId: CycleId = Id.of<"Cycle">(1).unwrap();
const card1: CardId = Id.of<"Card">(1).unwrap();
const lunchId: BudgetBoxId = Id.of<"BudgetBox">(1).unwrap();
const otherId: BudgetBoxId = Id.of<"BudgetBox">(2).unwrap();

const ratio30: SweepRule = {
  kind: "ratio",
  label: text("借り入れ"),
  ratio: RatioBp.of(3_000).unwrap(),
};
const savingsOnly: SweepRule = { kind: "savings_only" };

const fixedLine = (costId: number, chargeDay: number, amount: number): ConfirmedCostLine => ({
  state: "confirmed",
  edited: true,
  source: {
    id: Id.of<"RecurringCost">(costId).unwrap(),
    kind: "fixed",
    costGroup: "living",
    chargeDay: day(chargeDay),
  },
  name: text(`定期${costId}`),
  amount: yen(amount),
});

const annualLine = (
  costId: number,
  chargeDay: number,
  renewalMonth: number,
  annualAmount: number,
  installment: number,
): ConfirmedCostLine => ({
  state: "confirmed",
  edited: false,
  source: {
    id: Id.of<"RecurringCost">(costId).unwrap(),
    kind: "annual_reserve",
    costGroup: "subscription",
    chargeDay: day(chargeDay),
    renewalMonth: month(renewalMonth),
    annualAmount: pos(annualAmount),
  },
  name: text(`年払${costId}`),
  amount: yen(installment),
});

const adhocLine = (amount: number): ConfirmedCostLine => ({
  state: "confirmed",
  edited: true,
  source: "adhoc",
  name: text("臨時固定費"),
  amount: yen(amount),
});

type Scenario = {
  readonly lastSettledOn: PlainDate;
  readonly today: PlainDate;
  readonly payday?: number;
  readonly openingNetBalance: number;
  readonly previousOutflow: number;
  readonly salary: number;
  readonly extraIncome?: number;
  readonly costLines: readonly ConfirmedCostLine[];
  readonly currentBudget: number;
  readonly nextBudget: number;
  readonly expenseTotal: number;
  readonly main: number;
  readonly debit: number;
  readonly suica?: number;
  readonly paypay?: number;
  readonly cash?: number;
  readonly cardUnpaid: number;
  readonly reserveHistory?: ReserveHistory;
  readonly rule: SweepRule;
};

const ready = (s: Scenario): ReadySettlement => {
  const currentBoxes: readonly CycleBudgetBox[] = [
    { kind: "period", budgetBoxId: otherId, cycleAmount: yen(s.currentBudget) },
  ];
  const nextBoxes: readonly CycleBudgetBox[] = [
    { kind: "period", budgetBoxId: lunchId, cycleAmount: yen(s.nextBudget) },
  ];
  const cycle: OpenCycle = {
    status: "open",
    id: cycleId,
    startedAt: Instant.of(0).unwrap(),
    openingNetBalance: signed(s.openingNetBalance),
    boxes: currentBoxes,
    expenseChangeCount: 0,
  };
  const balances: Balances = {
    main: yen(s.main),
    debit: yen(s.debit),
    suica: yen(s.suica ?? 0),
    paypay: yen(s.paypay ?? 0),
    cash: yen(s.cash ?? 0),
    cards: [{ cardId: card1, name: text("Aカード"), unpaid: yen(s.cardUnpaid) }],
  };
  return ReadySettlement.validateForCompletion(
    {
      cycleId,
      currentStep: 5,
      salary: yen(s.salary),
      extraIncome: yen(s.extraIncome ?? 0),
      costLines: s.costLines,
      balances: { balances, atChangeCount: 0 },
    },
    {
      cycle,
      current: { cycleId, expenseTotal: yen(s.expenseTotal) },
      activeCards: [card1],
      previousOutflow: signed(s.previousOutflow),
      previous: new Map(),
      reserveHistory: s.reserveHistory ?? new Map(),
      dates: {
        lastSettledOn: s.lastSettledOn,
        today: s.today,
        payday: day(s.payday ?? 25),
      },
      next: { boxes: nextBoxes, rule: s.rule },
    },
    { lowVariable: true, samePayPeriod: true, unrecorded: true },
  ).unwrap();
};

describe("computeSettlement（要件 §6 計算トレース）", () => {
  it("例1：通常月（記録漏れあり）", () => {
    const r = computeSettlement(
      ready({
        lastSettledOn: date(2026, 11, 28),
        today: date(2026, 12, 28),
        openingNetBalance: 120_000,
        previousOutflow: 60_000,
        salary: 250_000,
        costLines: [fixedLine(1, 27, 80_000), fixedLine(2, 28, 70_000)],
        currentBudget: 50_000,
        nextBudget: 50_000,
        expenseTotal: 38_000,
        main: 140_000,
        debit: 15_000,
        suica: 2_000,
        paypay: 0,
        cash: 3_000,
        cardUnpaid: 40_000,
        rule: ratio30,
      }),
    );
    expect(r).toEqual({
      netBalance: 120_000,
      chargedCostTotal: 150_000,
      previousOutflow: 60_000,
      expectedNetBalance: 122_000,
      unrecordedAmount: 2_000,
      flowSweep: 60_000,
      mainRequired: 40_000,
      totalSweep: 60_000,
      debitRefill: 35_000,
      mainRemaining: 45_000,
      sweepReduction: 0,
      allocation: { kind: "surplus", extraRepayment: 18_000, savings: 42_000 },
      transfers: [
        { kind: "debit_refill", amount: 35_000 },
        { kind: "extra_repayment", label: "借り入れ", amount: 18_000 },
        { kind: "savings", amount: 42_000 },
      ],
    });
  });

  it("例2：初回精算（使い始める前のカード未払いあり・メイン口座必要額確保のため減額）", () => {
    const r = computeSettlement(
      ready({
        lastSettledOn: date(2026, 12, 10),
        today: date(2026, 12, 27),
        openingNetBalance: -10_000,
        previousOutflow: 0,
        salary: 250_000,
        costLines: [fixedLine(1, 27, 80_000), fixedLine(2, 26, 20_000), fixedLine(3, 10, 50_000)],
        currentBudget: 20_000,
        nextBudget: 50_000,
        expenseTotal: 18_000,
        main: 200_000,
        debit: 2_000,
        cardUnpaid: 80_000,
        rule: savingsOnly,
      }),
    );
    expect(r).toEqual({
      netBalance: 122_000,
      chargedCostTotal: 100_000,
      previousOutflow: 0,
      expectedNetBalance: 122_000,
      unrecordedAmount: 0,
      flowSweep: 52_000,
      mainRequired: 130_000,
      totalSweep: 22_000,
      debitRefill: 48_000,
      mainRemaining: 130_000,
      sweepReduction: 30_000,
      allocation: { kind: "surplus", extraRepayment: 0, savings: 22_000 },
      transfers: [
        { kind: "debit_refill", amount: 48_000 },
        { kind: "savings", amount: 22_000 },
      ],
    });
  });

  it("例3：赤字月（臨時固定費、記録漏れの確認あり）", () => {
    const r = computeSettlement(
      ready({
        lastSettledOn: date(2026, 11, 28),
        today: date(2026, 12, 28),
        openingNetBalance: 100_000,
        previousOutflow: 0,
        salary: 250_000,
        costLines: [fixedLine(1, 27, 150_000), adhocLine(70_000)],
        currentBudget: 50_000,
        nextBudget: 50_000,
        expenseTotal: 40_000,
        main: 120_000,
        debit: 8_000,
        cardUnpaid: 43_000,
        rule: savingsOnly,
      }),
    );
    expect(r).toEqual({
      netBalance: 85_000,
      chargedCostTotal: 220_000,
      previousOutflow: 0,
      expectedNetBalance: 90_000,
      unrecordedAmount: 5_000,
      flowSweep: -15_000,
      mainRequired: 43_000,
      totalSweep: -15_000,
      debitRefill: 42_000,
      mainRemaining: 93_000,
      sweepReduction: 0,
      allocation: { kind: "deficit", shortfall: 15_000 },
      transfers: [
        { kind: "debit_refill", amount: 42_000 },
        { kind: "savings_withdrawal", amount: 15_000 },
      ],
    });
  });

  it("例4：枠減額による逆方向補充（余剰回収）", () => {
    const r = computeSettlement(
      ready({
        lastSettledOn: date(2026, 11, 28),
        today: date(2026, 12, 28),
        openingNetBalance: 40_000,
        previousOutflow: 0,
        salary: 250_000,
        costLines: [fixedLine(1, 27, 150_000)],
        currentBudget: 50_000,
        nextBudget: 30_000,
        expenseTotal: 25_000,
        main: 40_000,
        debit: 40_000,
        cardUnpaid: 40_000,
        rule: savingsOnly,
      }),
    );
    expect(r.debitRefill).toBe(-10_000);
    // 回収する 10,000 円がメイン口座に戻るため、40,000 - 40,000 + 10,000 = 10,000 円までスイープできる
    expect(r.flowSweep).toBe(20_000);
    expect(r.totalSweep).toBe(10_000);
    expect(r.sweepReduction).toBe(10_000);
    expect(r.mainRemaining).toBe(40_000);
    expect(r.transfers).toEqual([
      { kind: "debit_return", amount: 10_000 },
      { kind: "savings", amount: 10_000 },
    ]);
  });

  it("年払い積立残高をメイン口座に必要な額に含め、更新月一括引き落としも反映する", () => {
    const subId: RecurringCostId = Id.of<"RecurringCost">(10).unwrap();
    const reserveHistory: ReserveHistory = new Map([
      [
        subId,
        [
          { settledOn: date(2026, 10, 28), amount: yen(1_000) },
          { settledOn: date(2026, 11, 28), amount: yen(1_000) },
        ],
      ],
    ]);
    const r = computeSettlement(
      ready({
        lastSettledOn: date(2026, 11, 28),
        today: date(2026, 12, 28),
        openingNetBalance: -140_000,
        previousOutflow: 0,
        salary: 250_000,
        costLines: [annualLine(10, 15, 11, 12_000, 1_000)],
        currentBudget: 50_000,
        nextBudget: 50_000,
        expenseTotal: 50_000,
        main: 60_000,
        debit: 0,
        cardUnpaid: 0,
        reserveHistory,
        rule: savingsOnly,
      }),
    );
    // 11/15 更新後：11/28 の積立 1,000 + 今回 1,000 = 2,000 円が積立残高
    expect(r.mainRequired).toBe(2_000);
    // メイン利用可能額 = 60,000 - 50,000 - 2,000 = 8,000
    expect(r.totalSweep).toBe(8_000);
    expect(r.mainRemaining).toBe(2_000);

    // 更新月（11月）の精算：11/15 に年額 12,000 円が一括引き落としされた分を chargedCostTotal に含む
    const renewal = computeSettlement(
      ready({
        lastSettledOn: date(2026, 10, 28),
        today: date(2026, 11, 28),
        openingNetBalance: 100_000,
        previousOutflow: 0,
        salary: 250_000,
        costLines: [annualLine(10, 15, 11, 12_000, 1_000)],
        currentBudget: 50_000,
        nextBudget: 50_000,
        expenseTotal: 50_000,
        main: 200_000,
        debit: 0,
        cardUnpaid: 0,
        reserveHistory: new Map([[subId, [{ settledOn: date(2026, 10, 28), amount: yen(1_000) }]]]),
        rule: savingsOnly,
      }),
    );
    expect(renewal.chargedCostTotal).toBe(12_000);
    expect(renewal.mainRequired).toBe(1_000);
  });

  it("すべての入力が合計の上限（1兆円）ちょうどでも、安全な整数で正しい値を返す", () => {
    const L = Yen.totalLimit;
    const r = computeSettlement(
      ready({
        lastSettledOn: date(2026, 11, 28),
        today: date(2026, 12, 28),
        openingNetBalance: L,
        previousOutflow: -L,
        salary: L,
        extraIncome: L,
        costLines: [adhocLine(L)],
        currentBudget: L,
        nextBudget: 0,
        expenseTotal: 0,
        main: L,
        debit: L,
        suica: L,
        paypay: L,
        cash: L,
        cardUnpaid: 0,
        rule: savingsOnly,
      }),
    );
    expect(Number.isSafeInteger(r.expectedNetBalance)).toBe(true);
    expect(Number.isSafeInteger(r.totalSweep)).toBe(true);
    expect(r.netBalance).toBe(5 * L);
    expect(r.expectedNetBalance).toBe(3 * L);
    expect(r.unrecordedAmount).toBe(-2 * L);
  });
});

describe("computeSettlement の性質（domain-design §4.2）", () => {
  const upTo = (max: number) => fc.integer({ min: 0, max });
  const arbScenario = fc.record({
    openingNetBalance: fc.integer({ min: -10_000_000, max: 10_000_000 }),
    previousOutflow: fc.integer({ min: -10_000_000, max: 10_000_000 }),
    salary: upTo(10_000_000),
    extraIncome: upTo(10_000_000),
    rent: upTo(1_000_000),
    cardCost: upTo(1_000_000),
    adhoc: upTo(1_000_000),
    currentBudget: upTo(1_000_000),
    nextBudget: upTo(1_000_000),
    expenseTotal: upTo(1_000_000),
    main: upTo(10_000_000),
    debit: upTo(1_000_000),
    suica: upTo(1_000_000),
    paypay: upTo(1_000_000),
    cash: upTo(1_000_000),
    cardUnpaid: upTo(1_000_000),
    rule: fc.constantFrom(ratio30, savingsOnly),
  });

  const runScenario = (s: {
    readonly openingNetBalance: number;
    readonly previousOutflow: number;
    readonly salary: number;
    readonly extraIncome: number;
    readonly rent: number;
    readonly cardCost: number;
    readonly adhoc: number;
    readonly currentBudget: number;
    readonly nextBudget: number;
    readonly expenseTotal: number;
    readonly main: number;
    readonly debit: number;
    readonly suica: number;
    readonly paypay: number;
    readonly cash: number;
    readonly cardUnpaid: number;
    readonly rule: SweepRule;
  }) =>
    computeSettlement(
      ready({
        lastSettledOn: date(2026, 11, 28),
        today: date(2026, 12, 28),
        openingNetBalance: s.openingNetBalance,
        previousOutflow: s.previousOutflow,
        salary: s.salary,
        extraIncome: s.extraIncome,
        costLines: [fixedLine(1, 27, s.rent), fixedLine(2, 10, s.cardCost), adhocLine(s.adhoc)],
        currentBudget: s.currentBudget,
        nextBudget: s.nextBudget,
        expenseTotal: s.expenseTotal,
        main: s.main,
        debit: s.debit,
        suica: s.suica,
        paypay: s.paypay,
        cash: s.cash,
        cardUnpaid: s.cardUnpaid,
        rule: s.rule,
      }),
    );

  it("等式・不等式・および記録したかどうかで総スイープ額と記録漏れが変わらない性質", () => {
    fc.assert(
      fc.property(arbScenario, fc.integer({ min: 1, max: 100_000 }), (s, extraExpense) => {
        const r = runScenario(s);
        expect(r.unrecordedAmount).toBe(r.expectedNetBalance - r.netBalance);
        const cap = s.main - r.debitRefill - r.mainRequired;
        expect(r.totalSweep).toBeLessThanOrEqual(r.flowSweep);
        expect(r.totalSweep).toBeLessThanOrEqual(cap);
        expect(r.totalSweep === r.flowSweep || r.totalSweep === cap).toBe(true);
        expect(r.sweepReduction).toBe(r.flowSweep - r.totalSweep);
        expect(r.sweepReduction).toBeGreaterThanOrEqual(0);
        expect(r.mainRemaining).toBe(s.main - r.debitRefill - r.totalSweep);
        expect(r.mainRemaining).toBeGreaterThanOrEqual(r.mainRequired);

        // 1. 同じ残高で支出の記録だけを増やしても（記録漏れをあとから補完しても）、totalSweep と総変動費（支出＋記録漏れ）は変わらない
        const withRecordedOnly = runScenario({ ...s, expenseTotal: s.expenseTotal + extraExpense });
        expect(withRecordedOnly.totalSweep).toBe(r.totalSweep);
        expect(withRecordedOnly.transfers).toEqual(r.transfers);
        expect(s.expenseTotal + extraExpense + withRecordedOnly.unrecordedAmount).toBe(
          s.expenseTotal + r.unrecordedAmount,
        );

        // 2. 支出を記録し、実際に現金から同額減らしても、unrecordedAmount は変わらない
        const withPaidAndRecorded = runScenario({
          ...s,
          expenseTotal: s.expenseTotal + extraExpense,
          cash: s.cash + extraExpense,
        });
        const afterSpend = runScenario({
          ...s,
          expenseTotal: s.expenseTotal + extraExpense,
          cash: s.cash,
        });
        // cash が extraExpense 多い状態と少ない状態を比べる（expenseTotal を増やすと同時に cash を減らす）
        expect(afterSpend.unrecordedAmount).toBe(
          withPaidAndRecorded.unrecordedAmount + extraExpense,
        );
        const paidScenario = runScenario({
          ...s,
          cash: s.cash + extraExpense,
        });
        const paidAndRecorded = runScenario({
          ...s,
          expenseTotal: s.expenseTotal + extraExpense,
          cash: s.cash,
        });
        expect(paidAndRecorded.unrecordedAmount).toBe(paidScenario.unrecordedAmount);
      }),
    );
  });
});
