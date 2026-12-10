import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { DayOfMonth } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import type { OpenCycle } from "../cycle/cycle";
import { type CycleId, Id, type RecurringCostId } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import type { CostLine, PreviousActuals } from "../recurring-cost/cost-line";
import { type CompletionError, ReadySettlement } from "./ready-settlement";
import type { CurrentCycleTotals, SettlementDraft } from "./settlement-draft";
import type { SweepRule } from "./sweep-rule";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const cycleId: CycleId = Id.of<"Cycle">(1).unwrap();
const electricityId: RecurringCostId = Id.of<"RecurringCost">(10).unwrap();
const rule: SweepRule = { kind: "savings_only" };

const cycle: OpenCycle = {
  status: "open",
  id: cycleId,
  startedAt: Instant.of(0).unwrap(),
  debitOpeningBalance: yen(50_000),
  variableBudget: yen(50_000),
  debitChangeCount: 4,
};
const current: CurrentCycleTotals = {
  cycleId,
  debitRecordedTotal: yen(30_000),
  topUpTotal: yen(1_000),
  externalRecordedTotal: yen(8_000),
};
const electricity = (amount: number): CostLine => ({
  state: "confirmed",
  edited: true,
  source: { id: electricityId, kind: "variable", costGroup: "living" },
  name: text("電気代"),
  amount: yen(amount),
});
const complete: SettlementDraft = {
  cycleId,
  currentStep: 6,
  salary: yen(250_000),
  extraIncome: yen(2_000),
  costLines: [
    { state: "confirmed", edited: true, source: "adhoc", name: text("家賃"), amount: yen(100_000) },
    electricity(5_000),
  ],
  debitBalance: { balance: yen(18_000), atChangeCount: 4 },
  external: { recordedTotal: yen(8_000), actual: yen(9_000) },
};
const noPrevious: PreviousActuals = new Map();

const validate = (
  draft: SettlementDraft,
  options: {
    readonly previous?: PreviousActuals;
    readonly acknowledged?: boolean;
    readonly cycle?: OpenCycle;
    readonly current?: CurrentCycleTotals;
    readonly today?: PlainDate;
    readonly samePayPeriodAcknowledged?: boolean;
  } = {},
) =>
  ReadySettlement.validateForCompletion(
    draft,
    options.cycle ?? cycle,
    options.current ?? current,
    { variableBudget: yen(40_000), rule },
    options.previous ?? noPrevious,
    {
      today: options.today ?? PlainDate.of(2026, 12, 31).unwrap(),
      payday: DayOfMonth.of(25).unwrap(),
    },
    {
      lowVariable: options.acknowledged ?? false,
      samePayPeriod: options.samePayPeriodAcknowledged ?? false,
    },
  );

const errorsOf = (draft: SettlementDraft, options: Parameters<typeof validate>[1] = {}) => {
  const r = validate(draft, options);
  return r.isErr() ? r.error : [];
};

