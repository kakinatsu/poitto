import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { CycleBudgetBox } from "../budget/budget-box";
import { Instant } from "../calendar/instant";
import { IntervalMonths, Month, Year } from "../calendar/month";
import { DayOfMonth } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import { type BudgetBoxId, type CardId, type CycleId, Id, type RecurringCostId } from "../ids";
import { RatioBp } from "../money/ratio-bp";
import { type BoundedYen, type SignedBoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import type { ReserveHistory } from "../recurring-cost/charged-cost";
import type { ConfirmedCostLine, CostLine, PreviousActuals } from "../recurring-cost/cost-line";
import { ReserveSchedule } from "../recurring-cost/reserve-schedule";
import { Balances } from "./balances";
import {
  computeSettlement,
  restoreDerivedTotals,
  type SettlementResult,
} from "./compute-settlement";
import {
  type Acknowledged,
  type CompletionContext,
  type CompletionError,
  ReadySettlement,
} from "./ready-settlement";
import type { SettlementDraft } from "./settlement-draft";
import type { SweepRule } from "./sweep-rule";

// 数値はすべて要件 §6 の計算トレースのダミー値（architecture §4.2）
const L = Yen.totalLimit;
const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const signed = (n: number): SignedBoundedYen => Yen.signedBounded(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const cycleId: CycleId = Id.of<"Cycle">(1).unwrap();
const otherCycleId: CycleId = Id.of<"Cycle">(2).unwrap();
const cardId = (n: number): CardId => Id.of<"Card">(n).unwrap();
const boxId = (n: number): BudgetBoxId => Id.of<"BudgetBox">(n).unwrap();
const costId = (n: number): RecurringCostId => Id.of<"RecurringCost">(n).unwrap();
/** JST でその日の 10 時 */
const instantOn = (d: PlainDate): Instant => Instant.of(d * 86_400_000 + 3_600_000).unwrap();

const ratio30: SweepRule = {
  kind: "ratio",
  label: text("借り入れ"),
  ratio: RatioBp.of(3000).unwrap(),
};
const savingsOnly: SweepRule = { kind: "savings_only" };

const fixed = (id: number, chargeDay: number, amount: number): ConfirmedCostLine => ({
  state: "confirmed",
  source: {
    id: costId(id),
    kind: "fixed",
    costGroup: "living",
    chargeDay: DayOfMonth.of(chargeDay).unwrap(),
  },
  name: text(`定期${id}`),
  amount: yen(amount),
  edited: false,
});
const adhoc = (amount: number): ConfirmedCostLine => ({
  state: "confirmed",
  source: "adhoc",
  name: text("臨時"),
  amount: yen(amount),
  edited: true,
});

/** 昼ごはん（平日型）とそれ以外（期間型）に分けた枠。合計が total になる */
const boxes = (total: number, lunch = 0): readonly CycleBudgetBox[] => [
  ...(lunch === 0
    ? []
    : [
        {
          kind: "weekday" as const,
          budgetBoxId: boxId(1),
          dailyAmount: yen(600),
          cycleAmount: yen(lunch),
        },
      ]),
  { kind: "period", budgetBoxId: boxId(2), cycleAmount: yen(total - lunch) },
];

type BalancesInput = {
  readonly main: number;
  readonly debit: number;
  readonly suica?: number;
  readonly paypay?: number;
  readonly cash?: number;
  readonly cards: readonly number[];
};
const balancesOf = (b: BalancesInput): Balances =>
  Balances.of({
    main: yen(b.main),
    debit: yen(b.debit),
    suica: yen(b.suica ?? 0),
    paypay: yen(b.paypay ?? 0),
    cash: yen(b.cash ?? 0),
    cards: b.cards.map((unpaid, i) => ({
      cardId: cardId(i + 1),
      name: text(`カード${i + 1}`),
      unpaid: yen(unpaid),
    })),
  }).unwrap();

type Scenario = {
  readonly lastSettledOn: PlainDate;
  readonly today: PlainDate;
  readonly salary: number;
  readonly extraIncome?: number;
  readonly lines: readonly CostLine[];
  readonly expenseTotal: number;
  readonly fromSavingsTotal?: number;
  readonly opening: number;
  readonly previousOutflow: number;
  readonly balances: BalancesInput;
  /** 写した残高にまだ反映されていないと選んだ定期支出の ID */
  readonly unreflected?: readonly number[];
  readonly current: readonly CycleBudgetBox[];
  readonly next: readonly CycleBudgetBox[];
  readonly rule: SweepRule;
  readonly history?: ReserveHistory;
  readonly previous?: PreviousActuals;
};

const draftOf = (s: Scenario): SettlementDraft => ({
  cycleId,
  currentStep: 5,
  salary: yen(s.salary),
  extraIncome: yen(s.extraIncome ?? 0),
  costLines: s.lines,
  balances: {
    balances: balancesOf(s.balances),
    atChangeCount: 3,
    unreflectedCosts: (s.unreflected ?? []).map(costId),
  },
});

const contextOf = (s: Scenario): CompletionContext => ({
  cycle: {
    status: "open",
    id: cycleId,
    startedAt: instantOn(s.lastSettledOn),
    openingNetBalance: signed(s.opening),
    boxes: s.current,
    expenseChangeCount: 3,
  },
  current: {
    cycleId,
    expenseTotal: yen(s.expenseTotal),
    fromSavingsTotal: yen(s.fromSavingsTotal ?? 0),
  },
  activeCards: s.balances.cards.map((_, i) => cardId(i + 1)),
  previousOutflow: signed(s.previousOutflow),
  previous: s.previous ?? new Map(),
  reserveHistory: s.history ?? new Map(),
  dates: { lastSettledOn: s.lastSettledOn, today: s.today, payday: DayOfMonth.of(25).unwrap() },
  next: { boxes: s.next, rule: s.rule },
});

const allAcknowledged: Acknowledged = { lowVariable: true, samePayPeriod: true, unrecorded: true };

/** 下書きから、検証を通して ReadySettlement を作る（ReadySettlement は検証でしか作れない） */
const ready = (s: Scenario): ReadySettlement =>
  ReadySettlement.validateForCompletion(draftOf(s), contextOf(s), allAcknowledged).unwrap();

const settle = (s: Scenario): SettlementResult => computeSettlement(ready(s));

// 要件 §6 例1：通常月（記録漏れあり）
const example1: Scenario = {
  lastSettledOn: date(2026, 11, 28),
  today: date(2026, 12, 28),
  salary: 250_000,
  // 12/27 の家賃と、期間中にカードで決済されたサブスクなど。どれも次の給料日の前日までには来ない引き落とし日
  lines: [fixed(1, 27, 80_000), fixed(2, 26, 70_000)],
  expenseTotal: 38_000,
  opening: 120_000,
  previousOutflow: 60_000,
  balances: { main: 140_000, debit: 15_000, suica: 2_000, paypay: 0, cash: 3_000, cards: [40_000] },
  current: boxes(50_000, 12_000),
  next: boxes(50_000, 12_000),
  rule: ratio30,
};

// 要件 §6 例2：初回精算（使い始める前のカード未払いあり）
const example2: Scenario = {
  lastSettledOn: date(2026, 12, 10),
  today: date(2026, 12, 27),
  salary: 250_000,
  // 家賃（12/27、メイン口座）、カードのサブスク（12/25）、1/10 にカードで決済される 50,000 円
  lines: [fixed(1, 27, 80_000), fixed(2, 25, 20_000), fixed(3, 10, 50_000)],
  expenseTotal: 18_000,
  opening: -10_000,
  previousOutflow: 0,
  balances: { main: 200_000, debit: 2_000, cards: [80_000] },
  current: boxes(20_000),
  next: boxes(50_000),
  rule: savingsOnly,
};

// 要件 §6 例3：赤字月（臨時固定費、記録漏れの確認あり）。日付は例1 と同じとした
const example3: Scenario = {
  lastSettledOn: date(2026, 11, 28),
  today: date(2026, 12, 28),
  salary: 250_000,
  lines: [fixed(1, 27, 150_000), adhoc(70_000)],
  expenseTotal: 40_000,
  opening: 100_000,
  previousOutflow: 0,
  balances: { main: 120_000, debit: 8_000, cards: [43_000] },
  current: boxes(50_000),
  next: boxes(50_000),
  rule: savingsOnly,
};

// 要件 §6 例4：枠減額による逆方向補充。例1 の来月の枠を 30,000 円に減らし、デビット 40,000 円とした。
// 正味残高を例1 と同じ 120,000 円にするため、メイン口座を 115,000 円とした（例に無い値）
const example4: Scenario = {
  ...example1,
  balances: { ...example1.balances, main: 115_000, debit: 40_000 },
  next: boxes(30_000),
};

describe("computeSettlement（要件 §6 計算トレース）", () => {
  it("例1：通常月（記録漏れあり）", () => {
    expect(settle(example1)).toEqual({
      netBalance: 120_000,
      unreflectedCostTotal: 0,
      chargedCostTotal: 150_000,
      previousOutflow: 60_000,
      expectedNetBalance: 122_000,
      unrecordedAmount: 2_000,
      fromSavingsTotal: 0,
      flowSweep: 60_000,
      mainRequired: 40_000,
      totalSweep: 60_000,
      debitRefill: 35_000,
      mainRemaining: 45_000,
      sweepReduction: 0,
      savingsNet: 42_000,
      allocation: { kind: "surplus", extraRepayment: 18_000, savings: 42_000 },
      transfers: [
        { kind: "debit_refill", amount: 35_000 },
        { kind: "extra_repayment", label: "借り入れ", amount: 18_000 },
        { kind: "savings", amount: 42_000 },
      ],
    });
  });

  it("例2：初回精算（使い始める前のカード未払いあり）", () => {
    const r = ready(example2);
    expect([r.chargedCostTotal, r.pendingCostTotal, r.annualReserveBalance]).toEqual([
      100_000, 50_000, 0,
    ]);
    expect(computeSettlement(r)).toEqual({
      netBalance: 122_000,
      unreflectedCostTotal: 0,
      chargedCostTotal: 100_000,
      previousOutflow: 0,
      expectedNetBalance: 122_000,
      unrecordedAmount: 0,
      fromSavingsTotal: 0,
      flowSweep: 52_000,
      mainRequired: 130_000,
      totalSweep: 22_000,
      debitRefill: 48_000,
      mainRemaining: 130_000,
      sweepReduction: 30_000,
      savingsNet: 22_000,
      allocation: { kind: "surplus", extraRepayment: 0, savings: 22_000 },
      transfers: [
        { kind: "debit_refill", amount: 48_000 },
        { kind: "savings", amount: 22_000 },
      ],
    });
  });

  it("例3：赤字月（臨時固定費、記録漏れの確認あり）", () => {
    expect(settle(example3)).toEqual({
      netBalance: 85_000,
      unreflectedCostTotal: 0,
      chargedCostTotal: 220_000,
      previousOutflow: 0,
      expectedNetBalance: 90_000,
      unrecordedAmount: 5_000,
      fromSavingsTotal: 0,
      flowSweep: -15_000,
      mainRequired: 43_000,
      totalSweep: -15_000,
      debitRefill: 42_000,
      mainRemaining: 93_000,
      sweepReduction: 0,
      savingsNet: -15_000,
      allocation: { kind: "deficit", shortfall: 15_000 },
      // 例3 は補填を先に挙げているが、チェックリストの順序は buildTransfers のまま（デビット → 配分）とした
      transfers: [
        { kind: "debit_refill", amount: 42_000 },
        { kind: "savings_withdrawal", amount: 15_000 },
      ],
    });
    const draft = draftOf(example3);
    const context = contextOf(example3);
    expect(
      ReadySettlement.validateForCompletion(draft, context, {
        ...allAcknowledged,
        unrecorded: false,
      }),
    ).toEqual(Result.err([{ type: "UnrecordedNotAcknowledged", unrecordedAmount: 5_000 }]));
  });

  it("例4：枠減額による逆方向補充（余剰回収）。回収する額はメイン口座に戻る額として足される", () => {
    const r = settle(example4);
    expect(r.debitRefill).toBe(-10_000);
    expect(r.transfers[0]).toEqual({ kind: "debit_return", amount: 10_000 });
    // メイン口座残高 − デビットに移す額 − メイン口座に必要な額 ＝ 115,000 ＋ 10,000 − 40,000
    expect(r.flowSweep).toBe(80_000);
    expect(r.totalSweep).toBe(80_000);
    expect(r.mainRemaining).toBe(45_000);
    const tight = settle({
      ...example4,
      balances: { ...example4.balances, main: 105_000, cash: 13_000 },
    });
    expect([tight.totalSweep, tight.sweepReduction]).toEqual([75_000, 5_000]);
  });
});

describe("貯金から出す支出の精算（Issue #182 例2〜例5）", () => {
  const fixed20k: SweepRule = {
    kind: "fixed",
    label: text("借り入れ"),
    amount: Yen.input.positive(20_000).unwrap(),
  };
  const baseExample2: Scenario = {
    ...example1,
    expenseTotal: 40_000,
    rule: fixed20k,
  };
  const withCardPurchase = (amountFromSavings: number): Scenario => ({
    ...baseExample2,
    expenseTotal: 40_000 + amountFromSavings,
    fromSavingsTotal: amountFromSavings,
    balances: {
      ...baseExample2.balances,
      cards: [40_000 + amountFromSavings],
    },
  });

  it("例2：貯金から出した額（0・10,000・40,000・100,000円）ごとに相殺した振替とメイン残高になる", () => {
    const cases = [
      {
        p: 0,
        savingsNet: 40_000,
        savingsTransfer: { kind: "savings" as const, amount: 40_000 },
        mainRemaining: 45_000,
      },
      {
        p: 10_000,
        savingsNet: 30_000,
        savingsTransfer: { kind: "savings" as const, amount: 30_000 },
        mainRemaining: 55_000,
      },
      {
        p: 40_000,
        savingsNet: 0,
        savingsTransfer: null,
        mainRemaining: 85_000,
      },
      {
        p: 100_000,
        savingsNet: -60_000,
        savingsTransfer: { kind: "savings_withdrawal" as const, amount: 60_000 },
        mainRemaining: 145_000,
      },
    ];
    for (const c of cases) {
      const r = settle(withCardPurchase(c.p));
      expect(r.fromSavingsTotal).toBe(c.p);
      expect(r.unrecordedAmount).toBe(0);
      expect(r.totalSweep).toBe(60_000);
      expect(r.allocation).toEqual({ kind: "surplus", extraRepayment: 20_000, savings: 40_000 });
      expect(r.savingsNet).toBe(c.savingsNet);
      expect(r.mainRemaining).toBe(c.mainRemaining);
      expect(r.transfers).toEqual([
        { kind: "debit_refill", amount: 35_000 },
        { kind: "extra_repayment", label: "借り入れ", amount: 20_000 },
        ...(c.savingsTransfer === null ? [] : [c.savingsTransfer]),
      ]);
    }
    // 100,000円の買い物に印を付けない場合：総スイープ額 -40,000、追加返済 0、赤字補填 40,000
    const unmarked = settle({ ...withCardPurchase(100_000), fromSavingsTotal: 0 });
    expect(unmarked.totalSweep).toBe(-40_000);
    expect(unmarked.allocation).toEqual({ kind: "deficit", shortfall: 40_000 });
    expect(unmarked.savingsNet).toBe(-40_000);
    expect(unmarked.transfers).toEqual([
      { kind: "debit_refill", amount: 35_000 },
      { kind: "savings_withdrawal", amount: 40_000 },
    ]);
  });

  it("例3：例2の翌月（カード引き落としが精算をまたいでも二重に数えない）", () => {
    const prev = settle(withCardPurchase(100_000));
    expect(prev.netBalance).toBe(20_000);
    const nextMonth = settle({
      ...baseExample2,
      lastSettledOn: date(2026, 12, 28),
      today: date(2027, 1, 28),
      expenseTotal: 40_000,
      fromSavingsTotal: 0,
      opening: prev.netBalance,
      // 前回の外への振替：追加返済 20,000 − 貯金からの戻し 60,000 = -40,000
      previousOutflow: -40_000,
      balances: {
        main: 175_000,
        debit: 50_000,
        suica: 2_000,
        paypay: 0,
        cash: 3_000,
        cards: [110_000],
      },
    });
    expect(nextMonth.unrecordedAmount).toBe(0);
    expect(nextMonth.totalSweep).toBe(60_000);
    expect(nextMonth.allocation).toEqual({
      kind: "surplus",
      extraRepayment: 20_000,
      savings: 40_000,
    });
  });

  it("例4：赤字と重なる場合は不足額と貯金から出した額を合算した 1 行の貯金からの振替になる", () => {
    const r = settle({
      ...withCardPurchase(100_000),
      lines: [...baseExample2.lines, adhoc(70_000)],
      balances: {
        ...baseExample2.balances,
        main: 70_000,
        cards: [140_000],
      },
    });
    expect(r.unrecordedAmount).toBe(0);
    expect(r.totalSweep).toBe(-10_000);
    expect(r.allocation).toEqual({ kind: "deficit", shortfall: 10_000 });
    expect(r.fromSavingsTotal).toBe(100_000);
    expect(r.savingsNet).toBe(-110_000);
    expect(r.mainRemaining).toBe(145_000);
    expect(r.transfers).toEqual([
      { kind: "debit_refill", amount: 35_000 },
      { kind: "savings_withdrawal", amount: 110_000 },
    ]);
  });

  it("例5：先に自分で戻してしまった場合（臨時収入を入れると記録漏れ 0、入れないと -100,000 の確認）", () => {
    const transferredBefore: Scenario = {
      ...withCardPurchase(100_000),
      balances: {
        ...baseExample2.balances,
        main: 240_000,
        cards: [140_000],
      },
    };
    const withExtraIncome = settle({ ...transferredBefore, extraIncome: 100_000 });
    expect(withExtraIncome.unrecordedAmount).toBe(0);
    expect(withExtraIncome.savingsNet).toBe(40_000);
    expect(withExtraIncome.transfers).toEqual([
      { kind: "debit_refill", amount: 35_000 },
      { kind: "extra_repayment", label: "借り入れ", amount: 20_000 },
      { kind: "savings", amount: 40_000 },
    ]);

    const withoutExtraIncome = ReadySettlement.validateForCompletion(
      draftOf(transferredBefore),
      contextOf(transferredBefore),
      { ...allAcknowledged, unrecorded: false },
    );
    expect(withoutExtraIncome).toEqual(
      Result.err([{ type: "UnrecordedNotAcknowledged", unrecordedAmount: -100_000 }]),
    );

    const ratioWithExtra = settle({ ...transferredBefore, extraIncome: 100_000, rule: ratio30 });
    expect(ratioWithExtra.allocation).toEqual({
      kind: "surplus",
      extraRepayment: 48_000,
      savings: 112_000,
    });
  });
});

describe("写した残高にまだ反映されていない引き落とし（要件 §5.3-3・§6）", () => {
  // 12/27（日）が引き落とし日の 80,000 円がまだ引かれておらず、メイン口座にそのまま残っている
  const notYet: Scenario = {
    ...example1,
    balances: { ...example1.balances, main: 220_000 },
    unreflected: [1],
  };

  it("選ぶと、引き落とされた後の残高を写したとき（例1）と、記録漏れも振替も同じになる", () => {
    expect(settle(notYet)).toEqual({
      ...settle(example1),
      unreflectedCostTotal: 80_000,
      // まだ引かれていない 80,000 円は、メイン口座に残しておく
      mainRequired: 120_000,
      mainRemaining: 125_000,
    });
  });

  it("選ばないと、その額だけ記録漏れがマイナスに寄り、出入りから出したスイープ額が増える", () => {
    const missed = settle({ ...notYet, unreflected: [] });
    expect([missed.unrecordedAmount, missed.flowSweep]).toEqual([2_000 - 80_000, 60_000 + 80_000]);
  });

  it("次の精算では、その引き落としを数え直さず、記録漏れも出ない", () => {
    const first = settle(notYet);
    // 振替をすべて済ませ、80,000 円とカードの 40,000 円が引かれ、次の給料と定期支出だけがあった
    const outflow = 60_000;
    const main = first.mainRemaining - 80_000 - 40_000 + 250_000 - 150_000;
    const second = settle({
      ...example1,
      lastSettledOn: date(2026, 12, 28),
      today: date(2027, 1, 28),
      expenseTotal: 0,
      opening: first.netBalance,
      previousOutflow: outflow,
      balances: { main, debit: 50_000, suica: 2_000, cash: 3_000, cards: [0] },
    });
    expect([second.chargedCostTotal, second.unrecordedAmount]).toEqual([150_000, 0]);
  });

  it("年払いは、月割りではなく年額を引く", () => {
    const yearly: ConfirmedCostLine = {
      state: "confirmed",
      source: {
        id: costId(5),
        kind: "annual_reserve",
        costGroup: "subscription",
        chargeDay: DayOfMonth.of(28).unwrap(),
        chargeAmount: Yen.input.positive(12_000).unwrap(),
        schedule: ReserveSchedule.of({
          intervalMonths: IntervalMonths.of(12).unwrap(),
          renewalMonth: Month.of(12).unwrap(),
          renewalYear: null,
        }).unwrap(),
      },
      name: text("年払い"),
      amount: yen(1_000),
      edited: false,
    };
    const r = settle({ ...example1, lines: [...example1.lines, yearly], unreflected: [5] });
    expect([r.unreflectedCostTotal, r.netBalance]).toEqual([12_000, 108_000]);
  });
});

describe("引き落とし日の当日に精算したときのまとめ払い積立残高（Issue #200）", () => {
  const reserveLine = (
    id: number,
    intervalMonths: number,
    chargeAmount: number,
    installment: number,
  ): ConfirmedCostLine => {
    const interval = IntervalMonths.of(intervalMonths).unwrap();
    return {
      state: "confirmed",
      source: {
        id: costId(id),
        kind: "annual_reserve",
        costGroup: "subscription",
        chargeDay: DayOfMonth.of(28).unwrap(),
        chargeAmount: Yen.input.positive(chargeAmount).unwrap(),
        schedule: ReserveSchedule.of({
          intervalMonths: interval,
          renewalMonth: Month.of(1).unwrap(),
          renewalYear: IntervalMonths.dividesYear(interval) ? null : Year.of(2027).unwrap(),
        }).unwrap(),
      },
      name: text("まとめ払い"),
      amount: yen(installment),
      edited: false,
    };
  };

  // Issue #200 の計算例（ダミー値）：
  // 1 回 8,000 円・2 か月ごと・1 月 28 日引き落とし、カード未払い 100,000 円、変動費の枠 50,000 円、デビット口座 0 円
  const biMonthly = reserveLine(10, 2, 8_000, 4_000);
  const baseScenario: Scenario = {
    lastSettledOn: date(2026, 12, 28),
    today: date(2027, 1, 28),
    salary: 250_000,
    lines: [biMonthly],
    expenseTotal: 0,
    opening: 0,
    previousOutflow: 0,
    balances: { main: 200_000, debit: 0, cards: [100_000] },
    unreflected: [],
    current: boxes(50_000),
    next: boxes(50_000),
    rule: savingsOnly,
    history: new Map([[costId(10), [{ settledOn: date(2026, 12, 28), amount: yen(4_000) }]]]),
  };

  it("計算例 5 行：1/28（当日）・1/29（翌日）のオン/オフと、1/28 精算後の 2/27 で期待どおりの積立残高と総スイープ額になる", () => {
    const cases: readonly {
      readonly label: string;
      readonly scenario: Scenario;
      readonly expectedReserve: number;
      readonly expectedUnreflected: number;
      readonly expectedTotalSweep: number;
    }[] = [
      {
        label: "1/28（当日）・まだ引かれていないオフ・メイン 200,000円",
        scenario: baseScenario,
        expectedReserve: 4_000,
        expectedUnreflected: 0,
        expectedTotalSweep: 46_000,
      },
      {
        label: "1/28（当日）・まだ引かれていないオン・メイン 208,000円",
        scenario: {
          ...baseScenario,
          balances: { ...baseScenario.balances, main: 208_000 },
          unreflected: [10],
        },
        expectedReserve: 4_000,
        expectedUnreflected: 8_000,
        expectedTotalSweep: 46_000,
      },
      {
        label: "1/29（翌日）・まだ引かれていないオフ・メイン 200,000円",
        scenario: { ...baseScenario, today: date(2027, 1, 29) },
        expectedReserve: 4_000,
        expectedUnreflected: 0,
        expectedTotalSweep: 46_000,
      },
      {
        label: "1/29（翌日）・まだ引かれていないオン・メイン 208,000円",
        scenario: {
          ...baseScenario,
          today: date(2027, 1, 29),
          balances: { ...baseScenario.balances, main: 208_000 },
          unreflected: [10],
        },
        expectedReserve: 4_000,
        expectedUnreflected: 8_000,
        expectedTotalSweep: 46_000,
      },
      {
        label: "2/27（1/28 に精算した次の回）・メイン 200,000円",
        scenario: {
          ...baseScenario,
          lastSettledOn: date(2027, 1, 28),
          today: date(2027, 2, 27),
          history: new Map([
            [
              costId(10),
              [
                { settledOn: date(2026, 12, 28), amount: yen(4_000) },
                { settledOn: date(2027, 1, 28), amount: yen(4_000) },
              ],
            ],
          ]),
        },
        expectedReserve: 8_000,
        expectedUnreflected: 0,
        expectedTotalSweep: 42_000,
      },
    ];

    for (const c of cases) {
      const prepared = ready(c.scenario);
      const result = computeSettlement(prepared);
      expect(prepared.annualReserveBalance, c.label).toBe(c.expectedReserve);
      expect(result.unreflectedCostTotal, c.label).toBe(c.expectedUnreflected);
      expect(result.sweepReduction, c.label).toBeGreaterThan(0);
      expect(result.totalSweep, c.label).toBe(c.expectedTotalSweep);
    }
  });

  it("引き落とし日の当日と翌日で、同じ残高ならオン・オフの両方で総スイープ額と積立残高が同じになる（年払いを含む全間隔）", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 60 }),
        fc.integer({ min: 1, max: 500_000 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 0, max: 200_000 }),
        fc.integer({ min: 0, max: 200_000 }),
        fc.integer({ min: 0, max: 200_000 }),
        fc.boolean(),
        (intervalMonths, chargeAmount, main, debit, cardUnpaid, nextBudget, unreflectedOn) => {
          const installment = Math.ceil(chargeAmount / intervalMonths);
          const line = reserveLine(10, intervalMonths, chargeAmount, installment);
          const common: Scenario = {
            ...baseScenario,
            lines: [line],
            balances: {
              main: unreflectedOn ? main + chargeAmount : main,
              debit,
              cards: [cardUnpaid],
            },
            unreflected: unreflectedOn ? [10] : [],
            current: boxes(nextBudget),
            next: boxes(nextBudget),
            history: new Map([
              [costId(10), [{ settledOn: date(2026, 12, 28), amount: yen(installment) }]],
            ]),
          };
          const onChargeDayReady = ready({ ...common, today: date(2027, 1, 28) });
          const nextDayReady = ready({ ...common, today: date(2027, 1, 29) });
          const onChargeDay = computeSettlement(onChargeDayReady);
          const nextDay = computeSettlement(nextDayReady);
          expect(onChargeDayReady.annualReserveBalance).toBe(installment);
          expect(nextDayReady.annualReserveBalance).toBe(installment);
          expect(onChargeDay.totalSweep).toBe(nextDay.totalSweep);
          expect(onChargeDay).toEqual(nextDay);
        },
      ),
    );
  });
});

