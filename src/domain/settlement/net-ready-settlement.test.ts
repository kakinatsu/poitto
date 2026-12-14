import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { CycleBudgetBox } from "../budget/budget-box";
import { Instant } from "../calendar/instant";
import { DayOfMonth } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import type { OpenCycle } from "../cycle/net-cycle";
import { type BudgetBoxId, type CardId, type CycleId, Id, type RecurringCostId } from "../ids";
import { type BoundedYen, type SignedBoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import type { PreviousActuals } from "../recurring-cost/cost-line";
import type { CostLine } from "../recurring-cost/recurring-cost-line";
import type { Balances } from "./balances";
import {
  type Acknowledged,
  type CompletionContext,
  type CompletionError,
  ReadySettlement,
  type SettlementDraft,
} from "./net-ready-settlement";
import type { SweepRule } from "./sweep-rule";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const signed = (n: number): SignedBoundedYen => Yen.signedBounded(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const cycleId: CycleId = Id.of<"Cycle">(1).unwrap();
const card1: CardId = Id.of<"Card">(1).unwrap();
const card2: CardId = Id.of<"Card">(2).unwrap();
const card3: CardId = Id.of<"Card">(3).unwrap();
const electricityId: RecurringCostId = Id.of<"RecurringCost">(10).unwrap();
const lunchBoxId: BudgetBoxId = Id.of<"BudgetBox">(1).unwrap();
const otherBoxId: BudgetBoxId = Id.of<"BudgetBox">(2).unwrap();
const rule: SweepRule = { kind: "savings_only" };

const boxes: readonly CycleBudgetBox[] = [
  { kind: "weekday", budgetBoxId: lunchBoxId, dailyAmount: yen(600), cycleAmount: yen(12_000) },
  { kind: "period", budgetBoxId: otherBoxId, cycleAmount: yen(38_000) },
];

const cycle: OpenCycle = {
  status: "open",
  id: cycleId,
  startedAt: Instant.of(Date.UTC(2026, 10, 28, 3, 0)).unwrap(),
  openingNetBalance: signed(120_000),
  boxes,
  expenseChangeCount: 4,
};

const balances: Balances = {
  main: yen(140_000),
  debit: yen(15_000),
  suica: yen(2_000),
  paypay: yen(0),
  cash: yen(3_000),
  cards: [{ cardId: card1, name: text("Aカード"), unpaid: yen(40_000) }],
};

const electricity = (amount: number): CostLine => ({
  state: "confirmed",
  edited: true,
  source: {
    id: electricityId,
    kind: "variable",
    costGroup: "living",
    chargeDay: DayOfMonth.of(27).unwrap(),
  },
  name: text("電気代"),
  amount: yen(amount),
});

const completeDraft: SettlementDraft = {
  cycleId,
  currentStep: 5,
  salary: yen(250_000),
  extraIncome: yen(0),
  costLines: [
    { state: "confirmed", edited: true, source: "adhoc", name: text("臨時"), amount: yen(145_000) },
    electricity(5_000),
  ],
  balances: { balances, atChangeCount: 4 },
};

const baseContext: CompletionContext = {
  cycle,
  current: { cycleId, expenseTotal: yen(38_000) },
  activeCards: [card1],
  previousOutflow: signed(60_000),
  previous: new Map(),
  reserveHistory: new Map(),
  dates: {
    lastSettledOn: date(2026, 11, 28),
    today: date(2026, 12, 28),
    payday: DayOfMonth.of(25).unwrap(),
  },
  next: { boxes, rule },
};

const allAck: Acknowledged = { lowVariable: false, samePayPeriod: false, unrecorded: false };

const errorsOf = (
  draft: SettlementDraft,
  ctx: CompletionContext = baseContext,
  ack: Acknowledged = allAck,
): readonly CompletionError[] => {
  const r = ReadySettlement.validateForCompletion(draft, ctx, ack);
  return r.isErr() ? r.error : [];
};

describe("ReadySettlement.validateForCompletion（要件 §5.3、domain-design §3.5・§4.2）", () => {
  it("入力がすべて揃い、最新で、確認が不要なら成功し、計算の入力を集める", () => {
    const r = ReadySettlement.validateForCompletion(completeDraft, baseContext, allAck);
    expect(r.isOk()).toBe(true);
    const ready = r.unwrap();
    expect({ ...ready, validated: ready.isValidated }).toEqual({
      salary: 250_000,
      extraIncome: 0,
      costLines: completeDraft.costLines,
      costTotal: 150_000,
      expenseTotal: 38_000,
      openingNetBalance: 120_000,
      previousOutflow: 60_000,
      balances,
      currentVariableBudget: 50_000,
      nextVariableBudget: 50_000,
      charged: { from: date(2026, 11, 29), to: date(2026, 12, 28) },
      pending: { from: date(2026, 12, 29), to: date(2027, 1, 24) },
      reserveHistory: baseContext.reserveHistory,
      settledOn: date(2026, 12, 28),
      rule,
      validated: true,
    });
  });

  it("サイクルの食い違いがあるときは、他の検査を行わず CycleMismatch だけを返す", () => {
    const otherId: CycleId = Id.of<"Cycle">(2).unwrap();
    expect(errorsOf({ ...completeDraft, cycleId: otherId, salary: null })).toEqual([
      { type: "CycleMismatch" },
    ]);
    expect(
      errorsOf(completeDraft, {
        ...baseContext,
        current: { ...baseContext.current, cycleId: otherId },
      }),
    ).toEqual([{ type: "CycleMismatch" }]);
  });

  it("給料・未確定行・合計上限超過・残高未入力・陳腐化を検出する", () => {
    expect(errorsOf({ ...completeDraft, salary: null })).toEqual([{ type: "SalaryMissing" }]);

    const unconfirmed: CostLine = {
      state: "unconfirmed",
      source: {
        id: electricityId,
        kind: "variable",
        costGroup: "living",
        chargeDay: DayOfMonth.of(27).unwrap(),
      },
      name: text("電気代"),
    };
    const rentLine: CostLine = {
      state: "confirmed",
      edited: false,
      source: "adhoc",
      name: text("家賃"),
      amount: yen(80_000),
    };
    expect(errorsOf({ ...completeDraft, costLines: [rentLine, unconfirmed] })).toEqual([
      { type: "CostLineUnconfirmed", name: "電気代" },
    ]);

    const limit = Yen.totalLimit;
    expect(errorsOf({ ...completeDraft, costLines: [electricity(limit), electricity(1)] })).toEqual(
      [{ type: "CostTotalOutOfRange" }],
    );

    expect(errorsOf({ ...completeDraft, balances: null })).toEqual([{ type: "BalancesMissing" }]);
    expect(errorsOf({ ...completeDraft, balances: { balances, atChangeCount: 3 } })).toEqual([
      { type: "BalancesStale" },
    ]);
  });

  it("カードの組の検証：並び順の違いは許容し、重複・不足・余分・入れ替わりを BalancesCardsChanged で拒む", () => {
    const twoCards: Balances = {
      ...balances,
      cards: [
        { cardId: card1, name: text("A"), unpaid: yen(0) },
        { cardId: card2, name: text("B"), unpaid: yen(0) },
      ],
    };
    // 並び順違いは成功
    expect(
      ReadySettlement.validateForCompletion(
        { ...completeDraft, balances: { balances: twoCards, atChangeCount: 4 } },
        { ...baseContext, activeCards: [card2, card1] },
        { ...allAck, unrecorded: true },
      ).isOk(),
    ).toBe(true);

    // 同じカード 2 枚（長さ違い）
    const dupSameLen: Balances = {
      ...balances,
      cards: [
        { cardId: card1, name: text("A"), unpaid: yen(0) },
        { cardId: card1, name: text("A"), unpaid: yen(0) },
      ],
    };
    expect(
      errorsOf(
        { ...completeDraft, balances: { balances: dupSameLen, atChangeCount: 4 } },
        { ...baseContext, activeCards: [card1] },
      ),
    ).toEqual([{ type: "BalancesCardsChanged" }]);

    // 重複して長さが一致するケース（[1, 1] vs [1, 2]）
    expect(
      errorsOf(
        { ...completeDraft, balances: { balances: dupSameLen, atChangeCount: 4 } },
        { ...baseContext, activeCards: [card1, card2] },
      ),
    ).toEqual([{ type: "BalancesCardsChanged" }]);

    // 種類違い（[1, 3] vs [1, 2]）
    const swappedCards: Balances = {
      ...balances,
      cards: [
        { cardId: card1, name: text("A"), unpaid: yen(0) },
        { cardId: card3, name: text("C"), unpaid: yen(0) },
      ],
    };
    expect(
      errorsOf(
        { ...completeDraft, balances: { balances: swappedCards, atChangeCount: 4 } },
        { ...baseContext, activeCards: [card1, card2] },
      ),
    ).toEqual([{ type: "BalancesCardsChanged" }]);

    // 陳腐化とカード組変更が同時に起きたら両方返す
    expect(
      errorsOf(
        { ...completeDraft, balances: { balances: swappedCards, atChangeCount: 3 } },
        { ...baseContext, activeCards: [card1, card2] },
      ),
    ).toEqual([{ type: "BalancesStale" }, { type: "BalancesCardsChanged" }]);
  });

  it("確認ダイアログ 3 種（低い変動費・同一給料期間・記録漏れ）の検証", () => {
    const previous: PreviousActuals = new Map([[electricityId, yen(12_000)]]);
    // 記録漏れ 5,000 円以上になるよう支出を 35,000 にする（見込み 125,000 - 正味 120,000 = 5,000）
    const unrecordedCtx: CompletionContext = {
      ...baseContext,
      previous,
      current: { cycleId, expenseTotal: yen(35_000) },
      dates: {
        lastSettledOn: date(2026, 11, 28),
        today: date(2026, 12, 24), // 給料日 12/25 前なので同一給料期間
        payday: DayOfMonth.of(25).unwrap(),
      },
    };
    const types = errorsOf(completeDraft, unrecordedCtx, allAck).map((e) => e.type);
    expect(types).toEqual([
      "LowVariableNotAcknowledged",
      "SamePayPeriodNotAcknowledged",
      "UnrecordedNotAcknowledged",
    ]);

    // 入力（給料等）が欠けているときは、UnrecordedNotAcknowledged を出さない（domain-design §9）
    const missingTypes = errorsOf({ ...completeDraft, salary: null }, unrecordedCtx, allAck).map(
      (e) => e.type,
    );
    expect(missingTypes).toEqual([
      "SalaryMissing",
      "LowVariableNotAcknowledged",
      "SamePayPeriodNotAcknowledged",
    ]);

    // すべて同意すれば成功
    expect(
      ReadySettlement.validateForCompletion(completeDraft, unrecordedCtx, {
        lowVariable: true,
        samePayPeriod: true,
        unrecorded: true,
      }).isOk(),
    ).toBe(true);
  });

  it("9999 年 12 月の最終給料日以後でも、pending は空範囲になり失敗しない", () => {
    const r = ReadySettlement.validateForCompletion(
      completeDraft,
      {
        ...baseContext,
        dates: {
          lastSettledOn: date(9999, 12, 28),
          today: date(9999, 12, 31),
          payday: DayOfMonth.of(25).unwrap(),
        },
      },
      { lowVariable: true, samePayPeriod: true, unrecorded: true },
    );
    expect(r.isOk()).toBe(true);
    expect(r.unwrap().pending).toEqual({ from: PlainDate.max, to: PlainDate.min });
  });

  it("性質：入力・最新性・カード組・必要な確認がすべて揃えば必ず成功し、どれか 1 つでも欠ければ必ず失敗する", () => {
    const previous: PreviousActuals = new Map([[electricityId, yen(12_000)]]);
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (hasSalary, confirmedCost, hasBalances, fresh, sameCards, ackLow, ackPeriod, ackUnrec) => {
          const ctx: CompletionContext = {
            ...baseContext,
            previous,
            current: { cycleId, expenseTotal: yen(35_000) },
            activeCards: sameCards ? [card1] : [card1, card2],
            dates: {
              lastSettledOn: date(2026, 11, 28),
              today: date(2026, 12, 24),
              payday: DayOfMonth.of(25).unwrap(),
            },
          };
          const draft: SettlementDraft = {
            ...completeDraft,
            salary: hasSalary ? completeDraft.salary : null,
            costLines: confirmedCost
              ? completeDraft.costLines
              : [
                  {
                    state: "unconfirmed",
                    source: {
                      id: electricityId,
                      kind: "variable",
                      costGroup: "living",
                      chargeDay: DayOfMonth.of(27).unwrap(),
                    },
                    name: text("電気代"),
                  },
                ],
            balances: hasBalances ? { balances, atChangeCount: fresh ? 4 : 3 } : null,
          };
          const res = ReadySettlement.validateForCompletion(draft, ctx, {
            lowVariable: ackLow,
            samePayPeriod: ackPeriod,
            unrecorded: ackUnrec,
          });
          expect(res.isOk()).toBe(
            hasSalary &&
              confirmedCost &&
              hasBalances &&
              fresh &&
              sameCards &&
              ackLow &&
              ackPeriod &&
              ackUnrec,
          );
        },
      ),
    );
  });

  it("同じ形のオブジェクトリテラルは代入できない（tsc --noEmit で確かめる）", () => {
    const lookalike = {
      salary: yen(1),
      extraIncome: yen(0),
      costLines: [],
      costTotal: yen(0),
      expenseTotal: yen(0),
      openingNetBalance: signed(0),
      previousOutflow: signed(0),
      balances,
      currentVariableBudget: yen(0),
      nextVariableBudget: yen(0),
      charged: { from: PlainDate.max, to: PlainDate.min },
      pending: { from: PlainDate.max, to: PlainDate.min },
      reserveHistory: new Map(),
      settledOn: date(2026, 12, 28),
      rule,
      isValidated: true,
    };
    // @ts-expect-error #validated を持たないので、構造が同じでも代入できない
    const ready: ReadySettlement = lookalike;
    expect(ready.isValidated).toBe(true);
  });
});
