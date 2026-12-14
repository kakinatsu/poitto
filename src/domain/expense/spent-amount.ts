import { Result } from "better-result";
import type { BoundedYen } from "../money/yen";

export type SpentAmountError = { readonly type: "NothingSpent" };

/**
 * 支出額と使ったポイントの組。合計が 1 円以上であることを保証する（要件 §5.2、domain-design §3.2）。
 * 作れるのは SpentAmount.of / spentAmount だけ。#validated により同じ形のオブジェクトリテラルも代入できない。
 */
export class SpentAmount {
  readonly amount: BoundedYen;
  readonly pointsUsed: BoundedYen;
  readonly #validated = true;

  private constructor(amount: BoundedYen, pointsUsed: BoundedYen) {
    this.amount = amount;
    this.pointsUsed = pointsUsed;
  }

  /** 検証を通った値であること。#validated を読む経路がないと TS が未使用とみなすため、公開する */
  get isValidated(): boolean {
    return this.#validated;
  }

  static of(amount: BoundedYen, pointsUsed: BoundedYen): Result<SpentAmount, SpentAmountError> {
    return amount === 0 && pointsUsed === 0
      ? Result.err({ type: "NothingSpent" })
      : Result.ok(new SpentAmount(amount, pointsUsed));
  }
}

export const spentAmount = SpentAmount.of;
