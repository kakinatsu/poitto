import { Result } from "better-result";
import { RatioBp } from "./ratio-bp";

declare const yenBrand: unique symbol;
declare const nonNegativeBrand: unique symbol;
declare const positiveBrand: unique symbol;

/** 符号付きの円。安全な整数（Number.isSafeInteger）だけを表す（coding-guide §4.1） */
export type Yen = number & { readonly [yenBrand]: true };
/** 0 以上の円 */
export type NonNegativeYen = Yen & { readonly [nonNegativeBrand]: true };
/** 1 以上の円 */
export type PositiveYen = NonNegativeYen & { readonly [positiveBrand]: true };

export type YenError =
  | { readonly type: "NotSafeInteger"; readonly value: number }
  | { readonly type: "Negative"; readonly value: number }
  | { readonly type: "NotPositive"; readonly value: number }
  | { readonly type: "AboveInputLimit"; readonly value: number; readonly limit: number };

/** 利用者が入力する金額の上限（要件 §6 金額の制約）。計算の途中の値には課さない */
const INPUT_LIMIT = 100_000_000;

const ofSafeInteger = (n: number): Result<Yen, YenError> =>
  Number.isSafeInteger(n)
    ? // -0 を 0 にそろえる。Object.is で比べたときに、0 と別の値として扱われないようにするため
      Result.ok((n + 0) as Yen)
    : Result.err({ type: "NotSafeInteger", value: n });

const toNonNegative = (y: Yen): Result<NonNegativeYen, YenError> =>
  y >= 0 ? Result.ok(y as NonNegativeYen) : Result.err({ type: "Negative", value: y });

const toPositive = (y: Yen): Result<PositiveYen, YenError> =>
  y >= 1 ? Result.ok(y as PositiveYen) : Result.err({ type: "NotPositive", value: y });

const withinInputLimit = <T extends Yen>(y: T): Result<T, YenError> =>
  y <= INPUT_LIMIT
    ? Result.ok(y)
    : Result.err({ type: "AboveInputLimit", value: y, limit: INPUT_LIMIT });

export const Yen = {
  inputLimit: INPUT_LIMIT,
  zero: 0 as NonNegativeYen,

  /** 計算の途中の値から作る。上限は課さない */
  of: ofSafeInteger,
  nonNegative: (n: number): Result<NonNegativeYen, YenError> =>
    ofSafeInteger(n).andThen(toNonNegative),
  positive: (n: number): Result<PositiveYen, YenError> => ofSafeInteger(n).andThen(toPositive),

  /** 利用者の入力から作る。1億円を超える値を拒む（domain-design §2） */
  input: {
    nonNegative: (n: number): Result<NonNegativeYen, YenError> =>
      ofSafeInteger(n).andThen(toNonNegative).andThen(withinInputLimit),
    positive: (n: number): Result<PositiveYen, YenError> =>
      ofSafeInteger(n).andThen(toPositive).andThen(withinInputLimit),
  },

  // 演算の結果が安全な整数の範囲に収まることは、入力の上限（1億円）で保証する（要件 §6 金額の制約）。
  // そのため、演算ごとには範囲を検査しない。
  add: (a: Yen, b: Yen): Yen => (a + b) as Yen,
  sub: (a: Yen, b: Yen): Yen => (a - b) as Yen,
  negate: (a: Yen): Yen => (0 - a) as Yen,
  sum: (values: readonly Yen[]): Yen => values.reduce<Yen>(Yen.add, Yen.zero),

  addNonNegative: (a: NonNegativeYen, b: NonNegativeYen): NonNegativeYen =>
    (a + b) as NonNegativeYen,
  sumNonNegative: (values: readonly NonNegativeYen[]): NonNegativeYen =>
    values.reduce<NonNegativeYen>(Yen.addNonNegative, Yen.zero),

  /**
   * floor(a × ratio ÷ 10000)。要件 §6 の比率配分（1 円未満切り捨て）に使う。
   * a × ratio をそのまま計算すると、a が大きいときに安全な整数の範囲を超えるので、
   * a を 10000 で割った商と余りに分けて計算する。
   */
  floorMulBp: (a: NonNegativeYen, ratio: RatioBp): NonNegativeYen => {
    const quotient = Math.floor(a / RatioBp.max);
    const remainder = a % RatioBp.max;
    return (quotient * ratio + Math.floor((remainder * ratio) / RatioBp.max)) as NonNegativeYen;
  },
};
