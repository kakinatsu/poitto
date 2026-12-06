import { z } from "zod";
import { nonNegativeInputAmount } from "./amount";
import { entityId } from "./id";
import { PaymentKind } from "./payment-kind";
import { name } from "./text";

/** 一度に送れるカテゴリの数の上限。家計で使う数を大きく超える値にして、巨大な入力だけを拒む */
export const CATEGORIES_MAX = 100;

// カテゴリの項目（要件 §5.4、schema §3.2）
const categoryShape = {
  name,
  defaultPaymentKind: PaymentKind,
  /** 個別枠（1 サイクルあたり）。null は枠なし */
  cycleLimit: nonNegativeInputAmount.nullable(),
  countsTowardDailyCap: z.boolean(),
  /** アーカイブ済み（画面から隠す。物理削除はしない。schema §1.6） */
  archived: z.boolean(),
};

export const Category = z.strictObject({ id: entityId, ...categoryShape });
export type Category = z.infer<typeof Category>;

/** GET /api/categories。配列の順が並び順。アーカイブ済みも含む */
export const ListCategoriesResponse = z.strictObject({
  categories: z.array(Category),
});
export type ListCategoriesResponse = z.infer<typeof ListCategoriesResponse>;

/**
 * PUT /api/categories。カテゴリの一覧をまるごと送る。配列の順が並び順になる。
 * 新しいカテゴリは id を null にする。既存のカテゴリを消す操作はない（アーカイブする）
 */
export const UpdateCategoriesRequest = z.strictObject({
  categories: z
    .array(z.strictObject({ id: entityId.nullable(), ...categoryShape }))
    .max(CATEGORIES_MAX),
});
export type UpdateCategoriesRequest = z.infer<typeof UpdateCategoriesRequest>;

export const UpdateCategoriesResponse = ListCategoriesResponse;
export type UpdateCategoriesResponse = z.infer<typeof UpdateCategoriesResponse>;
