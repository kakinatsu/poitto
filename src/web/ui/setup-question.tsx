// 初回セットアップの 1 問（要件 §5.9、ui-design §3.1・§6.1）。集中シェルで具体例と「分からないときの目安」を添える
import { formatShortDate } from "../format/date";
import { formatYen } from "../format/yen";
import { Banner } from "./feedback";
import { YenField } from "./fields";
import { PlusIcon, TrashIcon } from "./icons";
import { Button, Card, Note, TextField } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";

export type SetupQuestionKind =
  | "payday"
  | "salary"
  | "lunch"
  | "other"
  | "firstCycleOther"
  | "balances";

export type SetupBalancePlace = "main" | "debit" | "suica" | "paypay" | "cash";
export type SetupPlaceValues = Readonly<Record<SetupBalancePlace, string>>;
export type SetupPlaceErrors = Readonly<Record<SetupBalancePlace, string | null>>;

export type SetupCardRowView = {
  readonly key: string;
  readonly name: string;
  readonly unpaidText: string;
  readonly nameError: string | null;
  readonly unpaidError: string | null;
};

export type SetupProrationView = {
  readonly days: number;
  readonly targetDate: string;
  readonly cycleAmount: number;
  readonly amount: number;
};

export type SetupDeclarationView = {
  readonly lunch: {
    readonly dailyAmount: number;
    readonly weekdays: number;
    readonly amount: number;
  } | null;
  readonly total: number | null;
  readonly netBalance: number;
  readonly exceedsNetBalance: boolean;
};

const PLACE_FIELDS: readonly { readonly key: SetupBalancePlace; readonly label: string }[] = [
  { key: "main", label: "メイン口座" },
  { key: "debit", label: "デビット口座" },
  { key: "suica", label: "Suica" },
  { key: "paypay", label: "PayPay" },
  { key: "cash", label: "現金" },
];

const COPY = {
  payday: {
    title: "給料日は毎月何日ですか？",
    label: "毎月の給料日",
    example: "例：25",
    unknown:
      "日によって変わる場合は、いちばん多い日を入れてください。その月にない日（31日など）は月末日として扱います。",
  },
  salary: {
    title: "給料の手取りは、だいたいいくらですか？",
    label: "給料の手取り目安",
    example: "例：250,000",
    unknown:
      "給与明細の「差引支給額」です。毎月の精算で最初に出す金額になるだけなので、だいたいで大丈夫です。精算のたびに実際の額に直せます。",
  },
  lunch: {
    title: "平日の昼ごはんは、1 日いくらくらい使いますか？",
    label: "昼ごはんの 1 日の目安額",
    example: "例：600",
    unknown:
      "平日の昼ごはん専用の枠に使います。使わない場合は 0 円のままで大丈夫です。後から「設定 → 予算の枠」で変えられます。",
  },
  other: {
    title: "昼ごはん以外の変動費は、1 サイクルいくらくらい使いますか？",
    label: "昼ごはん以外の 1 サイクル予算",
    example: "例：38,000",
    unknown:
      "食費・日用品・外食・交通費など、昼ごはんと定期支出を除いた日々の買い物の予算です。迷ったら、先月の利用額くらいを入れてください。",
  },
  firstCycleOther: {
    title: "次の精算目安日までに、いくら使うつもりですか？",
    label: "初回サイクルの昼ごはん以外の額",
    example: "例：20,000",
    unknown:
      "初回だけ、給料日から始まらない半端な期間になるので、この期間に使うつもりの額を決めます。2 回目以降は 4 問目の額になります。",
  },
  balances: {
    title: "今の残高と、カードの未払い合計を入れてください",
    unknown:
      "残高は銀行アプリや電子マネーの画面に表示されている今の残高を入れます。多少のずれがあっても、次の精算で記録漏れとして調整されます。",
  },
} as const satisfies Record<SetupQuestionKind, unknown>;

