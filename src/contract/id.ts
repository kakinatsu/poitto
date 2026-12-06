import { z } from "zod";

/** 各テーブルの ID。1 以上の安全な整数（domain の Id と同じ範囲） */
export const entityId = z.number().int().min(1);

/**
 * パスの ID（例：/api/expenses/:id）。先頭が 0 でない 10 進の数字だけを受け付け、数値にする。
 * "1e3"・" 1"・"01" のような、Number() なら数値になる書き方を拒むため、正規表現で先に絞る
 */
export const entityIdParam = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number)
  .pipe(entityId);