// ----- 性質 -----

/** 要件 §6 の式を、そのまま BigInt で書いた値（展開した式と比べるため） */
const specValues = (s: Scenario, r: ReadySettlement) => {
  const n = (v: number) => BigInt(v);
  const b = r.balances;
  const net =
    n(b.main) +
    n(b.debit) +
    n(b.suica) +
    n(b.paypay) +
    n(b.cash) -
    n(b.cardsUnpaid) -
    n(r.unreflectedCostTotal);
  const expected =
    n(s.opening) -
    n(s.previousOutflow) +
    n(r.salary) +
    n(r.extraIncome) -
    n(r.chargedCostTotal) -
    n(r.expenseTotal);
  const unrecorded = expected - net;
  const variableActual = n(r.expenseTotal) - n(r.fromSavingsTotal) + unrecorded;
  const flow =
    n(r.salary) +
    n(r.extraIncome) -
    n(r.costTotal) -
    n(r.nextVariableBudget) +
    (n(r.currentVariableBudget) - variableActual);
  const refill = n(r.nextVariableBudget) - n(b.debit);
  const required =
    n(b.cardsUnpaid) +
    n(r.unreflectedCostTotal) +
    n(r.pendingCostTotal) +
    n(r.annualReserveBalance);
  const available = n(b.main) + n(r.fromSavingsTotal) - refill - required;
  // bigint には Math.min が使えないので、並べ替えて小さい方を取る
  const [total = 0n] = [flow, available].toSorted((a, b) => (a < b ? -1 : 1));
  return {
    netBalance: net,
    expectedNetBalance: expected,
    unrecordedAmount: unrecorded,
    flowSweep: flow,
    debitRefill: refill,
    mainRequired: required,
    totalSweep: total,
    mainRemaining: n(b.main) + n(r.fromSavingsTotal) - refill - total,
    sweepReduction: flow - total,
    available,
  };
};

