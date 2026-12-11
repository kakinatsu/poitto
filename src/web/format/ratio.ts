// 比率（0〜10000 のベーシスポイント）と画面の `%` 表示・入力の相互変換（ui-design §4.2）

const MAX_RATIO_BP = 10_000;
const RATIO_PATTERN = /^(\d{1,3})(?:\.(\d{1,2}))?$/u;
const FULL_WIDTH_ZERO = "０".charCodeAt(0);

/** 入力の比率文字列を読んだ結果（0〜10000 のベーシスポイント）。読めないときは数にしない */
export type ParsedRatioBp = { readonly ok: true; readonly value: number } | { readonly ok: false };

/**
 * 比率（0〜10000 の整数 bp）を `%` 表記の文字列にする（例：`3000` → `"30%"`、`1250` → `"12.5%"`、`1205` → `"12.05%"`）。
 * 範囲外または整数でない値はプログラムの誤りとして例外にする
 */
export const formatRatioPercent = (ratioBp: number): string => {
  if (!Number.isInteger(ratioBp) || ratioBp < 0 || ratioBp > MAX_RATIO_BP) {
    throw new Error(`比率（bp）の範囲外です：${ratioBp}`);
  }
  const normalized = ratioBp + 0;
  const whole = Math.floor(normalized / 100);
  const frac = normalized % 100;
  if (frac === 0) {
    return `${whole}%`;
  }
  const fracText = String(frac).padStart(2, "0").replace(/0+$/u, "");
  return `${whole}.${fracText}%`;
};

/**
 * 画面の `%` 入力文字列を比率（0〜10000 の整数 bp）に読む。
 * 全角数字・全角小数点・末尾の `%` / `％`・前後の空白を受け付け、小数点以下は 2 桁まで（0.01% = 1bp 単位）。
 * 浮動小数演算による丸め誤差を避けるため整数演算で bp を求める
 */
export const parseRatioPercent = (text: string): ParsedRatioBp => {
  const normalized = text
    .trim()
    .replace(/[%％]$/u, "")
    .trim()
    .replace(/．/gu, ".")
    .replace(/[０-９]/gu, (c) => String(c.charCodeAt(0) - FULL_WIDTH_ZERO));
  const match = RATIO_PATTERN.exec(normalized);
  if (match === null) {
    return { ok: false };
  }
  const whole = Number(match[1]);
  const frac = Number((match[2] ?? "").padEnd(2, "0"));
  const bp = whole * 100 + frac;
  return bp <= MAX_RATIO_BP ? { ok: true, value: bp } : { ok: false };
};
