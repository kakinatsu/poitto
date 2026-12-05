import { Result } from "better-result";

declare const instantBrand: unique symbol;

/**
 * 時刻。UNIX エポックからのミリ秒（整数）（coding-guide §4.1）。
 * JST の日付にしたときに PlainDate の範囲（1900-01-01〜9999-12-31）に入る時刻だけを表す。
 */
export type Instant = number & { readonly [instantBrand]: true };

export type InstantError =
  | { readonly type: "NotSafeInteger"; readonly value: number }
  | { readonly type: "OutOfRange"; readonly value: number };

/** 1900-01-01T00:00:00.000+09:00（テストで Date.UTC と照合する） */
const MIN_MS = -2_209_021_200_000;
/** 9999-12-31T23:59:59.999+09:00（テストで Date.UTC と照合する） */
const MAX_MS = 253_402_268_399_999;

export const Instant = {
  min: MIN_MS,
  max: MAX_MS,
  of: (ms: number): Result<Instant, InstantError> => {
    if (!Number.isSafeInteger(ms)) {
      return Result.err({ type: "NotSafeInteger", value: ms });
    }
    return ms >= MIN_MS && ms <= MAX_MS
      ? Result.ok((ms + 0) as Instant)
      : Result.err({ type: "OutOfRange", value: ms });
  },
};
