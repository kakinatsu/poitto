// 初回セットアップの 1 問（要件 §5.9）。質問ごとに具体例と「分からないときの目安」を添える
import { formatYen, parseYen } from "../format/yen";
import { Button, Card, ErrorText, Heading, Note, Page, TextField } from "./parts";

export type SetupQuestionKind = "payday" | "salary" | "budget" | "balance";

const COPY = {
  payday: {
    title: "給料日は毎月何日ですか？",
    example: "例：25",
    unknown: "日によって変わる場合は、いちばん多い日を入れてください。",
    suffix: "日",
  },
  salary: {
    title: "給料の手取りは、だいたいいくらですか？",
    example: "例：250,000",
    unknown:
      "給与明細の「差引支給額」です。毎月の精算で最初に出す金額になるだけなので、だいたいで大丈夫です。精算のたびに実際の額に直せます。",
    suffix: "円",
  },
  budget: {
    title: "1 か月に、日々の買い物にいくら使いますか？",
    example: "例：50,000",
    unknown:
      "食費・日用品・外食など、デビットカードや Suica で払うものの合計の予算です。家賃などの決まった支払いは含めません。迷ったら、先月の利用額くらいを入れてください。",
    suffix: "円",
  },
  balance: {
    title: "今、デビットカードの口座にいくらありますか？",
    example: "例：20,000",
    unknown:
      "銀行アプリに出ている今の残高を、そのまま入れてください。最初のサイクルは、この額を「あと使える額」として始めます。",
    suffix: "円",
  },
} as const satisfies Record<SetupQuestionKind, unknown>;

type Props = {
  readonly kind: SetupQuestionKind;
  readonly number: number;
  readonly total: number;
  readonly value: string;
  /** 3 問目の答え。4 問目で、初期値がどこから来たかを示す */
  readonly budgetText: string;
  readonly error: string | null;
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
  return (
    <Page>
      <Note>
        はじめに {props.total} つだけ質問します（{props.number} / {props.total}）
      </Note>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          props.onNext();
        }}
      >
        <Card>
          <Heading>{copy.title}</Heading>
          {/* 送信と読み直しが終わるまで、入力を止める */}
          <fieldset disabled={props.submitting} className="contents">
            <TextField
              label={copy.example}
              value={props.value}
              onChange={props.onChange}
              inputMode="numeric"
              suffix={copy.suffix}
            />
          </fieldset>
          <Note>分からないとき：{copy.unknown}</Note>
          {props.kind === "balance" ? <Note>{budgetNote(props.budgetText)}</Note> : null}
          <ErrorText message={props.error} />
          <span className="flex gap-2">
            {props.number > 1 ? (
              <Button variant="secondary" onClick={props.onBack} disabled={props.submitting}>
                戻る
              </Button>
            ) : null}
            <Button type="submit" disabled={props.submitting}>
              {isLast ? "はじめる" : "次へ"}
            </Button>
          </span>
        </Card>
      </form>
    </Page>
  );
};
