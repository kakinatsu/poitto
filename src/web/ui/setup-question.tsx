// 初回セットアップの 1 問（要件 §5.9、ui-design §3.1・§6.1）。集中シェルで具体例と「分からないときの目安」を添える
import { formatYen, parseYen } from "../format/yen";
import { Banner } from "./feedback";
import { YenField } from "./fields";
import { Card, Note, TextField } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";

export type SetupQuestionKind = "payday" | "salary" | "budget" | "balance";

const COPY = {
  payday: {
    title: "給料日は毎月何日ですか？",
    label: "毎月の給料日",
    example: "例：25",
    unknown: "日によって変わる場合は、いちばん多い日を入れてください。",
  },
  salary: {
    title: "給料の手取りは、だいたいいくらですか？",
    label: "給料の手取り目安",
    example: "例：250,000",
    unknown:
      "給与明細の「差引支給額」です。毎月の精算で最初に出す金額になるだけなので、だいたいで大丈夫です。精算のたびに実際の額に直せます。",
  },
  budget: {
    title: "1 か月に、日々の買い物にいくら使いますか？",
    label: "1 か月の変動費予算",
    example: "例：50,000",
    unknown:
      "食費・日用品・外食など、デビットカードや Suica で払うものの合計の予算です。家賃などの決まった支払いは含めません。迷ったら、先月の利用額くらいを入れてください。",
  },
  balance: {
    title: "今、デビットカードの口座にいくらありますか？",
    label: "現在のデビット口座残高",
    example: "例：20,000",
    unknown:
      "銀行アプリに出ている今の残高を、そのまま入れてください。最初のサイクルは、この額を「あと使える額」として始めます。",
  },
} as const satisfies Record<SetupQuestionKind, unknown>;

type Props = {
  readonly kind: SetupQuestionKind;
  readonly number: number;
  readonly total: number;
  readonly value: string;
  /** 3 問目の答え。4 問目で、初期値がどこから来たかを示す */
  readonly budgetText: string;
  readonly fieldError: string | null;
  readonly bannerError: string | null;
  readonly submitting: boolean;
  readonly onChange: (value: string) => void;
  readonly onBack: () => void;
  readonly onNext: () => void;
};

const budgetNote = (budgetText: string) => {
  const parsed = parseYen(budgetText);
  return parsed.ok
    ? `分からなければ、そのまま進んでください。前の質問の ${formatYen(parsed.value)} で始めます。`
    : null;
};

export const SetupQuestion = (props: Props) => {
  const copy = COPY[props.kind];
  const isLast = props.number === props.total;
  const noteForBalance = props.kind === "balance" ? budgetNote(props.budgetText) : null;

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
          primaryLabel={props.submitting ? "登録しています…" : isLast ? "登録して次へ" : "次へ"}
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
            {props.kind === "payday" ? (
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
            ) : (
              <YenField
                label={copy.label}
                placeholder={copy.example}
                value={props.value}
                onChange={props.onChange}
                error={props.fieldError}
                disabled={props.submitting}
              />
            )}
          </fieldset>
          <Note>分からないとき：{copy.unknown}</Note>
          {noteForBalance === null ? null : <Note>{noteForBalance}</Note>}
        </Card>
      </form>
    </FocusShell>
  );
};
