import { Result } from "better-result";

declare const ratioBpBrand: unique symbol;

/** 比率（ベーシスポイント）。0〜10000 の整数で、10000 が 100%（schema §1.3） */
export type RatioBp = number & { readonly [ratioBpBrand]: true };

export type RatioBpError =
  | { readonly type: "NotInteger"; readonly value: number }
  | { readonly type: "OutOfRange"; readonly value: number };

const MAX = 10_000;

export const RatioBp = {
  max: MAX,

  of(n: number): Result<RatioBp, RatioBpError> {
    if (!Number.isInteger(n)) {
      return Result.err({ type: "NotInteger", value: n });
    }
    if (n < 0 || n > MAX) {
      return Result.err({ type: "OutOfRange", value: n });
    }
    // -0 を 0 にそろえる。Object.is で比べたときに、0 と別の値として扱われないようにするため
    return Result.ok((n + 0) as RatioBp);
  },
};
