import { PlainDate } from "./plain-date";

// 内閣府の2026・2027年表。PlainDate と同じ UNIX エポックからの日数。
// https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html
const holidays: ReadonlySet<number> = new Set([
  20454, // 2026-01-01
  20465, // 2026-01-12
  20495, // 2026-02-11
  20507, // 2026-02-23
  20532, // 2026-03-20
  20572, // 2026-04-29
  20576, // 2026-05-03
  20577, // 2026-05-04
  20578, // 2026-05-05
  20579, // 2026-05-06
  20654, // 2026-07-20
  20676, // 2026-08-11
  20717, // 2026-09-21
  20718, // 2026-09-22
  20719, // 2026-09-23
  20738, // 2026-10-12
  20760, // 2026-11-03
  20780, // 2026-11-23
  20819, // 2027-01-01
  20829, // 2027-01-11
  20860, // 2027-02-11
  20872, // 2027-02-23
  20898, // 2027-03-21
  20899, // 2027-03-22
  20937, // 2027-04-29
  20941, // 2027-05-03
  20942, // 2027-05-04
  20943, // 2027-05-05
  21018, // 2027-07-19
  21041, // 2027-08-11
  21081, // 2027-09-20
  21084, // 2027-09-23
  21102, // 2027-10-11
  21125, // 2027-11-03
  21145, // 2027-11-23
]);
export type DateRange = { readonly from: PlainDate; readonly to: PlainDate };
export const isWeekday = (date: PlainDate): boolean =>
  PlainDate.dayOfWeek(date) <= 5 && !holidays.has(date);
export const weekdaysBetween = ({ from, to }: DateRange): number => {
  if (from > to) return 0;
  const length = to - from + 1;
  const first = PlainDate.dayOfWeek(from);
  const tail = Array.from({ length: length % 7 }, (_, offset) => (first - 1 + offset) % 7).filter(
    (day) => day < 5,
  ).length;
  // 表の各項目は上記の実在する暦日。
  const excluded = Array.from(holidays).filter(
    (day) => day >= from && day <= to && PlainDate.dayOfWeek(day as PlainDate) <= 5,
  ).length;
  return Math.floor(length / 7) * 5 + tail - excluded;
};