const fixedRule: SweepRule = {
  kind: "fixed",
  label: text("借り入れ"),
  amount: Yen.input.positive(20_000).unwrap(),
};
const amount = (max = 1_000_000) => fc.integer({ min: 0, max });
const arbScenario: fc.Arbitrary<Scenario> = fc
  .record({
    salary: amount(),
    extraIncome: amount(),
    fixedAmount: amount(),
    fixedDay: fc.integer({ min: 1, max: 31 }),
    unreflected: fc.boolean(),
    adhocAmount: amount(),
    expenseTotal: amount(),
    fromSavingsTotal: amount(),
    opening: fc.integer({ min: -1_000_000, max: 1_000_000 }),
    previousOutflow: fc.integer({ min: -1_000_000, max: 1_000_000 }),
    main: amount(),
    debit: amount(),
    suica: amount(),
    paypay: amount(),
    cash: amount(),
    cards: fc.array(amount(), { maxLength: 3 }),
    current: amount(),
    next: amount(),
    rule: fc.constantFrom(savingsOnly, fixedRule, ratio30),
  })
  .map((v) => ({
    lastSettledOn: date(2026, 11, 28),
    today: date(2026, 12, 28),
    salary: v.salary,
    extraIncome: v.extraIncome,
    lines: [fixed(1, v.fixedDay, v.fixedAmount), adhoc(v.adhocAmount)],
    expenseTotal: v.expenseTotal + v.fromSavingsTotal,
    fromSavingsTotal: v.fromSavingsTotal,
    opening: v.opening,
    previousOutflow: v.previousOutflow,
    balances: {
      main: v.main,
      debit: v.debit,
      suica: v.suica,
      paypay: v.paypay,
      cash: v.cash,
      cards: v.cards,
    },
    unreflected: v.unreflected ? [1] : [],
    current: boxes(v.current),
    next: boxes(v.next),
    rule: v.rule,
  }));

