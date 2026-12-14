import { z } from "zod";
import { entityId } from "./id";
import { name } from "./text";

/** 一度に送れるカードの数の上限。アーカイブ済みは送らなくてよい */
export const CARDS_MAX = 100;

/** アーカイブしていないカードの上限（要件 §5.4、schema §7 A7、domain-design §7.1） */
export const ACTIVE_CARDS_MAX = 10;

export const Card = z.strictObject({
  id: entityId,
  name,
  archived: z.boolean(),
});
export type Card = z.infer<typeof Card>;

/** GET /api/cards。配列の順が並び順。アーカイブ済みも含む */
export const ListCardsResponse = z.strictObject({
  cards: z.array(Card),
});
export type ListCardsResponse = z.infer<typeof ListCardsResponse>;

/**
 * PUT /api/cards（domain-design §7.1）。
 * 使っている（アーカイブしていない）カードの一覧を送る。配列の順が並び順になる。
 * 使用中（archived: false）の件数は 10 件まで
 */
export const UpdateCardsRequest = z.strictObject({
  cards: z
    .array(
      z.strictObject({
        id: entityId.nullable(),
        name,
        archived: z.boolean(),
      }),
    )
    .max(CARDS_MAX)
    .refine((cards) => cards.filter((c) => !c.archived).length <= ACTIVE_CARDS_MAX),
});
export type UpdateCardsRequest = z.infer<typeof UpdateCardsRequest>;

export const UpdateCardsResponse = ListCardsResponse;
export type UpdateCardsResponse = z.infer<typeof UpdateCardsResponse>;
