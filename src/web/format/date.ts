// 暦日の表示形式（coding-guide §2.5）。web の中で Date を使ってよいのは、このファイルだけ。
// 現在時刻は読まない（coding-guide §4.5）。今日の日付は API の応答から受け取る

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"] as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;

const parseIsoParts = (
  isoDate: string,
): { readonly year: number; readonly month: number; readonly day: number } => {
  const match = ISO_DATE.exec(isoDate);
  if (match === null) {
    throw new Error(`暦日の形ではありません：${isoDate}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
};

/**
 * `YYYY-MM-DD` の暦日を `12月25日(金)` の形にする。
 * 暦日は API から受け取った正しい値だけを渡す前提で、形の違う文字列は例外にする（プログラムの誤り）
 */
export const formatDate = (isoDate: string): string => {
  const { year, month, day } = parseIsoParts(isoDate);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${month}月${day}日(${weekday})`;
};

/** `YYYY-MM-DD` の暦日を `12/28` の形（先頭 0 なし）にする */
export const formatShortDate = (isoDate: string): string => {
  const { month, day } = parseIsoParts(isoDate);
  return `${month}/${day}`;
};

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u;

/** ISO 8601 の日時文字列を JST の年・月・日・曜日にする。形の違う文字列は例外にする */
const jstDateParts = (
  isoInstant: string,
): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly weekday: number;
} => {
  if (!ISO_INSTANT.test(isoInstant)) {
    throw new Error(`日時の形ではありません：${isoInstant}`);
  }
  const timestampMs = Date.parse(isoInstant);
  if (Number.isNaN(timestampMs)) {
    throw new Error(`日時の形ではありません：${isoInstant}`);
  }
  const jst = new Date(timestampMs + JST_OFFSET_MS);
  return {
    year: jst.getUTCFullYear(),
    month: jst.getUTCMonth() + 1,
    day: jst.getUTCDate(),
    weekday: jst.getUTCDay(),
  };
};

/**
 * ISO 8601 の日時文字列（例：`2026-12-27T15:00:00.000Z`）を JST 固定で `2026年12月28日(月)` の形にする。
 * 日時は API から受け取った正しい値だけを渡す前提で、形の違う文字列は例外にする
 */
export const formatInstantDate = (isoInstant: string): string => {
  const { year, month, day, weekday } = jstDateParts(isoInstant);
  return `${year}年${month}月${day}日(${WEEKDAYS[weekday]})`;
};

/**
 * 精算の見出し。給料月と確定日（JST）で示す（例：`2026年12月分（12月28日確定）`）。
 * 給料月が無い精算（1900 年 1 月の給料日より前）は、確定日だけで示す（例：`2026年12月28日確定の精算`）
 */
export const formatSettlementTitle = (
  payMonth: { readonly year: number; readonly month: number } | null,
  completedAt: string,
): string => {
  const { year, month, day } = jstDateParts(completedAt);
  return payMonth === null
    ? `${year}年${month}月${day}日確定の精算`
    : `${payMonth.year}年${payMonth.month}月分（${month}月${day}日確定）`;
};

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** HTTP Date ヘッダー等の日時文字列を JST の `YYYY-MM-DD` に読む。読めなければ null */
export const parseHttpDateToJstDate = (httpDate: string): string | null => {
  const timestampMs = Date.parse(httpDate);
  if (Number.isNaN(timestampMs)) {
    return null;
  }
  const jst = new Date(timestampMs + JST_OFFSET_MS);
  return `${jst.getUTCFullYear()}-${pad2(jst.getUTCMonth() + 1)}-${pad2(jst.getUTCDate())}`;
};

const INITIAL_REMINDER_OFFSET_DAYS = 3;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const daysInUtcMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const toIsoUtc = (timestampMs: number): string => {
  const d = new Date(timestampMs);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
};

/**
 * 初回セットアップ 5 問目の日割り初期値用に、今日と給料日から初回サイクルの日数と次回精算目安日を計算する
 * （要件 §5.9・§6、ui-design §6.1・§7.2）。
 */
export const estimateFirstCyclePeriod = (
  todayIso: string,
  payday: number,
): { readonly days: number; readonly targetDate: string } => {
  const { year, month, day } = parseIsoParts(todayIso);
  const todayMs = Date.UTC(year, month - 1, day);
  const thisMonthPaydayDay = Math.min(payday, daysInUtcMonth(year, month));
  const thisMonthPaydayMs = Date.UTC(year, month - 1, thisMonthPaydayDay);
  const nextMonthYear = month === 12 ? year + 1 : year;
  const nextMonthNumber = month === 12 ? 1 : month + 1;
  const nextMonthPaydayDay = Math.min(payday, daysInUtcMonth(nextMonthYear, nextMonthNumber));
  const nextPaydayMs =
    thisMonthPaydayMs > todayMs
      ? thisMonthPaydayMs
      : Date.UTC(nextMonthYear, nextMonthNumber - 1, nextMonthPaydayDay);
  const targetMs = nextPaydayMs + INITIAL_REMINDER_OFFSET_DAYS * MS_PER_DAY;
  return {
    days: Math.round((targetMs - todayMs) / MS_PER_DAY),
    targetDate: toIsoUtc(targetMs),
  };
};

/**
 * 給料日の入力を、毎月の日（1〜31）に読む。前後の空白・全角数字・末尾の「日」を受け付ける（例：`"25日"` → 25）。
 * 読めないか範囲の外なら null
 */
export const parseDayOfMonth = (text: string): number | null => {
  const digits = text
    .trim()
    .replace(/日$/u, "")
    .replace(/[０-９]/gu, (c) => String(c.charCodeAt(0) - "０".charCodeAt(0)));
  if (!/^\d{1,2}$/u.test(digits)) {
    return null;
  }
  const day = Number(digits);
  return day >= 1 && day <= 31 ? day : null;
};