describe("computeSettlement の性質（domain-design §4.2）", () => {
  it("どの値も、要件 §6 の式をそのまま計算した値と一致する", () => {
    fc.assert(
      fc.property(arbScenario, (s) => {
        const r = ready(s);
        const result = computeSettlement(r);
        const spec = specValues(s, r);
        expect({
          netBalance: BigInt(result.netBalance),
          expectedNetBalance: BigInt(result.expectedNetBalance),
          unrecordedAmount: BigInt(result.unrecordedAmount),
          flowSweep: BigInt(result.flowSweep),
          debitRefill: BigInt(result.debitRefill),
          mainRequired: BigInt(result.mainRequired),
          totalSweep: BigInt(result.totalSweep),
          mainRemaining: BigInt(result.mainRemaining),
          sweepReduction: BigInt(result.sweepReduction),
        }).toEqual({ ...spec, available: undefined });
        expect(result.chargedCostTotal).toBe(r.chargedCostTotal);
        expect(result.previousOutflow).toBe(s.previousOutflow);
        expect(result.unreflectedCostTotal).toBe(r.unreflectedCostTotal);
        expect(result.fromSavingsTotal).toBe(r.fromSavingsTotal);
      }),
    );
  });

  it("印を付けた支出 P 円をカードで払っても、記録漏れ・総スイープ額・配分・メイン口座の余裕は変わらず、貯金口座との差し引きだけが P 円減る（3 種類の配分ルール）", () => {
    const arbRule = fc.oneof(
      fc.constant(savingsOnly),
      fc.integer({ min: 1, max: 1_000_000 }).map(
        (n): SweepRule => ({
          kind: "fixed",
          label: text("借り入れ"),
          amount: Yen.input.positive(n).unwrap(),
        }),
      ),
      fc.integer({ min: 0, max: 10_000 }).map(
        (bp): SweepRule => ({
          kind: "ratio",
          label: text("借り入れ"),
          ratio: RatioBp.of(bp).unwrap(),
        }),
      ),
    );
    fc.assert(
      fc.property(arbScenario, amount(), arbRule, (base, p, rule) => {
        const withoutPurchase: Scenario = {
          ...base,
          balances: {
            ...base.balances,
            cards: base.balances.cards.length === 0 ? [0] : base.balances.cards,
          },
          rule,
        };
        const [firstCard = 0, ...otherCards] = withoutPurchase.balances.cards;
        const withPurchase: Scenario = {
          ...withoutPurchase,
          expenseTotal: withoutPurchase.expenseTotal + p,
          fromSavingsTotal: (withoutPurchase.fromSavingsTotal ?? 0) + p,
          balances: {
            ...withoutPurchase.balances,
            cards: [firstCard + p, ...otherCards],
          },
        };
        const a = settle(withoutPurchase);
        const b = settle(withPurchase);
        expect(b.unrecordedAmount).toBe(a.unrecordedAmount);
        expect(b.totalSweep).toBe(a.totalSweep);
        expect(b.allocation).toEqual(a.allocation);
        expect(b.mainRemaining - b.mainRequired).toBe(a.mainRemaining - a.mainRequired);
        expect(b.savingsNet).toBe(a.savingsNet - p);
      }),
    );
  });

  it("総スイープ額は、出入りから出した額とメイン口座から出せる額の両方以下で、どちらかと等しい", () => {
    fc.assert(
      fc.property(arbScenario, (s) => {
        const r = ready(s);
        const { totalSweep, flowSweep } = computeSettlement(r);
        const available = Number(specValues(s, r).available);
        expect(totalSweep).toBeLessThanOrEqual(flowSweep);
        expect(totalSweep).toBeLessThanOrEqual(available);
        expect(totalSweep === flowSweep || totalSweep === available).toBe(true);
      }),
    );
  });

  it("支出を 1 件記録し、正味残高をその分だけ減らしても、記録漏れは変わらない", () => {
    fc.assert(
      fc.property(arbScenario, amount(), (s, x) => {
        const spent = Math.min(x, s.balances.cash ?? 0);
        const after: Scenario = {
          ...s,
          expenseTotal: s.expenseTotal + spent,
          balances: { ...s.balances, cash: (s.balances.cash ?? 0) - spent },
        };
        expect(settle(after).unrecordedAmount).toBe(settle(s).unrecordedAmount);
      }),
    );
  });

  it("同じ残高なら、支出を記録してもしなくても、総スイープ額は変わらない（差は記録漏れに移る）", () => {
    fc.assert(
      fc.property(arbScenario, amount(), (s, x) => {
        const recorded = settle({ ...s, expenseTotal: s.expenseTotal + x });
        const unrecorded = settle(s);
        expect(recorded.totalSweep).toBe(unrecorded.totalSweep);
        expect(recorded.flowSweep).toBe(unrecorded.flowSweep);
        expect(unrecorded.unrecordedAmount - recorded.unrecordedAmount).toBe(x);
      }),
    );
  });

  it("入力がすべて合計の上限ちょうどでも、正しい値を返す", () => {
    for (const sign of [1, -1]) {
      const s: Scenario = {
        lastSettledOn: date(2026, 11, 28),
        today: date(2026, 12, 28),
        salary: L,
        extraIncome: L,
        lines: [adhoc(L)],
        expenseTotal: L,
        fromSavingsTotal: L,
        opening: sign * L,
        previousOutflow: -sign * L,
        balances: { main: L, debit: 0, cards: [L] },
        current: boxes(L),
        next: boxes(L),
        rule: ratio30,
      };
      const r = ready(s);
      const result = computeSettlement(r);
      const spec = specValues(s, r);
      expect(BigInt(result.unrecordedAmount)).toBe(spec.unrecordedAmount);
      expect(BigInt(result.flowSweep)).toBe(spec.flowSweep);
      expect(BigInt(result.totalSweep)).toBe(spec.totalSweep);
      expect(BigInt(result.mainRemaining)).toBe(spec.mainRemaining);
      expect(BigInt(result.sweepReduction)).toBe(spec.sweepReduction);
    }
  });
});

