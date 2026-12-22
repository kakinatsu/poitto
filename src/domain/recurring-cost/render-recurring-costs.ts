import { PlainDate } from "../calendar/plain-date";
import { digits, literal } from "../statement/markdown-text";
import {
  annualReserveInstallment,
  type CostGroup,
  type RecurringCostDetails,
  type RecurringCostEntry,
} from "./recurring-cost";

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

/** 発生パターン・金額・引き落とし日。日付は、毎月・毎年・発生した月のどれかが行だけで分かるように書く */
const scheduleText = (cost: RecurringCostDetails): string => {
  switch (cost.kind) {
    case "fixed":
      return `毎月定額 | 毎月 ${digits(cost.amount)}円 | 引き落とし日：毎月${cost.chargeDay}日`;
    case "annual_reserve":
      return `年払い積立 | 年額 ${digits(cost.annualAmount)}円（月割り ${digits(annualReserveInstallment(cost.annualAmount))}円） | 引き落とし日：毎年${cost.renewalMonth}月${cost.chargeDay}日`;
    case "variable":
      return `毎月変動 | ${referenceText(cost.referenceAmount)} | 引き落とし日：毎月${cost.chargeDay}日`;
    case "occasional":
      return `不定期 | ${referenceText(cost.referenceAmount)} | 引き落とし日：発生した月の${cost.chargeDay}日`;
  }
};

const costText = (cost: RecurringCostDetails): string =>
  `- ${literal(cost.name)} | ${costGroupText(cost.costGroup)} | ${scheduleText(cost)}`;

const section = (title: string, costs: readonly RecurringCostDetails[]): readonly string[] => [
  "",
  `## ${title}（${costs.length}件）`,
  ...(costs.length === 0 ? ["- なし"] : costs.map(costText)),
];

const sum = (amounts: readonly number[]): number => amounts.reduce((total, n) => total + n, 0);

/** 1 か月あたりの、額が決まっている分。精算の下書きで最初から確定になる額と同じ（要件 §5.3-2） */
const confirmedMonthly = (cost: RecurringCostDetails): number => {
  switch (cost.kind) {
    case "fixed":
      return cost.amount;
    case "annual_reserve":
      return annualReserveInstallment(cost.annualAmount);
    case "variable":
    case "occasional":
      return 0;
  }
};

/** 1 か月あたりの合計。額が決まっている分と、目安でしかない分を混ぜない */
const totalLines = (costs: readonly RecurringCostDetails[]): readonly string[] => {
  const variable = costs.flatMap((cost) =>
    cost.kind === "variable" ? [cost.referenceAmount] : [],
  );
  const references = variable.filter((amount) => amount !== null);
  const withoutReference = variable.length - references.length;
  return [
    "",
    "## 1か月あたりの合計（使用中の分）",
    `- 額が決まっている分（毎月定額と、年払い積立の月割り）：${digits(sum(costs.map(confirmedMonthly)))}円`,
    `- 毎月変動の目安の合計：${digits(sum(references))}円${withoutReference === 0 ? "" : `（目安なしの ${withoutReference}件は含まない）`}`,
    "- 不定期の項目は、どちらにも含まない",
  ];
};

/**
 * 定期支出マスタの内容を、AI との相談に使う Markdown にする。
 * アプリを知らない AI が読むので、単位と用語の意味（要件 §4 用語）をファイルの中に書く。
 * 並びはマスタの並び順のまま。合計は表示のための数で、ほかの計算には使わない。
 */
export const renderRecurringCosts = (
  costs: readonly RecurringCostEntry[],
  today: PlainDate,
): string => {
  const active = costs.filter((cost) => cost.archivedAt === null);
  return [
    `# 定期支出マスタ（${PlainDate.toIsoString(today)} 時点）`,
    "",
    "家計アプリに登録している、決まった支払い（定期支出）の一覧です。日々の買い物、単発の大きな支払い、収入は含みません。",
    "",
    "## 読み方",
    "- 各行は「項目名 | 区分 | 発生パターン | 金額 | 引き落とし日」の順です。金額の単位は日本円です。",
    "- 毎月定額：毎月、同じ額を支払います。",
    "- 年払い積立：年に1回、年額をまとめて支払います。それに備えて、月割りの額（年額÷12、1円未満は切り上げ）を毎月取り分けています。",
    "- 毎月変動：毎月支払いますが、額は月によって変わります。目安は見込みの額で、実際に支払った額ではありません。",
    "- 不定期：支払いのない月があります。目安は、支払いがあるときの1回分の見込みの額です。",
    "- 引き落とし日：口座から引き落とされる日か、カードで決済される日です。その月にない日（31日など）は月末日です。",
    "- 区分の「最低返済」：借り入れや奨学金の、毎月の最低返済額です。残高と金利は登録していません。",
    ...section("使用中の定期支出", active),
    ...totalLines(active),
    ...section(
      "アーカイブ済み：解約や完済で、今は支払っていない定期支出",
      costs.filter((cost) => cost.archivedAt !== null),
    ),
  ].join("\n");
};
