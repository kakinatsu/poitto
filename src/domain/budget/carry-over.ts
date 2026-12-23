import type { PlainDate } from "../calendar/plain-date";
import { isWeekday } from "../calendar/weekday";
import { type BoundedYen, Yen } from "../money/yen";

/** 平日型の枠の 1 日分。その日の分・その日の支出 */
export type DayOfBox = {
  readonly date: PlainDate;
  readonly granted: BoundedYen;
  readonly spent: BoundedYen;
};

/** 平日型の枠の 1 日を締めた結果。支出は「その日の分 → 貯めた分 → 超過」の順に当てる */
export type SettledDay = {
  /** その日の分の余り。翌日に貯めた分へ入る */
  readonly left: BoundedYen;
  /** 前日までの貯めた分から、その日に使った額を引いた残り。その日の余りは含まない */
  readonly carriedOver: BoundedYen;
  /** その日の分と貯めた分で足りなかった額。ほかの枠から引く */
  readonly overflow: BoundedYen;
};

/** 平日型の枠の、サイクルの開始日から今日までの結果 */
export type CarryOver = {
  readonly today: SettledDay;
  /** 週初めより前の超過の合計 */
  readonly overflowBeforeWeek: BoundedYen;
  /** 週初めから今日までの超過の合計。今日の超過を含む */
  readonly overflowSinceWeekStart: BoundedYen;
};

/** 1 日の支出を、その日の分と、前日までの貯めた分に当てる */
export const settleDay = (carriedOver: BoundedYen, day: DayOfBox): SettledDay => {
  const beyondGranted = Yen.excess(day.spent, day.granted);
  return {
    left: Yen.excess(day.granted, day.spent),
    carriedOver: Yen.excess(carriedOver, beyondGranted),
    overflow: Yen.excess(beyondGranted, carriedOver),
  };
};

export type CarryOverInput = {
  readonly dailyAmount: BoundedYen;
  /** サイクルの開始日から今日の前日まで。古い順 */
  readonly pastDays: readonly PlainDate[];
  readonly today: PlainDate;
  /** 今日以前の日付 */
  readonly weekStart: PlainDate;
  /** 発生日ごとの支出。支出がない日は無い */
  readonly spentByDate: ReadonlyMap<PlainDate, BoundedYen>;
};

type Progress = {
  readonly carriedOver: BoundedYen;
  readonly overflowBeforeWeek: BoundedYen;
  readonly overflowSinceWeekStart: BoundedYen;
};

const START: Progress = {
  carriedOver: Yen.zero,
  overflowBeforeWeek: Yen.zero,
  overflowSinceWeekStart: Yen.zero,
};

/**
 * 平日型の枠の余りと超過を、サイクルの開始日から 1 日ずつ計算する。
 * 平日には 1日の目安額が付き、平日でない日には付かない。
 * 後の日に余りが出ても、前の日の超過は埋め戻さない。
 * 貯めた分は保存せず支出の記録から毎回求めるので、過去の支出を直しても合う。
 */
export const carryOver = (input: CarryOverInput): CarryOver => {
  const dayOf = (date: PlainDate): DayOfBox => ({
    date,
    granted: isWeekday(date) ? input.dailyAmount : Yen.zero,
    spent: input.spentByDate.get(date) ?? Yen.zero,
  });
  // 超過の合計は支出の合計以下なので、addCapped の上限には届かない（要件 §6 合計の上限）
  const addOverflow = (progress: Progress, day: DayOfBox, settled: SettledDay): Progress =>
    day.date < input.weekStart
      ? {
          ...progress,
          overflowBeforeWeek: Yen.addCapped(progress.overflowBeforeWeek, settled.overflow),
        }
      : {
          ...progress,
          overflowSinceWeekStart: Yen.addCapped(progress.overflowSinceWeekStart, settled.overflow),
        };
  const past = input.pastDays.map(dayOf).reduce<Progress>((progress, day) => {
    const settled = settleDay(progress.carriedOver, day);
    return {
      ...addOverflow(progress, day, settled),
      carriedOver: Yen.addCapped(settled.carriedOver, settled.left),
    };
  }, START);
  const day = dayOf(input.today);
  const today = settleDay(past.carriedOver, day);
  const { overflowBeforeWeek, overflowSinceWeekStart } = addOverflow(past, day, today);
  return { today, overflowBeforeWeek, overflowSinceWeekStart };
};
