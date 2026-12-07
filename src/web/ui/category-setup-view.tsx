// セットアップ直後のカテゴリの登録（要件 §5.9）
import { Button, Card, ErrorText, Heading, Note, Page, TextField, Toggle } from "./parts";

export type PaymentKindOption = "debit" | "external";

type Row = {
  readonly name: string;
  readonly paymentKind: PaymentKindOption;
  readonly selected: boolean;
};

type Props = {
  readonly rows: readonly Row[];
  /** 外部払いの表示名（例：Suica） */
  readonly externalLabel: string;
  readonly newName: string;
  readonly error: string | null;
  readonly submitting: boolean;
  readonly onToggle: (index: number) => void;
  readonly onPaymentKind: (index: number, kind: PaymentKindOption) => void;
  readonly onNewName: (name: string) => void;
  readonly onAdd: () => void;
  readonly onSubmit: () => void;
  readonly onSkip: () => void;
};

export const CategorySetupView = (props: Props) => {
  const paymentOptions = [
    { value: "debit", label: "デビット" },
    { value: "external", label: props.externalLabel },
  ] as const;
  return (
    <Page>
      <Card>
        <Heading>支出のカテゴリを選んでください</Heading>
        <Note>
          支出を記録するときに選ぶ分類です。使わないものはチェックを外してください。迷ったら、このまま進んで大丈夫です。
        </Note>
        <Note>
          右の切り替えは、そのカテゴリをふだん何で払うかです。記録するときに、ここで選んだ払い方が最初から選ばれます。
        </Note>
        {/* 保存と一覧の読み直しが終わるまで、入力を止める（保存中に外したカテゴリが、保存後も残って見えないように） */}
        <fieldset disabled={props.submitting} className="contents">
          <ul className="flex flex-col divide-y divide-border">
            {props.rows.map((row, index) => (
              <li key={row.name} className="flex items-center gap-3 py-2">
                <label className="flex flex-1 items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0"
                    checked={row.selected}
                    onChange={() => props.onToggle(index)}
                  />
                  <span>{row.name}</span>
                </label>
                <Toggle
                  options={paymentOptions}
                  value={row.paymentKind}
                  onChange={(kind) => props.onPaymentKind(index, kind)}
                />
              </li>
            ))}
          </ul>
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              props.onAdd();
            }}
          >
            <TextField
              label="ほかのカテゴリを足す"
              placeholder="例：趣味"
              value={props.newName}
              onChange={props.onNewName}
            />
            <Button type="submit" variant="secondary">
              足す
            </Button>
          </form>
        </fieldset>
        <ErrorText message={props.error} />
        {/* 狭い画面（320px）でも横にはみ出さないよう、縦に積む */}
        <span className="flex flex-col gap-2">
          <Button onClick={props.onSubmit} disabled={props.submitting}>
            {props.submitting ? "登録しています…" : "このカテゴリではじめる"}
          </Button>
          <Button variant="secondary" onClick={props.onSkip} disabled={props.submitting}>
            あとで登録する
          </Button>
        </span>
      </Card>
    </Page>
  );
};
