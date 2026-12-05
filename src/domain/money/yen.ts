import { Result } from "better-result";
import type { DayCount } from "../calendar/plain-date";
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
  | { readonly type: "AboveInputLimit"; readonly value: number; readonly limit: number }
  | { readonly type: "OutOfSafeRange"; readonly operation: YenOperation };

/** 結果が安全な整数の範囲を超えうる演算 */
export type YenOperation = "add" | "sub";

/** 円の符号。0 円の振替を作らない（domain-design §1.3）ために、0 を別の場合にする */
export type YenSign =
  | { readonly kind: "positive"; readonly value: PositiveYen }
  | { readonly kind: "zero" }
  | { readonly kind: "negative"; readonly magnitude: PositiveYen };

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

// Yen は -0 を持たないので、和・差も -0 にならない（-0 になるのは -0 + -0 だけ）
const checkedResult = (n: number, operation: YenOperation): Result<Yen, YenError> =>
  Number.isSafeInteger(n) ? Result.ok(n as Yen) : Result.err({ type: "OutOfSafeRange", operation });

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

  // 入力の上限（1億円）は 1 件ごとの制約で、何件も足した結果が安全な整数に収まる保証にはならない。
  // そこで、範囲を超えうる演算（足し算・引き算と、それを繰り返す合計）は Result を返し、
  // 安全な整数でない Yen を決して返さない。
  // 2 つの安全な整数の和・差は 2^54 未満なので、浮動小数点の丸めが起きても、
  // 真の値が範囲を超えるときは計算結果も範囲を超え、Number.isSafeInteger で検出できる。
  add: (a: Yen, b: Yen): Result<Yen, YenError> => checkedResult(a + b, "add"),
  sub: (a: Yen, b: Yen): Result<Yen, YenError> => checkedResult(a - b, "sub"),
  /** 安全な整数の範囲は 0 を中心に対称なので、符号の反転は失敗しない */
  negate: (a: Yen): Yen => (0 - a) as Yen,
  /** 左から順に足す。途中の和が範囲を超えたら、後の値で戻る場合でも失敗にする */
  sum: (values: readonly Yen[]): Result<Yen, YenError> =>
    values.reduce<Result<Yen, YenError>>(
      (total, value) => total.andThen((t) => Yen.add(t, value)),
      Result.ok(Yen.zero),
    ),

  addNonNegative: (a: NonNegativeYen, b: NonNegativeYen): Result<NonNegativeYen, YenError> =>
    checkedResult(a + b, "add").map((y) => y as NonNegativeYen),
  sumNonNegative: (values: readonly NonNegativeYen[]): Result<NonNegativeYen, YenError> =>
    values.reduce<Result<NonNegativeYen, YenError>>(
      (total, value) => total.andThen((t) => Yen.addNonNegative(t, value)),
      Result.ok(Yen.zero),
    ),

  classify: (y: Yen): YenSign => {
    if (y > 0) {
      return { kind: "positive", value: y as PositiveYen };
    }
    return y === 0 ? { kind: "zero" } : { kind: "negative", magnitude: (0 - y) as PositiveYen };
  },

  /**
   * total を part と rest に分ける。part は total を超えないよう切り詰める。
   * 必ず part + rest = total、0 ≦ part ≦ total になる（要件 §6 総スイープ額の配分）。
   */
  splitAt: (
    total: NonNegativeYen,
    part: NonNegativeYen,
  ): { readonly part: NonNegativeYen; readonly rest: NonNegativeYen } => {
    const clamped = Math.min(total, part) as NonNegativeYen;
    return { part: clamped, rest: (total - clamped) as NonNegativeYen };
  },

  /** floor(a ÷ days)。負の額は −∞ の向きに切り捨てる（要件 §6 サイクル1日あたり目安額） */
  floorDivByDays: (a: Yen, days: DayCount): Yen => Math.floor(a / days) as Yen,

  /** ceil(a ÷ 12)。年払いの月割り積立に使う（要件 §6 端数処理ルール）。1 以上の円の 12 分の 1 は、切り上げると 1 以上になる */
  ceilDivBy12: (a: PositiveYen): PositiveYen => Math.ceil(a / 12) as PositiveYen,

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