// ----- 検証 -----

type Defect =
  | "salary"
  | "unconfirmed"
  | "balancesMissing"
  | "stale"
  | "cardsChanged"
  | "lowVariable"
  | "samePayPeriod"
  | "unrecorded";

const variableLine = (amountValue: number | null): CostLine => {
  const source = {
    id: costId(7),
    kind: "variable" as const,
    costGroup: "living" as const,
    chargeDay: DayOfMonth.of(20).unwrap(),
  };
  return amountValue === null
    ? { state: "unconfirmed", source, name: text("電気代") }
    : { state: "confirmed", source, name: text("電気代"), amount: yen(amountValue), edited: true };
};

/** 例1 をもとに、指定した欠けを入れた下書きと文脈を作る */
const withDefects = (defects: ReadonlySet<Defect>) => {
  const base: Scenario = {
    ...example1,
    lines: [
      ...example1.lines,
      variableLine(defects.has("unconfirmed") ? null : defects.has("lowVariable") ? 0 : 6_000),
    ],
    previous: new Map([[costId(7), yen(6_000)]]),
    balances: defects.has("unrecorded")
      ? { ...example1.balances, cash: 0, main: 137_000 - 6_000 }
      : { ...example1.balances, main: 134_000 },
  };
  const draft = draftOf(base);
  const context = contextOf(base);
  const balances = draft.balances;
  return {
    draft: {
      ...draft,
      salary: defects.has("salary") ? null : draft.salary,
      balances:
        defects.has("balancesMissing") || balances === null
          ? null
          : { ...balances, atChangeCount: defects.has("stale") ? 2 : balances.atChangeCount },
    },
    context: {
      ...context,
      activeCards: defects.has("cardsChanged") ? [cardId(1), cardId(2)] : context.activeCards,
      cycle: {
        ...context.cycle,
        // 給料日（12/25）より後に始まったサイクルを、12/28 に精算する
        startedAt: defects.has("samePayPeriod")
          ? instantOn(date(2026, 12, 26))
          : context.cycle.startedAt,
      },
    },
  };
};

