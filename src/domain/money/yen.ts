import { Result } from "better-result";
import type { DayCount } from "../calendar/plain-date";
import { RatioBp } from "./ratio-bp";

declare const yenBrand: unique symbol;
declare const nonNegativeBrand: unique symbol;
declare const positiveBrand: unique symbol;
declare const boundedBrand: unique symbol;
declare const linearBrand: unique symbol;
declare const signedBoundedBrand: unique symbol;

/** 符号付きの円。安全な整数（Number.isSafeInteger）だけを表す（coding-guide §4.1） */
export type Yen = number & { readonly [yenBrand]: true };
/** 0 以上の円 */
export type NonNegativeYen = Yen & { readonly [nonNegativeBrand]: true };
/** 1 以上の円 */
export type PositiveYen = NonNegativeYen & { readonly [positiveBrand]: true };
/**
 * 絶対値が 7兆円以下の円。Yen.linear の結果がこれに当たる（項 7 個 × 1兆円）。
 * この型の値を数個足し引きした結果も、必ず安全な整数に収まる（Yen.combine）。
 */
export type LinearYen = Yen & { readonly [linearBrand]: true };
/**
 * 絶対値が合計の上限（1兆円）以下の、符号付きの円（domain-design §2）。
 * 前回の正味残高と、前回の外への振替に使う。
 */
export type SignedBoundedYen = LinearYen & { readonly [signedBoundedBrand]: true };
/**
 * 合計の上限（1兆円）以下の、0 以上の円（要件 §6 合計の上限）。
 * 入力の値（1億円以下）と、1 サイクルの合計がこれに当たる。
 * この型の値を数個足し引きした結果は、必ず安全な整数に収まる（Yen.linear）。
 */
export type BoundedYen = NonNegativeYen & SignedBoundedYen & { readonly [boundedBrand]: true };
/** 1 以上で、合計の上限以下の円 */
export type PositiveBoundedYen = PositiveYen & BoundedYen;

/** 項を 7 個まで並べた組。Yen.linear と Yen.combine の項に使う */
type UpToSeven<T> =
  | readonly []
  | readonly [T]
  | readonly [T, T]
  | readonly [T, T, T]
  | readonly [T, T, T, T]
  | readonly [T, T, T, T, T]
  | readonly [T, T, T, T, T, T]
  | readonly [T, T, T, T, T, T, T];

/**
 * Yen.linear の項の並び。項は 7 個まで。
 * 絶対値が上限（1兆円）以下の値を 7 個足しても 7 兆円で、安全な整数（約 9,007 兆円）に収まる。
 */
export type BoundedTerms = UpToSeven<SignedBoundedYen>;

/**
 * Yen.combine の項の並び。項は 7 個まで。
 * 絶対値が 7兆円以下の値を 7 個足しても 49 兆円で、plus と minus を合わせても安全な整数に収まる。
 */
export type LinearTerms = UpToSeven<LinearYen>;

export type YenError =
  | { readonly type: "NotSafeInteger"; readonly value: number }
  | { readonly type: "Negative"; readonly value: number }
  | { readonly type: "NotPositive"; readonly value: number }
  | { readonly type: "AboveInputLimit"; readonly value: number; readonly limit: number }
  | { readonly type: "AboveTotalLimit"; readonly value: number; readonly limit: number }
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
/** 1 サイクルの合計の上限（要件 §6 合計の上限）。入力の上限より大きい */
const TOTAL_LIMIT = 1_000_000_000_000;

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

const withinSignedTotalLimit = (y: Yen): Result<SignedBoundedYen, YenError> =>
  Math.abs(y) <= TOTAL_LIMIT
    ? Result.ok(y as SignedBoundedYen)
    : Result.err({ type: "AboveTotalLimit", value: y, limit: TOTAL_LIMIT });

const withinTotalLimit = (y: NonNegativeYen): Result<BoundedYen, YenError> =>
  y <= TOTAL_LIMIT
    ? Result.ok(y as BoundedYen)
    : Result.err({ type: "AboveTotalLimit", value: y, limit: TOTAL_LIMIT });

const sumTerms = (terms: BoundedTerms | LinearTerms): number =>
  terms.reduce<number>((total, term) => total + term, 0);

// Yen は -0 を持たないので、和・差も -0 にならない（-0 になるのは -0 + -0 だけ）
const checkedResult = (n: number, operation: YenOperation): Result<Yen, YenError> =>
  Number.isSafeInteger(n) ? Result.ok(n as Yen) : Result.err({ type: "OutOfSafeRange", operation });

