// 支出の記録欄（要件 §5.2）。金額とカテゴリだけで記録できる
import { formatYen } from "../format/yen";
import type { PaymentKindOption } from "./category-setup-view";
import { Button, Card, ErrorText, SuccessText, TextField, Toggle } from "./parts";

type Props = {
  readonly amountText: string;
  readonly categories: readonly { readonly id: number; readonly name: string }[];
  readonly categoryId: number | null;
  readonly paymentKind: PaymentKindOption;
  readonly externalLabel: string;
  readonly memo: string;
  readonly error: string | null;
  readonly recorded: { readonly amount: number; readonly categoryName: string } | null;
  readonly submitting: boolean;
  readonly onAmount: (text: string) => void;
  readonly onCategory: (id: number) => void;
  readonly onPaymentKind: (kind: PaymentKindOption) => void;
  readonly onMemo: (text: string) => void;
  readonly onSubmit: () => void;
};

export const ExpenseFormView = (props: Props) => (
  <form
    onSubmit={(event) => {
      event.preventDefault();
      props.onSubmit();
    }}
  >
    {/* 送信中は入力欄をすべて止める。送信の成功で入力を空にするので、送信中に打った次の入力が消えないようにする */}
    <fieldset disabled={props.submitting} className="contents">
      <Card>
        <h2 className="font-bold">支出を記録する</h2>
        <TextField
          label="金額"
          placeholder="例：1,200"
          value={props.amountText}
          onChange={props.onAmount}
          inputMode="numeric"
          suffix="円"
        />
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm">カテゴリ</legend>
          <span className="flex flex-wrap gap-2">
            {props.categories.map((category) => (
              <button
                key={category.id}
                type="button"
                aria-pressed={category.id === props.categoryId}
                onClick={() => props.onCategory(category.id)}
                className={
                  category.id === props.categoryId
                    ? "rounded-control bg-primary px-3 py-2 text-on-primary"
                    : "rounded-control border border-border bg-surface px-3 py-2"
                }
              >
                {category.name}
              </button>
            ))}
          </span>
        </fieldset>
        <span className="flex items-center justify-between gap-2">
          <span className="text-sm">払い方</span>
          <Toggle
            options={[
              { value: "debit", label: "デビット" },
              { value: "external", label: props.externalLabel },
            ]}
            value={props.paymentKind}
            onChange={props.onPaymentKind}
          />
        </span>
        <TextField label="メモ（なくてもよい）" value={props.memo} onChange={props.onMemo} />
        <ErrorText message={props.error} />
        <SuccessText
          message={
            props.recorded === null
              ? null
              : `${formatYen(props.recorded.amount)}（${props.recorded.categoryName}）を記録しました。`
          }
        />
        <span className="flex">
          <Button type="submit" disabled={props.submitting}>
            {props.submitting ? "記録しています…" : "記録する"}
          </Button>
        </span>
      </Card>
    </fieldset>
  </form>
);

/** カテゴリが 0 件のときに、記録欄の代わりに出す（要件 §5.9：カテゴリの登録は後回しにできる） */
export const CategoryPromptView = ({ onOpen }: { readonly onOpen: () => void }) => (
  <Card>
    <h2 className="font-bold">支出を記録する</h2>
    <p className="text-sm">
      支出を記録するには、先にカテゴリ（食費・日用品などの分類）を登録してください。
    </p>
    <span className="flex">
      <Button onClick={onOpen}>カテゴリを登録する</Button>
    </span>
  </Card>
);