type Props = {
  readonly kind: SetupQuestionKind;
  readonly number: number;
  readonly total: number;
  readonly value: string;
  readonly proration: SetupProrationView | null;
  readonly declaration: SetupDeclarationView | null;
  readonly places: SetupPlaceValues;
  readonly placeErrors: SetupPlaceErrors;
  readonly cards: readonly SetupCardRowView[];
  readonly canAddCard: boolean;
  readonly maxCards: number;
  readonly fieldError: string | null;
  readonly bannerError: string | null;
  readonly submitting: boolean;
  readonly onChange: (value: string) => void;
  readonly onChangePlace: (place: SetupBalancePlace, value: string) => void;
  readonly onAddCard: () => void;
  readonly onRemoveCard: (key: string) => void;
  readonly onChangeCardName: (key: string, name: string) => void;
  readonly onChangeCardUnpaid: (key: string, value: string) => void;
  readonly onBack: () => void;
  readonly onNext: () => void;
};

const renderProrationNote = (proration: SetupProrationView | null): string =>
  proration === null
    ? "参考の額を出せませんでした。次の精算目安日までに、昼ごはん以外に使うつもりの額を入れてください。"
    : `参考：日数で割った額です（今日から次回精算目安日 ${formatShortDate(proration.targetDate)} の前日までの ${proration.days} 日分：${formatYen(proration.cycleAmount)} × ${proration.days} ÷ 30 ＝ ${formatYen(proration.amount)}）。`;

/** 最後の問いで、使うつもりの額を、昼ごはんの自動の額と正味残高に並べて見せる */
const DeclarationSummary = ({ declaration }: { readonly declaration: SetupDeclarationView }) => (
  <div className="flex min-w-0 flex-col gap-2 rounded-control border border-border bg-surface-subtle p-3 text-sm text-text">
    <dl className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 flex-wrap justify-between gap-2">
        <dt>昼ごはん（自動）</dt>
        <dd className="font-bold">
          {declaration.lunch === null
            ? "登録のときに決まります"
            : `${formatYen(declaration.lunch.dailyAmount)} × 平日 ${declaration.lunch.weekdays} 日 ＝ ${formatYen(declaration.lunch.amount)}`}
        </dd>
      </div>
      <div className="flex min-w-0 flex-wrap justify-between gap-2">
        <dt>{declaration.lunch === null ? "合計（昼ごはんを除く）" : "合計"}</dt>
        <dd className="font-bold">
          {declaration.total === null ? "―" : formatYen(declaration.total)}
        </dd>
      </div>
      <div className="flex min-w-0 flex-wrap justify-between gap-2">
        <dt>今の正味残高（残高 − カードの未払い）</dt>
        <dd className="font-bold">{formatYen(declaration.netBalance)}</dd>
      </div>
    </dl>
    {declaration.exceedsNetBalance ? (
      <Banner
        tone="warning"
        message="使うつもりの額が、今の正味残高を超えています。このまま登録もできます。"
      />
    ) : null}
    <Note>家賃などの引き落としも、この残高から出ます。</Note>
  </div>
);

const renderSingleField = (props: Props) => {
  switch (props.kind) {
    case "payday": {
      const copy = COPY.payday;
      return (
        <TextField
          label={copy.label}
          placeholder={copy.example}
          value={props.value}
          onChange={props.onChange}
          inputMode="numeric"
          suffix="日"
          hint="1〜31 の整数で入力してください"
          error={props.fieldError}
          disabled={props.submitting}
        />
      );
    }
    case "salary": {
      const copy = COPY.salary;
      return (
        <YenField
          label={copy.label}
          placeholder={copy.example}
          value={props.value}
          onChange={props.onChange}
          error={props.fieldError}
          disabled={props.submitting}
        />
      );
    }
    case "lunch": {
      const copy = COPY.lunch;
      return (
        <YenField
          label={copy.label}
          placeholder={copy.example}
          value={props.value}
          onChange={props.onChange}
          error={props.fieldError}
          disabled={props.submitting}
        />
      );
    }
    case "other": {
      const copy = COPY.other;
      return (
        <YenField
          label={copy.label}
          placeholder={copy.example}
          value={props.value}
          onChange={props.onChange}
          error={props.fieldError}
          disabled={props.submitting}
        />
      );
    }
    case "firstCycleOther": {
      const copy = COPY.firstCycleOther;
      return (
        <YenField
          label={copy.label}
          placeholder={copy.example}
          value={props.value}
          onChange={props.onChange}
          error={props.fieldError}
          disabled={props.submitting}
        />
      );
    }
    case "balances":
      return null;
  }
};

