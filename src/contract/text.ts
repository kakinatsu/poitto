import { z } from "zod";

/** 名前の長さの上限（文字数は UTF-16 の単位で数える） */
export const NAME_MAX_LENGTH = 50;
/** メモ・ショートカットの送信 ID の長さの上限 */
export const MEMO_MAX_LENGTH = 200;

/**
 * 名前（カテゴリ名・定期支出の名称・返済先の名称・外部払いの表示名）。
 * 前後の空白を除いて 1 文字以上（schema §1.7 の「空文字不可」）
 */
export const name = z.string().trim().min(1).max(NAME_MAX_LENGTH);

/**
 * 任意の短い文字列（メモなど）。前後の空白を除き、空なら null にそろえる（schema 仮定 A4）。
 * null も受け付ける。DB の NULL と空文字の 2 通りの「無い」を作らないため
 */
export const optionalText = z
  .string()
  .trim()
  .max(MEMO_MAX_LENGTH)
  .transform((s) => (s === "" ? null : s))
  .nullable();

/**
 * 省略できる名前（ショートカットのカテゴリ名）。前後の空白を除き、空なら null にそろえる。
 * iOS のショートカットは、変数が空でもキーを空文字で送るため、空文字を「省略」として扱う
 */
export const optionalName = z
  .string()
  .trim()
  .max(NAME_MAX_LENGTH)
  .transform((s) => (s === "" ? null : s))
  .nullable();