const ALL_DEFECTS: readonly Defect[] = [
  "salary",
  "unconfirmed",
  "balancesMissing",
  "stale",
  "cardsChanged",
  "lowVariable",
  "samePayPeriod",
  "unrecorded",
];
const noAcknowledgement: Acknowledged = {
  lowVariable: false,
  samePayPeriod: false,
  unrecorded: false,
};

const errorTypes = (r: Result<ReadySettlement, readonly CompletionError[]>): readonly string[] =>
  r.isErr() ? r.error.map((e) => e.type) : [];

describe("ReadySettlement.validateForCompletion（要件 §5.3、domain-design §4.2）", () => {
  it("欠けが無ければ、確認なしでも成功する", () => {
    const { draft, context } = withDefects(new Set());
    expect(ReadySettlement.validateForCompletion(draft, context, noAcknowledgement).isOk()).toBe(
      true,
    );
  });

  it("入力がすべて揃い、古くなく、必要な確認がそろえば必ず成功し、どれか 1 つでも欠ければ必ず失敗する", () => {
    fc.assert(
      fc.property(fc.subarray([...ALL_DEFECTS]), fc.boolean(), (list, acknowledge) => {
        const defects = new Set(list);
        const { draft, context } = withDefects(defects);
        const result = ReadySettlement.validateForCompletion(
          draft,
          context,
          acknowledge ? allAcknowledged : noAcknowledgement,
        );
        // 確認で済む欠け（低い変動費・同一給料期間・記録漏れ）は、同意すれば欠けでない
        const blocking = list.filter(
          (d) =>
            !(acknowledge && (d === "lowVariable" || d === "samePayPeriod" || d === "unrecorded")),
        );
        expect(result.isOk()).toBe(blocking.length === 0);
      }),
    );
  });

  it("失敗は最初の 1 つで止めず、すべてを返す。記録漏れの確認は、ほかが揃ったときだけ判定する", () => {
    const { draft, context } = withDefects(
      new Set(ALL_DEFECTS.filter((d) => d !== "unconfirmed" && d !== "balancesMissing")),
    );
    expect(
      errorTypes(ReadySettlement.validateForCompletion(draft, context, noAcknowledgement)),
    ).toEqual([
      "SalaryMissing",
      "BalancesStale",
      "BalancesCardsChanged",
      "LowVariableNotAcknowledged",
      "SamePayPeriodNotAcknowledged",
    ]);
    const unrecorded = withDefects(new Set(["unrecorded"]));
    const result = ReadySettlement.validateForCompletion(
      unrecorded.draft,
      unrecorded.context,
      noAcknowledgement,
    );
    expect(result).toEqual(
      Result.err([{ type: "UnrecordedNotAcknowledged", unrecordedAmount: 8_000 }]),
    );
  });

  it("未確定の行は名前つきで、残高が無ければ BalancesMissing を返す", () => {
    const { draft, context } = withDefects(new Set(["unconfirmed", "balancesMissing"]));
    expect(ReadySettlement.validateForCompletion(draft, context, allAcknowledged)).toEqual(
      Result.err([{ type: "CostLineUnconfirmed", name: "電気代" }, { type: "BalancesMissing" }]),
    );
  });

  it("低い変動費の確認は、警告の中身も返す", () => {
    const { draft, context } = withDefects(new Set(["lowVariable"]));
    expect(ReadySettlement.validateForCompletion(draft, context, noAcknowledgement)).toEqual(
      Result.err([
        {
          type: "LowVariableNotAcknowledged",
          warnings: [{ recurringCostId: 7, name: "電気代", amount: 0, previous: 6_000 }],
        },
      ]),
    );
  });

  it("下書きか支出合計が別のサイクルのものなら、CycleMismatch だけを返す", () => {
    const { draft, context } = withDefects(new Set(["salary"]));
    expect(
      ReadySettlement.validateForCompletion(
        { ...draft, cycleId: otherCycleId },
        context,
        allAcknowledged,
      ),
    ).toEqual(Result.err([{ type: "CycleMismatch" }]));
    expect(
      ReadySettlement.validateForCompletion(
        draft,
        { ...context, current: { ...context.current, cycleId: otherCycleId } },
        allAcknowledged,
      ),
    ).toEqual(Result.err([{ type: "CycleMismatch" }]));
  });

  it("カードの組は並び順を問わず、数や ID が違えば BalancesCardsChanged", () => {
    const s: Scenario = {
      ...example1,
      balances: { ...example1.balances, cards: [10_000, 30_000] },
    };
    const check = (active: readonly CardId[]) =>
      errorTypes(
        ReadySettlement.validateForCompletion(
          draftOf(s),
          { ...contextOf(s), activeCards: active },
          allAcknowledged,
        ),
      );
    expect(check([cardId(2), cardId(1)])).toEqual([]);
    const draft = draftOf(s);
    const written = draft.balances?.balances;
    if (written === undefined) {
      throw new Error("残高を写した下書き");
    }
    const reversed = Balances.of({ ...written, cards: written.cards.toReversed() }).unwrap();
    expect(
      errorTypes(
        ReadySettlement.validateForCompletion(
          { ...draft, balances: { balances: reversed, atChangeCount: 3, unreflectedCosts: [] } },
          { ...contextOf(s), activeCards: [cardId(1), cardId(2)] },
          allAcknowledged,
        ),
      ),
    ).toEqual([]);
    expect(check([cardId(1)])).toEqual(["BalancesCardsChanged"]);
    expect(check([cardId(1), cardId(3)])).toEqual(["BalancesCardsChanged"]);
    expect(check([cardId(1), cardId(2), cardId(3)])).toEqual(["BalancesCardsChanged"]);
  });

  it("行の合計か、行から求めた額が上限を超えたら CostTotalOutOfRange", () => {
    const over = (lines: readonly CostLine[], extra: Partial<Scenario> = {}) =>
      errorTypes(
        ReadySettlement.validateForCompletion(
          draftOf({ ...example1, ...extra, lines }),
          contextOf({ ...example1, ...extra, lines }),
          allAcknowledged,
        ),
      );
    expect(over([adhoc(L), adhoc(1)])).toEqual(["CostTotalOutOfRange"]);
    // 2 か月分の期間に、上限ちょうどの毎月の項目が 2 回来る
    expect(over([fixed(1, 1, L)], { lastSettledOn: date(2026, 10, 28) })).toEqual([
      "CostTotalOutOfRange",
    ]);
    // 未引き落とし（12/29〜1/24）に上限ちょうどの項目が来て、期間中にも来る
    expect(over([fixed(1, 5, L)])).toEqual([]);
    expect(over([fixed(1, 5, L), fixed(2, 6, 1)])).toEqual(["CostTotalOutOfRange"]);
    // 年払いの積立残高が上限を超える
    const annualLine: ConfirmedCostLine = {
      state: "confirmed",
      source: {
        id: costId(9),
        kind: "annual_reserve",
        costGroup: "subscription",
        chargeDay: DayOfMonth.of(1).unwrap(),
        chargeAmount: Yen.input.positive(12_000).unwrap(),
        schedule: ReserveSchedule.of({
          intervalMonths: IntervalMonths.of(12).unwrap(),
          renewalMonth: Month.of(6).unwrap(),
          renewalYear: null,
        }).unwrap(),
      },
      name: text("年払い"),
      amount: yen(L),
      edited: true,
    };
    expect(
      over([annualLine], {
        history: new Map([[costId(9), [{ settledOn: date(2026, 11, 28), amount: yen(1) }]]]),
      }),
    ).toEqual(["CostTotalOutOfRange"]);
  });

  it("Issue #196 例2：総スイープ額がそろう（請求額が同じ・400円高い・余裕0円）", () => {
    const biMonthlyLine: ConfirmedCostLine = {
      state: "confirmed",
      source: {
        id: costId(1),
        kind: "annual_reserve",
        costGroup: "living",
        chargeDay: DayOfMonth.of(20).unwrap(),
        chargeAmount: Yen.input.positive(8_000).unwrap(),
        schedule: ReserveSchedule.of({
          intervalMonths: IntervalMonths.of(2).unwrap(),
          renewalMonth: Month.of(1).unwrap(),
          renewalYear: null,
        }).unwrap(),
      },
      name: text("定期配送"),
      amount: yen(4_000),
      edited: false,
    };
    const monthlyFixed = fixed(2, 26, 142_000);
    const lines = [biMonthlyLine, monthlyFixed];
    const base = {
      salary: 250_000,
      lines,
      expenseTotal: 50_000,
      current: boxes(50_000),
      next: boxes(50_000),
      rule: savingsOnly,
    };

    // 使い始めのメイン口座の余裕 100,000円（デビット 50,000円、正味残高 150,000円）
    // 2027-01-28（請求あり）：請求額 8,000円 → 残高は 150,000 + 250,000 - 142,000 - 8,000 - 50,000 = 200,000（メイン 150,000・デビット 50,000）
    const janMatched = settle({
      ...base,
      lastSettledOn: date(2026, 12, 28),
      today: date(2027, 1, 28),
      opening: 150_000,
      previousOutflow: 0,
      balances: { main: 200_000, debit: 0, cards: [0] },
      history: new Map(),
    });
    expect([janMatched.totalSweep, janMatched.unrecordedAmount]).toEqual([54_000, 0]);

    // 2027-02-28（請求なし）：前回 54,000円スイープ後、正味残高 146,000円
    // 146,000 + 250,000 - 142,000 - 0 - 50,000 = 204,000
    const febMatched = settle({
      ...base,
      lastSettledOn: date(2027, 1, 28),
      today: date(2027, 2, 28),
      opening: 200_000,
      previousOutflow: 54_000,
      balances: { main: 204_000, debit: 0, cards: [0] },
      history: new Map([[costId(1), [{ settledOn: date(2027, 1, 28), amount: yen(4_000) }]]]),
    });
    expect([febMatched.totalSweep, febMatched.unrecordedAmount]).toEqual([54_000, 0]);

    // 請求額 8,400円（登録 8,000円より 400円多い）
    const janOver = settle({
      ...base,
      lastSettledOn: date(2026, 12, 28),
      today: date(2027, 1, 28),
      opening: 150_000,
      previousOutflow: 0,
      balances: { main: 199_600, debit: 0, cards: [0] },
      history: new Map(),
    });
    expect([janOver.totalSweep, janOver.unrecordedAmount]).toEqual([53_600, 400]);

    const febAfterOver = settle({
      ...base,
      lastSettledOn: date(2027, 1, 28),
      today: date(2027, 2, 28),
      opening: 199_600,
      previousOutflow: 53_600,
      balances: { main: 204_000, debit: 0, cards: [0] },
      history: new Map([[costId(1), [{ settledOn: date(2027, 1, 28), amount: yen(4_000) }]]]),
    });
    expect([febAfterOver.totalSweep, febAfterOver.unrecordedAmount]).toEqual([54_000, 0]);

    // 使い始めの余裕 0円（メイン 0円・デビット 50,000円、正味残高 50,000円）
    // 1 回目（2027-01-28）：メイン 100,000・デビット 0、積立残高 4,000、来月枠 50,000 → 総スイープ額 46,000
    const janNoBuffer = settle({
      ...base,
      lastSettledOn: date(2026, 12, 28),
      today: date(2027, 1, 28),
      opening: 50_000,
      previousOutflow: 0,
      balances: { main: 100_000, debit: 0, cards: [0] },
      history: new Map(),
    });
    expect([janNoBuffer.totalSweep, janNoBuffer.unrecordedAmount]).toEqual([46_000, 0]);

    // 2 回目（2027-02-28）：前回スイープ 46,000、メイン残り 4,000＋デビット 50,000 → 112,000
    const febNoBuffer = settle({
      ...base,
      lastSettledOn: date(2027, 1, 28),
      today: date(2027, 2, 28),
      opening: 100_000,
      previousOutflow: 46_000,
      balances: { main: 112_000, debit: 0, cards: [0] },
      history: new Map([[costId(1), [{ settledOn: date(2027, 1, 28), amount: yen(4_000) }]]]),
    });
    expect([febNoBuffer.totalSweep, febNoBuffer.unrecordedAmount]).toEqual([54_000, 0]);
  });

  it("今のサイクルか次のサイクルの枠の合計が上限を超えたら VariableBudgetOutOfRange", () => {
    const big: readonly CycleBudgetBox[] = [...boxes(L), ...boxes(1)];
    const check = (s: Scenario) =>
      errorTypes(ReadySettlement.validateForCompletion(draftOf(s), contextOf(s), allAcknowledged));
    expect(check({ ...example1, current: big })).toEqual(["VariableBudgetOutOfRange"]);
    expect(check({ ...example1, next: big })).toEqual(["VariableBudgetOutOfRange"]);
  });

  it("暦の上限で次の給料日が無ければ、未引き落としは今日の翌日から暦の上限まで", () => {
    const s: Scenario = {
      ...example1,
      lastSettledOn: date(9999, 11, 28),
      today: date(9999, 12, 28),
      lines: [fixed(1, 30, 1_000)],
    };
    const r = ready(s);
    expect([r.chargedCostTotal, r.pendingCostTotal]).toEqual([1_000, 1_000]);
  });

  it("検証を通った値は、検証済みとして作られ、精算日と配分ルールを持つ", () => {
    const r = ready(example1);
    expect([
      r.isValidated,
      r.settledOn,
      r.rule,
      r.currentVariableBudget,
      r.nextVariableBudget,
    ]).toEqual([true, date(2026, 12, 28), ratio30, 50_000, 50_000]);
    expect(r.costLines).toEqual(example1.lines);
  });
});

