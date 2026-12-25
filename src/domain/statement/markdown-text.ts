// AI に渡す Markdown の書き方（要件 §5.7）。明細と定期支出マスタの出力で共用する

/** 利用者のテキストは、改行を含む空白の連続を 1 つにまとめ、Markdown の記号は文字として表示する */
export const literal = (value: string): string =>
  value.replaceAll(/\s+/gu, " ").replaceAll(/[!-/:-@[-`{-~]/gu, "\\$&");

/** 3 桁ごとにカンマを入れる（例：-12,000） */
export const digits = (n: number): string => String(n).replaceAll(/\B(?=(\d{3})+(?!\d))/gu, ",");
