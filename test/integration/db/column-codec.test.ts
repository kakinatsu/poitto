// DB の値をドメインの型に変換するときの、想定外の値の扱い（schema §9、coding-guide §4.6）。
// CHECK 制約があるので DB からは作れない値を、変換の関数に直接渡して確かめる
import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { failedWith, onlyRow } from "../../../src/db/client";
import {
  nonNull,
  readDate,
  readFlag,
  readInstant,
  readReserveSchedule,
  readText,
  valid,
  writeInstant,
} from "../../../src/db/column-codec";
import { readSweepRule, sweepRuleColumns } from "../../../src/db/settings-row";
import { PlainDate } from "../../../src/domain/calendar/plain-date";

describe("列の値の変換", () => {
  it("確かめに失敗したら、列の名前を添えて例外にする", () => {
    expect(valid(Result.ok(1), "x")).toBe(1);
    expect(() => valid(Result.err({ type: "Bad" }), "t.c")).toThrow(/t\.c.*Bad/);
    expect(nonNull(1, "c")).toBe(1);
    expect(() => nonNull(null, "t.c")).toThrow(/t\.c.*null/);
  });

  it("暦日は YYYY-MM-DD の実在する日付だけ", () => {
    expect(readDate("2026-12-07", "d")).toBe(PlainDate.of(2026, 12, 7).unwrap());
    expect(() => readDate("2026-12-7", "d")).toThrow(/d/);
    expect(() => readDate("2026-02-30", "d")).toThrow(/d/);
  });

  it("時刻は ISO 8601 で往復でき、読めない文字列は例外", () => {
    const at = readInstant("2026-12-07T12:34:56.789Z", "t");
    expect(writeInstant(at)).toBe("2026-12-07T12:34:56.789Z");
    expect(() => readInstant("not a date", "t")).toThrow(/t/);
  });

  it("真偽値は 0 か 1 だけ。名前は null・空白だけを拒む", () => {
    expect(readFlag(0, "f")).toBe(false);
    expect(readFlag(1, "f")).toBe(true);
    expect(() => readFlag(2, "f")).toThrow(/f/);
    expect(() => readText(null, "n")).toThrow(/n.*null/);
    expect(() => readText("  ", "n")).toThrow(/n/);
  });

  it("1 行だけ返るはずの問い合わせが 0 行や 2 行なら例外", () => {
    expect(onlyRow([1], "q")).toBe(1);
    expect(() => onlyRow([], "q")).toThrow(/0 行/);
    expect(() => onlyRow([1, 2], "q")).toThrow(/2 行/);
  });

  it("D1 の失敗は cause までたどって見分ける。Error でないものは一致しない", () => {
    const wrapped = new Error("Failed query", { cause: new Error("UNIQUE constraint failed: x") });
    expect(failedWith(wrapped, "UNIQUE")).toBe(true);
    expect(failedWith(new Error("other"), "UNIQUE")).toBe(false);
    expect(failedWith("UNIQUE", "UNIQUE")).toBe(false);
  });

  it("readReserveSchedule は間隔・月・年と約数の整合を確かめる", () => {
    const annual = readReserveSchedule(
      { intervalMonths: 12, renewalMonth: 11, renewalYear: null },
      "recurring_costs",
    );
    expect([annual.intervalMonths, annual.renewalMonth, annual.renewalYear]).toEqual([
      12,
      11,
      null,
    ]);
    const fiveYear = readReserveSchedule(
      { intervalMonths: 60, renewalMonth: 1, renewalYear: 2027 },
      "recurring_costs",
    );
    expect([fiveYear.intervalMonths, fiveYear.renewalMonth, fiveYear.renewalYear]).toEqual([
      60, 1, 2027,
    ]);
    expect(() =>
      readReserveSchedule(
        { intervalMonths: 1, renewalMonth: 1, renewalYear: null },
        "recurring_costs",
      ),
    ).toThrow(/recurring_costs\.interval_months/);
    expect(() =>
      readReserveSchedule(
        { intervalMonths: 12, renewalMonth: null, renewalYear: null },
        "recurring_costs",
      ),
    ).toThrow(/recurring_costs\.renewal_month/);
    expect(() =>
      readReserveSchedule(
        { intervalMonths: 5, renewalMonth: 1, renewalYear: 1899 },
        "recurring_costs",
      ),
    ).toThrow(/recurring_costs\.renewal_year/);
    expect(() =>
      readReserveSchedule(
        { intervalMonths: 2, renewalMonth: 1, renewalYear: 2027 },
        "recurring_costs",
      ),
    ).toThrow(/recurring_costs\.renewal_year/);
    expect(() =>
      readReserveSchedule(
        { intervalMonths: 5, renewalMonth: 1, renewalYear: null },
        "recurring_costs",
      ),
    ).toThrow(/recurring_costs\.renewal_year/);
  });
});

describe("readSweepRule（schema §3.1）", () => {
  const row = {
    id: 1,
    defaultSalary: 0,
    payday: 25,
    reminderOffsetDays: 3,
    pushEnabled: 0,
    shortcutDefaultCategoryId: null,
    sweepRepayLabel: "返済",
    sweepRepayFixed: null,
    sweepRepayRatioBp: null,
    budgetBoxRevision: 0,
    categoryRevision: 0,
    recurringCostRevision: 0,
    cardRevision: 0,
    updatedAt: "x",
  };

  it("配分ルールごとに、必要な列から作る", () => {
    expect(readSweepRule({ ...row, sweepRule: "savings_only" })).toEqual({ kind: "savings_only" });
    expect(readSweepRule({ ...row, sweepRule: "fixed", sweepRepayFixed: 30_000 })).toEqual({
      kind: "fixed",
      label: "返済",
      amount: 30_000,
    });
    expect(readSweepRule({ ...row, sweepRule: "ratio", sweepRepayRatioBp: 3_000 })).toEqual({
      kind: "ratio",
      label: "返済",
      ratio: 3_000,
    });
  });

  it("書くときは、配分ルールに要る列だけを埋め、ほかは NULL にする", () => {
    expect(sweepRuleColumns({ kind: "savings_only" })).toEqual({
      sweepRepayLabel: null,
      sweepRepayFixed: null,
      sweepRepayRatioBp: null,
    });
    const fixed = readSweepRule({ ...row, sweepRule: "fixed", sweepRepayFixed: 30_000 });
    expect(sweepRuleColumns(fixed)).toEqual({
      sweepRepayLabel: "返済",
      sweepRepayFixed: 30_000,
      sweepRepayRatioBp: null,
    });
    const ratio = readSweepRule({ ...row, sweepRule: "ratio", sweepRepayRatioBp: 3_000 });
    expect(sweepRuleColumns(ratio)).toEqual({
      sweepRepayLabel: "返済",
      sweepRepayFixed: null,
      sweepRepayRatioBp: 3_000,
    });
  });

  it("必要な列が NULL なら例外（比率 0 として読まない）", () => {
    expect(() => readSweepRule({ ...row, sweepRule: "fixed" })).toThrow(/sweep_repay_fixed/);
    expect(() => readSweepRule({ ...row, sweepRule: "ratio" })).toThrow(/sweep_repay_ratio_bp/);
  });
});
