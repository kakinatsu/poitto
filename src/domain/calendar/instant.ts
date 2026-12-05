import { Result } from "better-result";

declare const instantBrand: unique symbol;

/** 時刻。UNIX エポックからのミリ秒（整数）（coding-guide §4.1） */
export type Instant = number & { readonly [instantBrand]: true };

export type InstantError = { readonly type: "NotSafeInteger"; readonly value: number };

export const Instant = {
  of: (ms: number): Result<Instant, InstantError> =>
    Number.isSafeInteger(ms)
      ? Result.ok((ms + 0) as Instant)
      : Result.err({ type: "NotSafeInteger", value: ms }),
};
