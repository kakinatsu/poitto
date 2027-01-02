import { DateRange } from "../calendar/date-range";
import { PlainDate } from "../calendar/plain-date";
import { isWeekday } from "../calendar/weekday";
import type { OpenCycle } from "../cycle/cycle";
import type { BudgetBoxId } from "../ids";
import { type BoundedYen, type LinearYen, Yen } from "../money/yen";
import type { CycleBudgetBox } from "./budget-box";
import { type CarryOver, carryOver } from "./carry-over";
import { weekAllowance, weekAllowanceChange } from "./week-allowance";

/**
 * 今のサイクルで集計した合計。サイクルの境目で 0 から数え直す。
 * 1兆円以下であることは、サイクルの合計の上限で保証する（要件 §6 合計の上限）。
 */
export type CycleTotal = BoundedYen;

/**
 * 発生日（暦日）で集計した合計。暦週はサイクルの境目をまたぐ。暦週の合計の上限の判定にだけ使う。
 * 上限の値が同じなので型は BoundedYen を共有し、名前で集計の契約を分ける（domain-design §3.6）。
 */
export type CalendarTotal = BoundedYen;

/** 枠ごとの、今のサイクルの支出合計。どれも今のサイクルの支出を、発生日で絞って集計する */
export type BoxUsage = {
  readonly cycleTotal: CycleTotal;
  readonly todayTotal: CycleTotal;
  readonly sinceWeekStartTotal: CycleTotal;
  /** 発生日ごとの合計。支出がない日は無い */
  readonly byDate: ReadonlyMap<PlainDate, CycleTotal>;
};

/** 平日型の枠の、今日の超過の引き先と額 */
export type OverflowToday = { readonly budgetBoxId: BudgetBoxId; readonly amount: BoundedYen };

export type DashboardInput = {
  readonly today: PlainDate;
  readonly cycle: OpenCycle;
  readonly cycleStart: PlainDate;
  readonly settlementTargetDate: PlainDate;
  readonly usage: ReadonlyMap<BudgetBoxId, BoxUsage>;
};

export type BoxView =
  | {
      readonly kind: "weekday";
      readonly budgetBoxId: BudgetBoxId;
      readonly dailyAmount: BoundedYen;
      readonly cycleAmount: BoundedYen;
      readonly today:
        | { readonly kind: "weekday"; readonly remaining: BoundedYen }
        | { readonly kind: "not_weekday" };
      /** 貯めた分。今日の分の余りは、翌日に入る */
      readonly carriedOver: BoundedYen;
      /** 今日の支出のうち、ほかの枠から引いた額。無ければ null */
      readonly overflowToday: OverflowToday | null;
    }
  | {
      readonly kind: "period";
      readonly budgetBoxId: BudgetBoxId;
      readonly cycleAmount: BoundedYen;
      readonly weekAllowance: Yen;
      /** 先週までの余り・超過による今週の枠の増減。目安日を過ぎた週は null */
      readonly weekAllowanceChange: Yen | null;
      readonly weekRemaining: Yen;
      readonly cycleRemaining: Yen;
      /** サイクルの残りのうち、平日型の枠の超過で引いた額 */
      readonly overflowReceived: BoundedYen;
      /** 1日の目安。精算目安日の当日からは null */
      readonly dailyGuide: Yen | null;
    };

export type DashboardView = {
  /** cycle.boxes と同じ順 */
  readonly boxes: readonly BoxView[];
  /** 目安日の当日か、過ぎた（要件 §6 精算時期） */
  readonly settlementDue: boolean;
};

const NO_USAGE: BoxUsage = {
  cycleTotal: Yen.zero,
  todayTotal: Yen.zero,
  sinceWeekStartTotal: Yen.zero,
  byDate: new Map(),
};

type Overflow = {
  readonly beforeWeek: BoundedYen;
  readonly sinceWeekStart: BoundedYen;
  readonly today: BoundedYen;
};

const NO_OVERFLOW: Overflow = {
  beforeWeek: Yen.zero,
  sinceWeekStart: Yen.zero,
  today: Yen.zero,
};

/**
 * ダッシュボードの値（要件 §5.1・§6 予算の枠とダッシュボード、domain-design §3.6）。
 * 平日型の枠の超過は、最初の期間型の枠から引く。余りをほかの枠へ足すことはしない。
 * 入力は合計の上限以下なので、計算は失敗しない（domain-design §1.2）。
 */
