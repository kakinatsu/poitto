import { Result } from "better-result";

declare const nonEmptyTextBrand: unique symbol;

/** 前後の空白を除いて 1 文字以上の文字列（domain-design §2、schema §1.7）。前後の空白は除いて持つ */
export type NonEmptyText = string & { readonly [nonEmptyTextBrand]: true };

export type NonEmptyTextError = { readonly type: "EmptyText" };

export const NonEmptyText = {
  /** 初回セットアップで作る予算の枠の名前（要件 §5.4・§5.9、schema §3.2） */
  initialLunchBoxName: "昼ごはん" as NonEmptyText,
  initialOtherBoxName: "それ以外" as NonEmptyText,
  of: (s: string): Result<NonEmptyText, NonEmptyTextError> => {
    const trimmed = s.trim();
    return trimmed.length > 0
      ? Result.ok(trimmed as NonEmptyText)
      : Result.err({ type: "EmptyText" });
  },
};
