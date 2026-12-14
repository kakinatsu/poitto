import fc from "fast-check";
import { expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { DayOfMonth } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import { Id } from "../ids";
import { RatioBp } from "../money/ratio-bp";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import type { ConfirmedCostLine } from "../recurring-cost/charge-period";
import { needsUnrecordedConfirmation, netBalance, previousOutflow } from "./net-balance";
import { computeSettlement, ReadySettlement } from "./net-settlement";

const y = (n: number) => Yen.bounded(n).unwrap();
const id = Id.of<"Cycle">(1).unwrap();
const cardId = Id.of<"Card">(1).unwrap();
const label = NonEmptyText.of("例").unwrap();
const date = (m: number, d: number) => PlainDate.of(2026, m, d).unwrap();
const box = (n: number) => ({
  kind: "period" as const,
  budgetBoxId: Id.of<"BudgetBox">(1).unwrap(),
  cycleAmount: y(n),
});
const fixed = (amount: number, day: number): ConfirmedCostLine => ({
  state: "confirmed",
  name: label,
  edited: false,
  amount: y(amount),
  source: {
    kind: "fixed",
    id: Id.of<"RecurringCost">(day).unwrap(),
    costGroup: "living",
    chargeDay: DayOfMonth.of(day).unwrap(),
  },
});
const balances = (main: number, debit: number, unpaid: number, cash = 0, suica = 0) => ({
  main: y(main),
  debit: y(debit),
  suica: y(suica),
  paypay: y(0),
  cash: y(cash),
  cards: [{ cardId, name: label, unpaid: y(unpaid) }],
});
const exampleInputs = (
  example: number,
): Parameters<typeof ReadySettlement.validateForCompletion> => {
  const first = example === 2;
  const deficit = example === 3;
  const last = first ? date(12, 10) : date(11, 28);
  const today = first ? date(12, 27) : date(12, 28);
  const snapshot = first
    ? balances(200000, 2000, 80000)
    : deficit
      ? balances(120000, 8000, 43000)
      : balances(140000, example === 4 ? 40000 : 15000, 40000, 3000, 2000);
  const lines = first
    ? [fixed(80000, 27), fixed(20000, 26), fixed(50000, 10)]
    : [
        fixed(80000, 27),
        fixed(70000, 26),
        ...(deficit ? [{ ...fixed(70000, 26), source: "adhoc" as const }] : []),
      ];
  return [
    {
      cycleId: id,
      salary: y(250000),
      extraIncome: y(0),
      costLines: lines,
      balances: { atChangeCount: 0, balances: snapshot },
    },
    {
      cycle: {
        id,
        startedAt: Instant.of(last * 86400000).unwrap(),
        openingNetBalance: Yen.of(first ? -10000 : deficit ? 100000 : 120000).unwrap(),
        boxes: [box(first ? 20000 : 50000)],
        expenseChangeCount: 0,
      },
      current: { cycleId: id, expenseTotal: y(first ? 18000 : deficit ? 40000 : 38000) },
      activeCards: [cardId],
      previousOutflow: y(first || deficit ? 0 : 60000),
      previous: new Map(),
      reserveHistory: new Map(),
      dates: { lastSettledOn: last, today, payday: DayOfMonth.of(25).unwrap() },
      next: {
        boxes: [box(example === 4 ? 30000 : 50000)],
        rule:
          example === 1
            ? { kind: "ratio", ratio: RatioBp.of(3000).unwrap(), label }
            : { kind: "savings_only" },
      },
    },
    { lowVariable: true, samePayPeriod: true, unrecorded: true },
  ];
};
const run = (n: number) => {
  return computeSettlement(ReadySettlement.validateForCompletion(...exampleInputs(n)).unwrap());
};
it("例1 通常月", () =>
  expect(run(1)).toMatchObject({
    netBalance: 120000,
    expectedNetBalance: 122000,
    unrecordedAmount: 2000,
    flowSweep: 60000,
    debitRefill: 35000,
    mainRequired: 40000,
    totalSweep: 60000,
    mainRemaining: 45000,
    allocation: { extraRepayment: 18000, savings: 42000 },
  }));
it("例2 初回の未払い", () =>
  expect(run(2)).toMatchObject({
    netBalance: 122000,
    chargedCostTotal: 100000,
    unrecordedAmount: 0,
    flowSweep: 52000,
    debitRefill: 48000,
    mainRequired: 130000,
    totalSweep: 22000,
    sweepReduction: 30000,
    mainRemaining: 130000,
  }));
it("例3 赤字", () =>
  expect(run(3)).toMatchObject({
    expectedNetBalance: 90000,
    unrecordedAmount: 5000,
    flowSweep: -15000,
    debitRefill: 42000,
    mainRequired: 43000,
    totalSweep: -15000,
    allocation: { shortfall: 15000 },
  }));
it("例4 余剰回収", () => {
  const r = run(4);
  expect(r.transfers).toContainEqual({ kind: "debit_return", amount: 10000 });
  expect(r.mainRemaining).toBe(140000 + 10000 - r.totalSweep);
});
it("口座間の移動とカード借入で正味残高が変わらない", () =>
  fc.assert(
    fc.property(fc.nat(100000), fc.nat(100000), (a, b) => {
      expect(netBalance(balances(a, b, 0))).toBe(netBalance(balances(a + b, 0, 0)));
      expect(netBalance(balances(a + b, 0, b))).toBe(a);
    }),
  ));
it("確認の境界", () => {
  for (const n of [-1, 0, 4999, 5000])
    expect(needsUnrecordedConfirmation(Yen.of(n).unwrap())).toBe(n < 0 || n >= 5000);
});
it("入力の欠落・変更・同意不足を検証入口で返す", () => {
  const [draft, ctx, ack] = exampleInputs(3);
  const validate = (...args: Parameters<typeof ReadySettlement.validateForCompletion>) =>
    ReadySettlement.validateForCompletion(...args).match({ ok: () => [], err: (errors) => errors });
  expect(validate(draft, ctx, { ...ack, unrecorded: false })).toEqual([
    { type: "UnrecordedNotAcknowledged", unrecordedAmount: 5000 },
  ]);
  const missing = validate({ ...draft, salary: null, balances: null }, ctx, ack);
  expect(missing).toEqual([{ type: "SalaryMissing" }, { type: "BalancesMissing" }]);
  expect(validate({ ...draft, cycleId: Id.of<"Cycle">(2).unwrap() }, ctx, ack)).toEqual([
    { type: "CycleMismatch" },
  ]);
  expect(
    validate(
      draft,
      { ...ctx, activeCards: [], cycle: { ...ctx.cycle, expenseChangeCount: 1 } },
      ack,
    ),
  ).toEqual([{ type: "BalancesStale" }, { type: "BalancesCardsChanged" }]);
  expect(
    validate(
      draft,
      { ...ctx, current: { ...ctx.current, cycleId: Id.of<"Cycle">(3).unwrap() } },
      ack,
    ),
  ).toEqual([{ type: "CycleMismatch" }]);
  expect(
    validate(
      draft,
      { ...ctx, dates: { ...ctx.dates, today: ctx.dates.lastSettledOn } },
      { ...ack, samePayPeriod: false },
    ),
  ).toEqual([{ type: "SamePayPeriodNotAcknowledged" }]);
  const source = {
    id: Id.of<"RecurringCost">(1).unwrap(),
    kind: "variable" as const,
    chargeDay: DayOfMonth.of(2).unwrap(),
    costGroup: "living" as const,
  };
  expect(
    validate({ ...draft, costLines: [{ state: "unconfirmed", source, name: label }] }, ctx, ack),
  ).toEqual([{ type: "CostLineUnconfirmed", name: label }]);
  const line = { ...fixed(1, 2), source };
  expect(
    validate(
      { ...draft, costLines: [line] },
      { ...ctx, previous: new Map([[source.id, y(100)]]) },
      { ...ack, lowVariable: false },
    ),
  ).toMatchObject([{ type: "LowVariableNotAcknowledged" }]);
  expect(
    validate({ ...draft, costLines: [{ ...line, amount: y(Yen.totalLimit) }, line] }, ctx, ack),
  ).toEqual([{ type: "CostTotalOutOfRange" }]);
});
it("見込みとの差・二つの上限・各枠の上限ちょうど", () =>
  fc.assert(
    fc.property(
      fc.oneof(fc.nat(100000), fc.constant(Yen.totalLimit)),
      fc.nat(50000),
      (expense, main) => {
        const [draft, ctx, ack] = exampleInputs(1);
        const b = balances(main, 400, 30);
        const r = computeSettlement(
          ReadySettlement.validateForCompletion(
            { ...draft, balances: { atChangeCount: 0, balances: b } },
            { ...ctx, current: { ...ctx.current, expenseTotal: y(expense) } },
            ack,
          ).unwrap(),
        );
        expect(r.unrecordedAmount).toBe(r.expectedNetBalance - r.netBalance);
        expect(r.totalSweep).toBe(Math.min(r.flowSweep, main - r.debitRefill - r.mainRequired));
      },
    ),
  ));
it("チェック済みの外への振替だけが正味残高を減らす", () =>
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 100000 }), fc.boolean(), (n, checked) => {
      const amount = Yen.positive(n).unwrap();
      const rows = [
        { kind: "savings" as const, amount, checked },
        { kind: "extra_repayment" as const, amount, checked, label },
        { kind: "savings_withdrawal" as const, amount, checked },
        { kind: "debit_return" as const, amount, checked: true },
        { kind: "debit_refill" as const, amount, checked: true },
      ];
      expect(previousOutflow(rows)).toBe(checked ? n : 0);
      expect(previousOutflow([{ kind: "savings_withdrawal", amount, checked }])).toBe(
        checked ? -n : 0,
      );
    }),
  ));