describe("ReadySettlement.validateForCompletion（要件 §5.3-6）", () => {
  it("入力がすべて揃い、古くなっていなければ成功し、計算の入力を集める", () => {
    const r = validate(complete);
    expect(r.isOk()).toBe(true);
    const ready = r.isOk() ? r.value : null;
    expect(ready === null ? null : { ...ready, validated: ready.isValidated }).toEqual({
      salary: 250_000,
      extraIncome: 2_000,
      costTotal: 105_000,
      debitOpeningBalance: 50_000,
      topUpTotal: 1_000,
      debitRecordedTotal: 30_000,
      debitActualBalance: 18_000,
      externalActual: 9_000,
      nextVariableBudget: 40_000,
      rule,
      validated: true,
    });
  });

  it("下書きか日次入力の合計が別のサイクルのものなら、CycleMismatch だけを返す", () => {
    const otherCycleId: CycleId = Id.of<"Cycle">(2).unwrap();
    // 変更回数と外部払いの合計が一致していても、サイクルが違えば通さない
    expect(errorsOf(complete, { cycle: { ...cycle, id: otherCycleId } })).toEqual([
      { type: "CycleMismatch" },
    ]);
    expect(errorsOf({ ...complete, cycleId: otherCycleId })).toEqual([{ type: "CycleMismatch" }]);
    expect(errorsOf(complete, { current: { ...current, cycleId: otherCycleId } })).toEqual([
      { type: "CycleMismatch" },
    ]);
    // 未入力があっても、サイクルの食い違いだけを返す
    expect(errorsOf({ ...complete, cycleId: otherCycleId, salary: null })).toEqual([
      { type: "CycleMismatch" },
    ]);
  });

  it("給料が未入力なら SalaryMissing", () => {
    expect(errorsOf({ ...complete, salary: null })).toEqual([{ type: "SalaryMissing" }]);
  });

  it("未確定の行ごとに CostLineUnconfirmed", () => {
    const unconfirmed = (name: string): CostLine => ({
      state: "unconfirmed",
      source: { id: electricityId, kind: "variable", costGroup: "living" },
      name: text(name),
    });
    expect(
      errorsOf({
        ...complete,
        costLines: [
          unconfirmed("電気代"),
          complete.costLines[0] ?? electricity(0),
          unconfirmed("ガス代"),
        ],
      }),
    ).toEqual([
      { type: "CostLineUnconfirmed", name: "電気代" },
      { type: "CostLineUnconfirmed", name: "ガス代" },
    ]);
  });

  it("確定した行の合計が合計の上限（1兆円）を超えるなら CostTotalOutOfRange、ちょうど上限なら通る", () => {
    const limit = Yen.totalLimit;
    expect(errorsOf({ ...complete, costLines: [electricity(limit), electricity(1)] })).toEqual([
      { type: "CostTotalOutOfRange" },
    ]);
    expect(errorsOf({ ...complete, costLines: [electricity(limit - 1), electricity(1)] })).toEqual(
      [],
    );
  });

  it("実残高が未入力なら DebitBalanceMissing、入力後に変更回数が変わっていれば DebitBalanceStale（schema §4.4）", () => {
    expect(errorsOf({ ...complete, debitBalance: null })).toEqual([
      { type: "DebitBalanceMissing" },
    ]);
    expect(
      errorsOf({ ...complete, debitBalance: { balance: yen(18_000), atChangeCount: 3 } }),
    ).toEqual([{ type: "DebitBalanceStale" }]);
  });

  it("外部払いが未確認なら ExternalMissing、確認後に合計が変わっていれば ExternalTotalChanged（schema §5.1）", () => {
    expect(errorsOf({ ...complete, external: null })).toEqual([{ type: "ExternalMissing" }]);
    expect(
      errorsOf({ ...complete, external: { recordedTotal: yen(7_500), actual: yen(9_000) } }),
    ).toEqual([{ type: "ExternalTotalChanged", latest: 8_000 }]);
  });

  it("低い変動費は、確認がなければ LowVariableNotAcknowledged、確認があれば通る（要件 §5.3-2）", () => {
    const previous: PreviousActuals = new Map([[electricityId, yen(12_000)]]);
    const draft = { ...complete, costLines: [electricity(5_000)] };
    expect(errorsOf(draft, { previous })).toEqual([
      {
        type: "LowVariableNotAcknowledged",
        warnings: [{ recurringCostId: 10, name: "電気代", amount: 5_000, previous: 12_000 }],
      },
    ]);
    expect(validate(draft, { previous, acknowledged: true }).isOk()).toBe(true);
  });

  it("確定できない理由は、最初の 1 つで止めずにすべて返す（domain-design §9）", () => {
    const previous: PreviousActuals = new Map([[electricityId, yen(12_000)]]);
    const draft: SettlementDraft = {
      ...complete,
      salary: null,
      costLines: [
        electricity(0),
        {
          state: "unconfirmed",
          source: { id: electricityId, kind: "variable", costGroup: "living" },
          name: text("ガス代"),
        },
      ],
      debitBalance: null,
      external: null,
    };
    const types = errorsOf(draft, { previous }).map((e) => e.type);
    expect(types).toEqual<readonly CompletionError["type"][]>([
      "SalaryMissing",
      "CostLineUnconfirmed",
      "DebitBalanceMissing",
      "ExternalMissing",
      "LowVariableNotAcknowledged",
    ]);
  });

  it("どれか 1 つでも欠ければ必ず失敗し、すべて揃えば必ず成功する", () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (s, c, d, e, stale) => {
          const draft: SettlementDraft = {
            ...complete,
            salary: s ? complete.salary : null,
            costLines: c
              ? complete.costLines
              : [
                  {
                    state: "unconfirmed",
                    source: { id: electricityId, kind: "variable", costGroup: "living" },
                    name: text("電気代"),
                  },
                ],
            debitBalance: d ? { balance: yen(18_000), atChangeCount: stale ? 3 : 4 } : null,
            external: e ? complete.external : null,
          };
          expect(validate(draft).isOk()).toBe(s && c && d && e && !stale);
        },
      ),
    );
  });
});

describe("ReadySettlement は検証でしか作れない（domain-design §3.5）", () => {
  it("同じ形のオブジェクトリテラルは代入できない（tsc --noEmit で確かめる）", () => {
    const lookalike = {
      salary: yen(1),
      extraIncome: yen(0),
      costTotal: yen(0),
      debitOpeningBalance: yen(0),
      topUpTotal: yen(0),
      debitRecordedTotal: yen(0),
      debitActualBalance: yen(0),
      externalActual: yen(0),
      nextVariableBudget: yen(0),
      rule,
      isValidated: true,
    };
    // @ts-expect-error #validated を持たないので、構造が同じでも代入できない
    const ready: ReadySettlement = lookalike;
    expect(ready.isValidated).toBe(true);
  });
});

describe("同一給料期間の確認", () => {
  it("サイクル開始日の後、当日を含む給料日がなければ明示同意を要求", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 31 }), fc.boolean(), (day, acknowledged) => {
        const result = errorsOf(complete, {
          today: PlainDate.of(1970, 1, day).unwrap(),
          samePayPeriodAcknowledged: acknowledged,
        });
        expect(result).toEqual(
          day < 25 && !acknowledged ? [{ type: "SamePayPeriodNotAcknowledged" }] : [],
        );
      }),
    );
    expect(
      errorsOf(complete, {
        today: PlainDate.of(1970, 1, 24).unwrap(),
        samePayPeriodAcknowledged: false,
      }),
    ).toEqual([{ type: "SamePayPeriodNotAcknowledged" }]);
    expect(
      errorsOf(complete, {
        today: PlainDate.of(1970, 1, 25).unwrap(),
        samePayPeriodAcknowledged: false,
      }),
    ).toEqual([]);
    expect(
      errorsOf(complete, {
        today: PlainDate.of(1970, 1, 24).unwrap(),
        samePayPeriodAcknowledged: true,
      }),
    ).toEqual([]);
  });
});