export const Yen = {
  inputLimit: INPUT_LIMIT,
  totalLimit: TOTAL_LIMIT,
  zero: 0 as BoundedYen,

  /** 計算の途中の値から作る。上限は課さない */
  of: ofSafeInteger,
  nonNegative: (n: number): Result<NonNegativeYen, YenError> =>
    ofSafeInteger(n).andThen(toNonNegative),
  positive: (n: number): Result<PositiveYen, YenError> => ofSafeInteger(n).andThen(toPositive),

  /** 合計の上限（1兆円）以下の 0 以上の円を作る。DB から読んだ合計などに使う */
  bounded: (n: number): Result<BoundedYen, YenError> =>
    ofSafeInteger(n).andThen(toNonNegative).andThen(withinTotalLimit),

  /** 絶対値が合計の上限（1兆円）以下の符号付きの円を作る。DB から読んだ前回の正味残高などに使う */
  signedBounded: (n: number): Result<SignedBoundedYen, YenError> =>
    ofSafeInteger(n).andThen(withinSignedTotalLimit),

  /** 利用者の入力から作る。1億円を超える値を拒む（domain-design §2）。1億円は合計の上限以下 */
  input: {
    nonNegative: (n: number): Result<BoundedYen, YenError> =>
      ofSafeInteger(n)
        .andThen(toNonNegative)
        .andThen(withinInputLimit)
        .map((y) => y as BoundedYen),
    positive: (n: number): Result<PositiveBoundedYen, YenError> =>
      ofSafeInteger(n)
        .andThen(toPositive)
        .andThen(withinInputLimit)
        .map((y) => y as PositiveBoundedYen),
  },

  /**
   * 合計に 1 件を足す。結果が合計の上限を超えたら失敗する（要件 §6 合計の上限）。
   * 支出などを記録するときに、この失敗で入力を拒む。2 つの値の和は 2 兆円以下で、安全な整数に収まる
   */
  addBounded: (a: BoundedYen, b: BoundedYen): Result<BoundedYen, YenError> =>
    withinTotalLimit((a + b) as NonNegativeYen),
  /** 合計の上限で頭打ちにする足し算。どちらも合計の上限以下なので、和は 2 兆円以下で安全な整数に収まる */
  addCapped: (a: BoundedYen, b: BoundedYen): BoundedYen =>
    Math.min(a + b, TOTAL_LIMIT) as BoundedYen,
  /** a が b を超えた額（max(0, a − b)）。a 以下なので、合計の上限以下に収まる */
  excess: (a: BoundedYen, b: BoundedYen): BoundedYen => Math.max(a - b, 0) as BoundedYen,
  /** 左から順に足す。途中で合計の上限を超えたら失敗する */
  sumBounded: (values: readonly BoundedYen[]): Result<BoundedYen, YenError> =>
    values.reduce<Result<BoundedYen, YenError>>(
      (total, value) => total.andThen((t) => Yen.addBounded(t, value)),
      Result.ok(Yen.zero),
    ),

  /**
   * plus の和 − minus の和。精算・ダッシュボードの計算に使う（domain-design §1.2）。
   * 各項は合計の上限以下で、項は 7 個までなので、結果は −7兆〜7兆円に収まり、失敗しない
   */
  linear: (plus: BoundedTerms, minus: BoundedTerms): LinearYen =>
    (sumTerms(plus) - sumTerms(minus)) as LinearYen,

  /**
   * plus の和 − minus の和。Yen.linear の結果どうしを、もう一段だけ足し引きする。
   * 各項は絶対値が 7兆円以下で、項は 7 個までなので、結果は −98兆〜98兆円に収まり、失敗しない。
   * 結果は LinearYen ではないので、さらに足し引きすることは型で防がれる。
   */
  combine: (plus: LinearTerms, minus: LinearTerms): Yen =>
    (sumTerms(plus) - sumTerms(minus)) as Yen,

  /** 小さい方。結果は 2 つのどちらかなので、型も保たれる */
  min: <T extends Yen>(a: T, b: T): T => Math.min(a, b) as T,
  /** 大きい方 */
  max: <T extends Yen>(a: T, b: T): T => Math.max(a, b) as T,

  /**
   * a × count。count 回の同じ支払いの合計に使う（要件 §6 期間中に引き落とされた定期支出）。
   * count は 0 以上の安全な整数に限る。結果が合計の上限を超えたら失敗する。
   * 真の積が 1兆円を超えるなら、浮動小数点で丸めた積も 1兆円を超えるので、判定は正しい。
   */
  timesBounded: (a: BoundedYen, count: number): Result<BoundedYen, YenError> => {
    if (!Number.isSafeInteger(count)) {
      return Result.err({ type: "NotSafeInteger", value: count });
    }
    if (count < 0) {
      return Result.err({ type: "Negative", value: count });
    }
    const product = a * count;
    return product <= TOTAL_LIMIT
      ? Result.ok((product + 0) as BoundedYen)
      : Result.err({ type: "AboveTotalLimit", value: product, limit: TOTAL_LIMIT });
  },

  /**
   * floor(a × part ÷ whole)。part が whole を超えるときは whole として扱う。
   * 期間型の枠の今週の枠に使う（要件 §6 端数処理ルール）。
   * part ≦ whole なので結果の絶対値は a 以下になり、LinearYen に収まる。
   * a × part をそのまま計算すると安全な整数を超えうるので、a を whole で割った商と余りに分ける。
   */
  floorShare: (a: LinearYen, part: DayCount, whole: DayCount): LinearYen => {
    const share = Math.min(part, whole);
    const quotient = Math.floor(a / whole);
    const remainder = a - quotient * whole;
    return (quotient * share + Math.floor((remainder * share) / whole)) as LinearYen;
  },

  /** floor(a ÷ days)。1日の目安に使う。days は 1 以上なので、結果の絶対値は a の絶対値を超えない */
  floorPerDay: (a: LinearYen, days: DayCount): LinearYen => Math.floor(a / days) as LinearYen,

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

  /**
   * ceil(a ÷ 12)。年払いの月割り積立に使う（要件 §6 端数処理ルール）。
   * 1 以上の円の 12 分の 1 は、切り上げると 1 以上で、a を超えない
   */
  ceilDivBy12: (a: PositiveBoundedYen): PositiveBoundedYen =>
    Math.ceil(a / 12) as PositiveBoundedYen,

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
