import { PlainDate } from "../calendar/plain-date";
import { Yen } from "../money/yen";

/** サイクル全体のペース（要件 §5.1、domain-design §3.6） */
export type Pace =
  | { readonly kind: "on_track"; readonly daysLeft: number; readonly perDay: Yen }
  /** 目安日の当日か、過ぎた。残り日数は 1 として計算し、「精算時期です」と表示する */
  | { readonly kind: "settlement_due"; readonly perDay: Yen };

/**
 * 1 日あたり目安額 ＝ floor(実質あと使える額 ÷ 次回精算目安日までの残り日数)（要件 §6）。
 * 残り日数は「目安日 − 今日」で、今日は含めない（domain-design §9）。
 */
export const pace = (spendable: Yen, today: PlainDate, target: PlainDate): Pace => {
  const until = PlainDate.daysUntil(today, target);
  switch (until.kind) {
    case "ahead":
      return {
        kind: "on_track",
        daysLeft: until.days,
        perDay: Yen.floorDivByDays(spendable, until.days),
      };
    case "reached":
      return { kind: "settlement_due", perDay: spendable };
  }
};
