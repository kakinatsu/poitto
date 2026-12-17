import { Result } from "better-result";
import type { Instant } from "../calendar/instant";
import type { CardId } from "../ids";
import type { NonEmptyText } from "../non-empty-text";

/** クレジットカード（要件 §5.4、schema §3.5） */
export type Card = {
  readonly id: CardId;
  readonly name: NonEmptyText;
  /** null は使っている。物理削除はしない（schema §1.6） */
  readonly archivedAt: Instant | null;
};

/** カード一覧の更新で送られた 1 件。id が null なら新しいカード */
export type CardInput = {
  readonly id: CardId | null;
  readonly name: NonEmptyText;
  readonly archived: boolean;
};

type CardFields = Omit<Card, "id">;

/** DB に書く 1 件。sortOrder は送られた配列の順 */
export type CardWrite =
  | { readonly kind: "insert"; readonly sortOrder: number; readonly fields: CardFields }
  | {
      readonly kind: "update";
      readonly id: CardId;
      readonly sortOrder: number;
      readonly fields: CardFields;
    };

export type CardUpdateError =
  | { readonly type: "CardNotFound"; readonly id: CardId }
  | { readonly type: "CardIdDuplicated"; readonly id: CardId }
  | { readonly type: "ActiveCardMissing"; readonly id: CardId }
  | { readonly type: "CardNameDuplicated"; readonly name: NonEmptyText };

/**
 * カード一覧の更新（PUT /api/cards、domain-design §7.1）を DB に書く内容にする。
 * 使っているカードをすべて送らせ、配列の順を並び順にする。送らなかったアーカイブ済みは変えない。
 */
export const planCardUpdate = (
  current: readonly Card[],
  inputs: readonly CardInput[],
  now: Instant,
): Result<readonly CardWrite[], CardUpdateError> => {
  const archivedAtById = new Map(current.map((c) => [c.id, c.archivedAt]));
  const sentIds = inputs.flatMap((input) => (input.id === null ? [] : [input.id]));

  const unknown = sentIds.find((id) => !archivedAtById.has(id));
  if (unknown !== undefined) {
    return Result.err({ type: "CardNotFound", id: unknown });
  }
  const duplicatedId = sentIds.find((id, i) => sentIds.indexOf(id) !== i);
  if (duplicatedId !== undefined) {
    return Result.err({ type: "CardIdDuplicated", id: duplicatedId });
  }
  const missing = current.find((c) => c.archivedAt === null && !sentIds.includes(c.id));
  if (missing !== undefined) {
    return Result.err({ type: "ActiveCardMissing", id: missing.id });
  }

  // 名前の重複は、送らなかったアーカイブ済みのカードとも比べる（DB の UNIQUE は全件にかかる）
  const names = [
    ...inputs.map((input) => input.name),
    ...current.filter((c) => !sentIds.includes(c.id)).map((c) => c.name),
  ];
  const duplicatedName = names.find((n, i) => names.indexOf(n) !== i);
  if (duplicatedName !== undefined) {
    return Result.err({ type: "CardNameDuplicated", name: duplicatedName });
  }

  const fieldsOf = (input: CardInput, archivedBefore: Instant | null): CardFields => ({
    name: input.name,
    // アーカイブした時刻は、アーカイブし続けている間は変えない
    archivedAt: input.archived ? (archivedBefore ?? now) : null,
  });
  return Result.ok(
    inputs.map(
      (input, sortOrder): CardWrite =>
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