export const SetupQuestion = (props: Props) => {
  const copy = COPY[props.kind];
  const isLast = props.number === props.total;

  return (
    <FocusShell
      title="初回セットアップ"
      step={{ current: props.number, total: props.total }}
      footer={
        <StickyActionBar
          {...(props.number > 1
            ? {
                secondaryLabel: "戻る",
                onSecondary: props.onBack,
                secondaryDisabled: props.submitting,
              }
            : {})}
          primaryLabel={
            props.submitting
              ? isLast
                ? "登録しています…"
                : "読み込んでいます…"
              : isLast
                ? "登録して次へ"
                : "次へ"
          }
          onPrimary={props.onNext}
          primaryDisabled={props.submitting}
        />
      }
    >
      <Note>
        はじめに {props.total} つだけ質問します（{props.number} / {props.total}）
      </Note>
      {props.bannerError === null ? null : <Banner tone="danger" message={props.bannerError} />}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          props.onNext();
        }}
      >
        <Card>
          <h2 className="break-words font-bold text-lg text-text">{copy.title}</h2>
          {/* 送信と読み直しが終わるまで、入力を止める */}
          <fieldset disabled={props.submitting} className="contents">
            {props.kind === "balances" ? (
              <>
                <Note>
                  口座や現金の今の残高を入れます。使っていない場所は 0 円のままで大丈夫です。
                </Note>
                {PLACE_FIELDS.map((field) => (
                  <YenField
                    key={field.key}
                    label={field.label}
                    placeholder="0"
                    value={props.places[field.key]}
                    error={props.placeErrors[field.key]}
                    disabled={props.submitting}
                    onChange={(text) => props.onChangePlace(field.key, text)}
                  />
                ))}
                <div className="flex min-w-0 flex-col gap-3 border-t border-border pt-3">
                  <h3 className="font-bold text-sm text-text">クレジットカード</h3>
                  <Note>
                    カードを使っている場合は追加してください。カード会社のアプリの「次回請求額」と「未確定の利用額」の合計を入れます。
                  </Note>
                  {props.cards.length > 0 ? (
                    <ul className="flex min-w-0 flex-col gap-3">
                      {props.cards.map((card, index) => (
                        <li
                          key={card.key}
                          className="flex min-w-0 flex-col gap-3 rounded-control border border-border bg-surface-subtle p-3"
                        >
                          <div className="flex min-w-0 items-center justify-between gap-2">
                            <span className="font-bold text-sm text-text">カード {index + 1}</span>
                            <button
                              type="button"
                              aria-label={`カード ${index + 1} を削除`}
                              disabled={props.submitting}
                              onClick={() => props.onRemoveCard(card.key)}
                              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-control border border-border-strong bg-surface px-3 py-2 font-medium text-danger text-xs disabled:opacity-50"
                            >
                              <TrashIcon size="sm" />
                              <span>削除</span>
                            </button>
                          </div>
                          <TextField
                            label="カード名"
                            placeholder="例：楽天カード"
                            maxLength={50}
                            value={card.name}
                            error={card.nameError}
                            disabled={props.submitting}
                            onChange={(name) => props.onChangeCardName(card.key, name)}
                          />
                          <YenField
                            label="未払い合計"
                            placeholder="例：40,000"
                            value={card.unpaidText}
                            error={card.unpaidError}
                            disabled={props.submitting}
                            onChange={(value) => props.onChangeCardUnpaid(card.key, value)}
                          />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="flex">
                    <Button
                      variant="secondary"
                      disabled={props.submitting || !props.canAddCard}
                      onClick={props.onAddCard}
                    >
                      <span className="inline-flex items-center justify-center gap-1.5">
                        <PlusIcon size="sm" />
                        <span>カードを追加</span>
                      </span>
                    </Button>
                  </div>
                  {props.canAddCard ? null : (
                    <Note>カードは最大 {props.maxCards} 枚まで登録できます。</Note>
                  )}
                </div>
              </>
            ) : (
              renderSingleField(props)
            )}
          </fieldset>
          {props.kind === "firstCycleOther" ? (
            <>
              <Note>{renderProrationNote(props.proration)}</Note>
              {props.declaration === null ? null : (
                <DeclarationSummary declaration={props.declaration} />
              )}
            </>
          ) : null}
          <Note>分からないとき：{copy.unknown}</Note>
        </Card>
      </form>
    </FocusShell>
  );
};
