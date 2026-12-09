import { Result } from "better-result";
import { PlainDate } from "../../domain/calendar/plain-date";
import {
  resolveShortcutExpense,
  type ShortcutError,
  type ShortcutExpenseInput,
} from "../../domain/expense/shortcut-expense";
import type { NonEmptyText } from "../../domain/non-empty-text";
import type { ShortcutExpenseRecord } from "../ports";
import { type NotSetUp, requireSetup } from "../setup/require-setup";
import type { RecordExpenseDeps } from "./record-expense";

type ShortcutInput = ShortcutExpenseInput & { readonly clientRequestId: NonEmptyText | null };
type ShortcutRecord = ShortcutExpenseRecord & { readonly duplicated: boolean };

export const recordShortcutExpense = (
  deps: RecordExpenseDeps,
  input: ShortcutInput,
): Promise<Result<ShortcutRecord, NotSetUp | ShortcutError>> =>
  Result.gen(async function* () {
    const { cycle, settings } = yield* Result.await(requireSetup(deps.setup));
    const { clientRequestId } = input;
    const duplicate = async (): Promise<ShortcutRecord | null> => {
      if (clientRequestId === null) {
        return null;
      }
      const found = await deps.expenses.findShortcutByRequestId(clientRequestId);
      return found === null ? null : { ...found, duplicated: true };
    };

    // 再送は現在のカテゴリ・上限・サイクルにかかわらず最初の支出を返す。
    const previous = await duplicate();
    if (previous !== null) {
      return Result.ok(previous);
    }

    const now = deps.clock.now();
    const today = PlainDate.fromInstant(now);
    const [categories, cycleTotal, weekTotal] = await Promise.all([
      deps.categories.list(),
      deps.expenses.cycleTotal(cycle.id),
      deps.expenses.weekTotal(PlainDate.weekStart(today)),
    ]);
    const resolved = resolveShortcutExpense(input, settings, categories, cycle, today, {
      cycle: cycleTotal,
      week: weekTotal,
    });
    // 最初の重複確認と集計の間に、同じ ID の登録が完了している場合も返す。
    if (resolved.isErr()) {
      const concurrent = await duplicate();
      return concurrent === null ? Result.err(resolved.error) : Result.ok(concurrent);
    }

    const { expense, categoryName } = resolved.value;
    const outcome = await deps.expenses.insertShortcut(expense, clientRequestId, now);
    return Result.ok(
      outcome.duplicated ? outcome : { expense: outcome.expense, categoryName, duplicated: false },
    );
  });
