import { Result } from "better-result";
import type { PlainDate } from "../calendar/plain-date";

export type OccurredOnError = {
  readonly type: "OccurredOnOutOfRange";
  readonly earliest: PlainDate;
  readonly latest: PlainDate;
};

/**
 * 発生日を決める（要件 §5.2、domain-design §3.2）。
 * 省略（null）なら今日。指定できるのは、今のサイクルの開始日（JST）から今日までに限る。
 * 確定済みのサイクルの期間や未来の日に記録すると、明細や 1日キャップの集計がずれるため
 */
export const resolveOccurredOn = (
  requested: PlainDate | null,
  cycleStart: PlainDate,
  today: PlainDate,
): Result<PlainDate, OccurredOnError> => {
  if (requested === null) {
    return Result.ok(today);
  }
  return requested >= cycleStart && requested <= today
    ? Result.ok(requested)
    : Result.err({ type: "OccurredOnOutOfRange", earliest: cycleStart, latest: today });
};
