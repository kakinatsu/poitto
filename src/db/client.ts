import { type DrizzleD1Database, drizzle } from "drizzle-orm/d1";

export type Database = DrizzleD1Database;

/** D1 のバインディングから、Drizzle のクライアントを作る。worker.ts とテストから呼ぶ */
export const database = (d1: D1Database): Database => drizzle(d1);

/**
 * D1 の失敗の原因をたどり、メッセージに text を含むものがあるかを調べる。
 * D1 は制約違反やトリガーの RAISE をメッセージでしか区別できない（schema §4.5）。
 * Drizzle は D1 の例外を包み直すので、cause もたどる
 */
export const failedWith = (error: unknown, text: string): boolean => {
  if (!(error instanceof Error)) {
    return false;
  }
  return error.message.includes(text) || failedWith(error.cause, text);
};

/** 集計のように、必ず 1 行だけ返る問い合わせの行を取り出す。1 行でなければ想定外として例外にする */
export const onlyRow = <T>(rows: readonly T[], query: string): T => {
  const [row, ...rest] = rows;
  if (row === undefined || rest.length > 0) {
    throw new Error(`1 行だけ返るはずの問い合わせが ${rows.length} 行を返しました（${query}）`);
  }
  return row;
};
