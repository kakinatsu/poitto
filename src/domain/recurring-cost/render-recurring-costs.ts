import { PlainDate } from "../calendar/plain-date";
import { digits, literal } from "../statement/markdown-text";
import {
  type CostGroup,
  type RecurringCostDetails,
  type RecurringCostEntry,
  reserveInstallment,
} from "./recurring-cost";
import { nextChargeOnOrAfter } from "./reserve-schedule";

const costGroupText = (group: CostGroup): string => {
  switch (group) {
    case "living":
      return "生活費";
    case "subscription":
      return "サブスク";
    case "debt_minimum":
      return "最低返済";
    case "other":
      return "その他";
  }
};

const referenceText = (amount: number | null): string =>
  amount === null ? "目安なし" : `目安 ${digits(amount)}円`;

const nextChargeText = (date: PlainDate | null): string =>
  date === null
    ? "範囲外"
    : `次は${PlainDate.year(date)}年${PlainDate.month(date)}月${PlainDate.day(date)}日`;

/** 発生パターン・金額・引き落とし日。日付は、毎月・毎年・次回・発生した月のどれかが行だけで分かるように書く */
const scheduleText = (cost: RecurringCostDetails, today: PlainDate): string => {
  switch (cost.kind) {
    case "fixed":
      return `毎月定額 | 毎月 ${digits(cost.amount)}円 | 引き落とし日：毎月${cost.chargeDay}日`;
    case "annual_reserve":
      return cost.schedule.intervalMonths === 12
        ? `年払い | 年額 ${digits(cost.chargeAmount)}円 | 引き落とし日：毎年${cost.schedule.renewalMonth}月${cost.chargeDay}日`
        : `まとめ払い | ${cost.schedule.intervalMonths}か月ごとに ${digits(cost.chargeAmount)}円 | 引き落とし日：${nextChargeText(nextChargeOnOrAfter(cost.schedule, cost.chargeDay, today))}`;
    case "variable":
      return `毎月変動 | ${referenceText(cost.referenceAmount)} | 引き落とし日：毎月${cost.chargeDay}日`;
    case "occasional":
      return `不定期 | ${referenceText(cost.referenceAmount)} | 引き落とし日：発生した月の${cost.chargeDay}日`;
  }
};

const costText = (cost: RecurringCostDetails, today: PlainDate): string =>
  `- ${literal(cost.name)} | ${costGroupText(cost.costGroup)} | ${scheduleText(cost, today)}`;

const sum = (amounts: readonly number[]): number => amounts.reduce((total, n) => total + n, 0);

/** 登録した額をそのまま足す。毎月の額・1 年分の額・まとめ払いの月割り積立・目安額は、意味が違うので混ぜない */
const totalLines = (costs: readonly RecurringCostDetails[]): readonly string[] => {
  const fixed = costs.flatMap((cost) => (cost.kind === "fixed" ? [cost.amount] : []));
  const annual = costs.flatMap((cost) =>
    cost.kind === "annual_reserve" && cost.schedule.intervalMonths === 12
      ? [cost.chargeAmount]
      : [],
  );
  const multiMonth = costs.flatMap((cost) =>
    cost.kind === "annual_reserve" && cost.schedule.intervalMonths !== 12
      ? [reserveInstallment(cost.chargeAmount, cost.schedule.intervalMonths)]
      : [],
  );
  const variable = costs.flatMap((cost) =>
    cost.kind === "variable" ? [cost.referenceAmount] : [],
  );
  const references = variable.filter((amount) => amount !== null);
  const withoutReference = variable.length - references.length;
  return [
    "",
    "## 合計",
    `- 毎月定額の合計（1か月分）：${digits(sum(fixed))}円`,
    `- 年払いの合計（1年分）：${digits(sum(annual))}円`,
    ...(multiMonth.length === 0
      ? []
      : [`- まとめ払いの積立の合計（1か月分）：${digits(sum(multiMonth))}円`]),
    `- 毎月変動の目安の合計（1か月分）：${digits(sum(references))}円${withoutReference === 0 ? "" : `（目安なしの ${withoutReference}件は含まない）`}`,
    "- 不定期の項目は、どの合計にも含まない",
  ];
};

/**
 * 定期支出マスタの内容を、AI との相談に使う Markdown にする。
 * アプリを知らない AI が読むので、単位と用語の意味（要件 §4 用語）をファイルの中に書く。
 * 使用中の定期支出だけを、登録した額のまま、マスタの並び順で載せる。
 * 合計は表示のための数で、ほかの計算には使わない。
 */
export const renderRecurringCosts = (
  costs: readonly RecurringCostEntry[],
  today: PlainDate,
): string => {
  const active = costs.filter((cost) => cost.archivedAt === null);
  return [
    `# 定期支出マスタ（${PlainDate.toIsoString(today)} 時点）`,
    "",
    "家計アプリに登録している、決まった支払い（定期支出）の一覧です。日々の買い物、単発の大きな支払い、収入、解約や完済をしたものは含みません。",
    "",
    "## 読み方",
    "- 各行は「項目名 | 区分 | 発生パターン | 金額 | 引き落とし日」の順です。金額の単位は日本円です。",
    "- 毎月定額：毎月、同じ額を支払います。",
    "- 年払い：年に1回、年額をまとめて支払います。",
    "- まとめ払い：決まった間隔（2〜60か月ごと）で1回分をまとめて支払い、毎月均して積み立てます。",
    "- 毎月変動：毎月支払いますが、額は月によって変わります。目安は見込みの額で、実際に支払った額ではありません。",
    "- 不定期：支払いのない月があります。目安は、支払いがあるときの1回分の見込みの額です。",
    "- 引き落とし日：口座から引き落とされる日か、カードで決済される日です。その月にない日（31日など）は月末日です。",
    "- 区分の「最低返済」：借り入れや奨学金の、毎月の最低返済額です。残高と金利は登録していません。",
    "",
    `## 定期支出（${active.length}件）`,
    ...(active.length === 0 ? ["- なし"] : active.map((cost) => costText(cost, today))),
    ...totalLines(active),
  ].join("\n");
};
