import { z } from "zod";

/** 暦日の下限。上限の 9999-12-31 は、年が 4 桁であることで決まる */
export const PLAIN_DATE_MIN = "1900-01-01";

/**
 * JST の暦日（YYYY-MM-DD）。実在する日付だけを受け付ける（2 月 30 日は拒む）。
 * 範囲は domain の PlainDate と同じ 1900-01-01〜9999-12-31（domain-design §2）。
 * YYYY-MM-DD の形にそろえてあるので、文字列の大小が日付の前後と一致する。
 * ここで範囲を絞るので、api で PlainDate に変換するときに失敗しない
 */
export const plainDate = z.iso.date().refine((s) => s >= PLAIN_DATE_MIN);

/** 時刻（応答だけで使う）。UTC の ISO 8601（schema §1.4） */
export const instant = z.iso.datetime();

/** 給料日（毎月の日）。その月に無い日は月末として扱う（要件 §5.4） */
export const dayOfMonth = z.number().int().min(1).max(31);

/**
 * クエリの給料日（例：?payday=25）。先頭が 0 でない 1〜2 桁の 10 進の数字だけを受け付け、数値にする。
 * "025"・"2.5e1"・" 25" のような、Number() なら数値になる書き方を拒むため、正規表現で先に絞る
 */
export const dayOfMonthParam = z
  .string()
  .regex(/^[1-9][0-9]?$/)
  .transform(Number)
  .pipe(dayOfMonth);

/** 給料日から精算目安日までの日数 N（要件 §5.4、schema §3.1） */
export const offsetDays = z.number().int().min(0).max(27);

/** 月（1〜12）。年払いの更新月や給料月に使う */
export const month = z.number().int().min(1).max(12);

/** 年（1900〜9999）。domain の Year と同じ範囲 */
export const year = z.number().int().min(1900).max(9999);

/** 年月（給料月など、JST の年月。domain の PlainMonth と同じ範囲） */
export const plainMonth = z.strictObject({ year, month });
export type PlainMonth = z.infer<typeof plainMonth>;