describe("restoreDerivedTotals（保存しない表示項目の復元）", () => {
  it("確定結果の保存列から残る額・減らした額・貯金口座との差し引きを復元できる", () => {
    fc.assert(
      fc.property(arbScenario, (scenario) => {
        const input = ready(scenario);
        const {
          netBalance,
          unreflectedCostTotal,
          fromSavingsTotal,
          flowSweep,
          debitRefill,
          totalSweep,
          mainRemaining,
          sweepReduction,
          savingsNet,
          allocation,
        } = computeSettlement(input);
        expect(
          restoreDerivedTotals({
            balances: input.balances,
            netBalance,
            flowSweep,
            debitRefill,
            totalSweep,
            fromSavingsTotal,
            allocation,
          }),
        ).toEqual(Result.ok({ unreflectedCostTotal, mainRemaining, sweepReduction, savingsNet }));
      }),
    );
  });

  it("メイン口座残高・出入り・デビット補充・総スイープ・貯金から出した額から残る額と差し引きを求め直す", () => {
    expect(
      restoreDerivedTotals({
        balances: balancesOf({ main: 200_000, debit: 2_000, cards: [80_000] }),
        netBalance: Yen.of(112_000).unwrap(),
        flowSweep: Yen.of(52_000).unwrap(),
        debitRefill: Yen.of(48_000).unwrap(),
        totalSweep: Yen.of(22_000).unwrap(),
        fromSavingsTotal: yen(10_000),
        allocation: {
          kind: "surplus",
          extraRepayment: Yen.nonNegative(0).unwrap(),
          savings: Yen.nonNegative(22_000).unwrap(),
        },
      }),
    ).toEqual(
      Result.ok({
        unreflectedCostTotal: 10_000,
        mainRemaining: 140_000,
        sweepReduction: 30_000,
        savingsNet: 12_000,
      }),
    );
    expect(
      restoreDerivedTotals({
        balances: balancesOf({ main: 70_000, debit: 15_000, cards: [140_000] }),
        netBalance: Yen.of(-55_000).unwrap(),
        flowSweep: Yen.of(-10_000).unwrap(),
        debitRefill: Yen.of(35_000).unwrap(),
        totalSweep: Yen.of(-10_000).unwrap(),
        fromSavingsTotal: yen(100_000),
        allocation: { kind: "deficit", shortfall: Yen.positive(10_000).unwrap() },
      }),
    ).toEqual(
      Result.ok({
        unreflectedCostTotal: 0,
        mainRemaining: 145_000,
        sweepReduction: 0,
        savingsNet: -110_000,
      }),
    );
  });

  it("計算結果が安全な整数の範囲を超える場合は OutOfSafeRange を返す", () => {
    const max = Yen.of(Number.MAX_SAFE_INTEGER).unwrap();
    const min = Yen.of(Number.MIN_SAFE_INTEGER).unwrap();
    const one = Yen.of(1).unwrap();
    const zero = Yen.zero;
    const balances = balancesOf({ main: 1, debit: 0, cards: [] });
    const surplusZero = {
      kind: "surplus" as const,
      extraRepayment: zero,
      savings: zero,
    };
    expect(
      restoreDerivedTotals({
        balances,
        netBalance: min,
        flowSweep: zero,
        debitRefill: zero,
        totalSweep: zero,
        fromSavingsTotal: zero,
        allocation: surplusZero,
      }).isErr(),
    ).toBe(true);
    expect(
      restoreDerivedTotals({
        balances,
        netBalance: zero,
        flowSweep: zero,
        debitRefill: min,
        totalSweep: zero,
        fromSavingsTotal: zero,
        allocation: surplusZero,
      }).isErr(),
    ).toBe(true);
    expect(
      restoreDerivedTotals({
        balances,
        netBalance: zero,
        flowSweep: zero,
        debitRefill: max,
        totalSweep: Yen.of(3).unwrap(),
        fromSavingsTotal: zero,
        allocation: surplusZero,
      }).isErr(),
    ).toBe(true);
    expect(
      restoreDerivedTotals({
        balances,
        netBalance: zero,
        flowSweep: min,
        debitRefill: zero,
        totalSweep: one,
        fromSavingsTotal: zero,
        allocation: surplusZero,
      }).isErr(),
    ).toBe(true);
    expect(
      restoreDerivedTotals({
        balances: balancesOf({ main: 0, debit: 0, cards: [] }),
        netBalance: zero,
        flowSweep: min,
        debitRefill: max,
        totalSweep: min,
        fromSavingsTotal: yen(1),
        allocation: { kind: "deficit", shortfall: Yen.positive(1).unwrap() },
      }).isErr(),
    ).toBe(true);
  });
});
