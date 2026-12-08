// contract で検証した値を、ドメインの型に変換する（coding-guide §2.2・§4.6）。
// contract の範囲はドメインの型の範囲と同じなので（test/integration/contract-domain.test.ts で照合）、ここでは失敗しない。
// 失敗したら contract と domain の食い違いなので、例外にして 500 にする（coding-guide §4.4）。
import type { Result } from "better-result";
import { DayOfMonth } from "../domain/calendar/payday";
import { PlainDate } from "../domain/calendar/plain-date";
import { type Id, Id as IdOps } from "../domain/ids";
import { type BoundedYen, type PositiveBoundedYen, Yen } from "../domain/money/yen";
import { NonEmptyText } from "../domain/non-empty-text";

const converted = <T, E>(result: Result<T, E>, what: string): T => {
  if (result.isErr()) {
    throw new Error(
      `contract を通った値をドメインの型にできません（${what}）: ${JSON.stringify(result.error)}`,
    );
  }
  return result.value;
};

export const toId = <K extends string>(n: number): Id<K> => converted(IdOps.of<K>(n), "id");

export const toAmount = (n: number): BoundedYen => converted(Yen.input.nonNegative(n), "amount");

export const toPositiveAmount = (n: number): PositiveBoundedYen =>
  converted(Yen.input.positive(n), "amount");

export const toDayOfMonth = (n: number): DayOfMonth => converted(DayOfMonth.of(n), "dayOfMonth");

export const toText = (s: string): NonEmptyText => converted(NonEmptyText.of(s), "text");

/** contract の plainDate は YYYY-MM-DD の実在する日付だけを通す */
export const toPlainDate = (s: string): PlainDate =>
  converted(
    PlainDate.of(Number(s.slice(0, 4)), Number(s.slice(5, 7)), Number(s.slice(8, 10))),
    "date",
  );