export const buildDashboard = (input: DashboardInput): DashboardView => {
  // 週初め：今週の月曜日。サイクルの開始日が今週の途中なら、サイクルの開始日（要件 §6）
  const weekStart = PlainDate.later(PlainDate.weekStart(input.today), input.cycleStart);
  const dates: Dates = {
    today: input.today,
    cycleStart: input.cycleStart,
    weekStart,
    target: input.settlementTargetDate,
  };
  const pastDays = DateRange.days(DateRange.fromUntil(input.cycleStart, input.today));
  const usageOf = (box: CycleBudgetBox): BoxUsage => input.usage.get(box.budgetBoxId) ?? NO_USAGE;
  const carryOverOf = (box: WeekdayBox): CarryOver =>
    carryOver({
      dailyAmount: box.dailyAmount,
      pastDays,
      today: input.today,
      weekStart,
      spentByDate: usageOf(box).byDate,
    });

  const receiver = input.cycle.boxes.find((box) => box.kind === "period")?.budgetBoxId ?? null;
  const overflow = input.cycle.boxes
    .filter((box) => box.kind === "weekday")
    .map(carryOverOf)
    .reduce(addOverflow, NO_OVERFLOW);
  const viewOf = (box: CycleBudgetBox): BoxView => {
    switch (box.kind) {
      case "weekday":
        return weekdayView(box, carryOverOf(box), receiver, input.today);
      case "period":
        return periodView(
          box,
          usageOf(box),
          box.budgetBoxId === receiver ? overflow : NO_OVERFLOW,
          dates,
        );
    }
  };
  return {
    boxes: input.cycle.boxes.map(viewOf),
    settlementDue: input.today >= input.settlementTargetDate,
  };
};

type WeekdayBox = Extract<CycleBudgetBox, { kind: "weekday" }>;
type PeriodBox = Extract<CycleBudgetBox, { kind: "period" }>;

type Dates = {
  readonly today: PlainDate;
  readonly cycleStart: PlainDate;
  readonly weekStart: PlainDate;
  readonly target: PlainDate;
};

const addOverflow = (total: Overflow, carried: CarryOver): Overflow => ({
  beforeWeek: Yen.addCapped(total.beforeWeek, carried.overflowBeforeWeek),
  sinceWeekStart: Yen.addCapped(total.sinceWeekStart, carried.overflowSinceWeekStart),
  today: Yen.addCapped(total.today, carried.today.overflow),
});

const weekdayView = (
  box: WeekdayBox,
  carried: CarryOver,
  receiver: BudgetBoxId | null,
  today: PlainDate,
): BoxView => ({
  kind: "weekday",
  budgetBoxId: box.budgetBoxId,
  dailyAmount: box.dailyAmount,
  cycleAmount: box.cycleAmount,
  today: isWeekday(today)
    ? { kind: "weekday", remaining: carried.today.left }
    : { kind: "not_weekday" },
  carriedOver: carried.today.carriedOver,
  overflowToday:
    receiver === null || carried.today.overflow === 0
      ? null
      : { budgetBoxId: receiver, amount: carried.today.overflow },
});

// 平日型の超過は、超過が出た日のこの枠の支出とみなして引く
const periodView = (box: PeriodBox, usage: BoxUsage, overflow: Overflow, dates: Dates): BoxView => {
  // 週初めのサイクルの残り ＝ 枠のサイクルの額 − 週初めより前の支出合計。
  // 週初めより前の支出合計は「サイクル全体 − 週初め以降」なので、今週に使った額で今週の枠は変わらない
  const remainingAtWeekStart = Yen.linear(
    [box.cycleAmount, usage.sinceWeekStartTotal],
    [usage.cycleTotal, overflow.beforeWeek],
  );
  const allowance = weekAllowance(remainingAtWeekStart, dates.weekStart, dates.target);
  // 今朝のサイクルの残り。今日の支出と超過を戻すので、今日使った額で 1日の目安は変わらない
  const remainingThisMorning = Yen.linear(
    [box.cycleAmount, usage.todayTotal, overflow.today],
    [usage.cycleTotal, overflow.beforeWeek, overflow.sinceWeekStart],
  );
  return {
    kind: "period",
    budgetBoxId: box.budgetBoxId,
    cycleAmount: box.cycleAmount,
    weekAllowance: allowance,
    weekAllowanceChange: weekAllowanceChange(allowance, box.cycleAmount, dates),
    // 今週の残り ＝ 今週の枠 − 今週のその枠の支出合計 − 今週の超過
    weekRemaining: Yen.combine([allowance], [usage.sinceWeekStartTotal, overflow.sinceWeekStart]),
    // 枠のサイクルの残り ＝ 枠のサイクルの額 − 当サイクルのその枠の支出合計 − 超過の合計
    cycleRemaining: Yen.linear(
      [box.cycleAmount],
      [usage.cycleTotal, overflow.beforeWeek, overflow.sinceWeekStart],
    ),
    overflowReceived: Yen.addCapped(overflow.beforeWeek, overflow.sinceWeekStart),
    dailyGuide: dailyGuide(remainingThisMorning, dates),
  };
};

/** 1日の目安 ＝ 今朝のサイクルの残り ÷ 今日から精算目安日の前日までの日数。残りがマイナスなら 0 円 */
const dailyGuide = (remainingThisMorning: LinearYen, dates: Dates): LinearYen | null => {
  const daysLeft = PlainDate.daysUntil(dates.today, dates.target);
  switch (daysLeft.kind) {
    case "reached":
      return null;
    case "ahead":
      return Yen.floorPerDay(Yen.max<LinearYen>(remainingThisMorning, Yen.zero), daysLeft.days);
  }
};
