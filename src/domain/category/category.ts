import { Result } from "better-result";
import type { Instant } from "../calendar/instant";
import type { PaymentKind } from "../expense/payment-kind";
import type { CategoryId } from "../ids";
import type { BoundedYen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

/** 支出カテゴリ（要件 §5.4、schema §3.2） */
export type Category = {
  readonly id: CategoryId;
  readonly name: NonEmptyText;
  readonly defaultPaymentKind: PaymentKind;
  /** 個別枠（1 サイクルあたり）。null は枠なし */
  readonly cycleLimit: BoundedYen | null;
  readonly countsTowardDailyCap: boolean;
  /** null は使っている。物理削除はしない（schema §1.6） */
  readonly archivedAt: Instant | null;
};

/** カテゴリの一覧の更新で送られた 1 件。id が null なら新しいカテゴリ */
export type CategoryInput = {
  readonly id: CategoryId | null;
  readonly name: NonEmptyText;
  readonly defaultPaymentKind: PaymentKind;
  readonly cycleLimit: BoundedYen | null;
  readonly countsTowardDailyCap: boolean;
  readonly archived: boolean;
};

type CategoryFields = Omit<Category, "id">;

/** DB に書く 1 件。sortOrder は送られた配列の順 */
export type CategoryWrite =
  | { readonly kind: "insert"; readonly sortOrder: number; readonly fields: CategoryFields }
  | {
      readonly kind: "update";
      readonly id: CategoryId;
      readonly sortOrder: number;
      readonly fields: CategoryFields;
    };

export type CategoryUpdateError =
  /** 送られた id のカテゴリが無い */
  | { readonly type: "CategoryNotFound"; readonly id: CategoryId }
  /** 同じ id を 2 回送った */
  | { readonly type: "CategoryIdDuplicated"; readonly id: CategoryId }
  /** 使っているカテゴリを送っていない。並び順が決まらない（domain-design §7.1） */
  | { readonly type: "ActiveCategoryMissing"; readonly id: CategoryId }
  /** 名前が、ほかのカテゴリ（送らなかったアーカイブ済みを含む）と同じ（schema §3.2 の UNIQUE） */
  | { readonly type: "CategoryNameDuplicated"; readonly name: NonEmptyText }
  /** ショートカットの既定カテゴリはアーカイブできない（schema §8 Q5） */
  | { readonly type: "ShortcutDefaultCategoryArchived" };

/**
 * カテゴリの一覧の更新（PUT /api/categories、domain-design §7.1）を、DB に書く内容にする。
 * 使っているカテゴリをすべて送らせ、配列の順を並び順にする。送らなかったアーカイブ済みは変えない。
 * 失敗は最初に見つけた 1 つを返す
 */
export const planCategoryUpdate = (
  current: readonly Category[],
  inputs: readonly CategoryInput[],
  shortcutDefault: CategoryId | null,
  now: Instant,
): Result<readonly CategoryWrite[], CategoryUpdateError> => {
  const archivedAtById = new Map(current.map((c) => [c.id, c.archivedAt]));
  const sentIds = inputs.flatMap((input) => (input.id === null ? [] : [input.id]));

  const unknown = sentIds.find((id) => !archivedAtById.has(id));
  if (unknown !== undefined) {
    return Result.err({ type: "CategoryNotFound", id: unknown });
  }
  const duplicatedId = sentIds.find((id, i) => sentIds.indexOf(id) !== i);
  if (duplicatedId !== undefined) {
    return Result.err({ type: "CategoryIdDuplicated", id: duplicatedId });
  }
  const missing = current.find((c) => c.archivedAt === null && !sentIds.includes(c.id));
  if (missing !== undefined) {
    return Result.err({ type: "ActiveCategoryMissing", id: missing.id });
  }

  // 名前の重複は、送らなかったアーカイブ済みのカテゴリとも比べる（DB の UNIQUE は全件にかかる）
  const names = [
    ...inputs.map((input) => input.name),
    ...current.filter((c) => !sentIds.includes(c.id)).map((c) => c.name),
  ];
  const duplicatedName = names.find((n, i) => names.indexOf(n) !== i);
  if (duplicatedName !== undefined) {
    return Result.err({ type: "CategoryNameDuplicated", name: duplicatedName });
  }
  if (inputs.some((input) => input.archived && input.id !== null && input.id === shortcutDefault)) {
    return Result.err({ type: "ShortcutDefaultCategoryArchived" });
  }

  const fieldsOf = (input: CategoryInput, archivedBefore: Instant | null): CategoryFields => ({
    name: input.name,
    defaultPaymentKind: input.defaultPaymentKind,
    cycleLimit: input.cycleLimit,
    countsTowardDailyCap: input.countsTowardDailyCap,
    // アーカイブした時刻は、アーカイブし続けている間は変えない
    archivedAt: input.archived ? (archivedBefore ?? now) : null,
  });
  return Result.ok(
    inputs.map(
      (input, sortOrder): CategoryWrite =>
        input.id === null
          ? { kind: "insert", sortOrder, fields: fieldsOf(input, null) }
          : {
              kind: "update",
              id: input.id,
              sortOrder,
              fields: fieldsOf(input, archivedAtById.get(input.id) ?? null),
            },
    ),
  );
};
