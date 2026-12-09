import { Result } from "better-result";

declare const nonEmptyTextBrand: unique symbol;

/** 前後の空白を除いて 1 文字以上の文字列（domain-design §2、schema §1.7）。前後の空白は除いて持つ */
export type NonEmptyText = string & { readonly [nonEmptyTextBrand]: true };

export type NonEmptyTextError = { readonly type: "EmptyText" };

export const NonEmptyText = {
  /** 外部払いの表示名の既定値。初回セットアップで入れる（要件 §5.9） */
  initialExternalPaymentLabel: "Suica" as NonEmptyText,
  /** 行の固定表示名（要件 §5.9）。 */
  preStartCostLineName: "使い始める前の利用分" as NonEmptyText,
  of: (s: string): Result<NonEmptyText, NonEmptyTextError> => {
    const trimmed = s.trim();
    return trimmed.length > 0
      ? Result.ok(trimmed as NonEmptyText)
      : Result.err({ type: "EmptyText" });
  },
};
