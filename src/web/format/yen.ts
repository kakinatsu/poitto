// 円の表示形式と、入力の文字列を円の整数に読む関数（coding-guide §2.5 金額・日付の表示形式）

const yenNumber = new Intl.NumberFormat("ja-JP");

/** 円の整数を `12,345円`・`-12,345円` の形にする。`-0` は `0円` にする */
export const formatYen = (amount: number): string => `${yenNumber.format(amount + 0)}円`;

/** 円の整数を符号付き（`+60,000円`・`-15,000円`・`0円`）の形にする。`-0` は `0円` にする */
export const formatSignedYen = (amount: number): string =>
  amount > 0 ? `+${formatYen(amount)}` : formatYen(amount);

/** 使ったポイント（整数）を桁区切り文字列にする。`-0` は `0` にする */
export const formatPoints = (points: number): string => yenNumber.format(points + 0);

/** 入力の文字列を読んだ結果。読めないときは数にしない */
export type ParsedYen = { readonly ok: true; readonly value: number } | { readonly ok: false };

const FULL_WIDTH_ZERO = "０".charCodeAt(0);

/**
 * 入力の文字列を、0 以上の円の整数に読む。
 * 桁区切りのカンマ（全角も）・末尾の「円」・前後の空白・全角数字を受け付ける（例：`"12,345"`・`"１２３４５円"` → 12345）。
 * 小数・負の数・空文字・数でない文字は読めないとする。範囲（例：1億円以下）は呼ぶ側で確かめる
 */
export const parseYen = (text: string): ParsedYen => {
  const digits = text
    .trim()
    .replace(/円$/u, "")
    .replace(/[,，]/gu, "")
    .replace(/[０-９]/gu, (c) => String(c.charCodeAt(0) - FULL_WIDTH_ZERO));
  if (!/^\d{1,15}$/u.test(digits)) {
    return { ok: false };
  }
  return { ok: true, value: Number(digits) };
};
