// 支出の記録欄（要件 §5.2）。金額とカテゴリだけで記録できる

import type { PaymentKindOption } from "./category-setup-view";
import { Button, Card, ErrorText, TextField, Toggle } from "./parts";

type Props = {
  readonly amountText: string;
  readonly categories: readonly { readonly id: number; readonly name: string }[];
  readonly categoryId: number | null;
  readonly paymentKind: PaymentKindOption;
  readonly externalLabel: string;
  readonly memo: string;
  readonly error: string | null;
  readonly occurredOn: string;
  readonly today: string;
  readonly startedOn: string;
  readonly onDate: (date: string) => void;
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
                    ? "min-h-11 max-w-full rounded-pill bg-primary px-3 py-2 text-on-primary"
                    : "min-h-11 max-w-full rounded-pill border border-border-strong bg-surface px-3 py-2"
                }
              >
                {category.name}
              </button>
            ))}
          </span>
        </fieldset>
        <details className="rounded-control bg-surface-subtle p-3">
          <summary className="min-h-11 cursor-pointer py-2">
            {props.paymentKind === "debit" ? "デビット" : props.externalLabel} ・{" "}
            {props.occurredOn === props.today ? "今日" : props.occurredOn} ・{" "}
            {props.memo || "メモなし"}　変更
          </summary>
          <div className="flex flex-col gap-3">
            <span className="flex flex-col gap-2">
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
            <TextField
              label="メモ（なくてもよい）"
              maxLength={200}
              value={props.memo}
              onChange={props.onMemo}
            />
            <label className="flex flex-col gap-2">
              発生日
              <input
                required
                type="date"
                className="min-h-11 rounded-control border border-border-strong bg-surface px-3"
                min={props.startedOn}
                max={props.today}
                value={props.occurredOn}
                onChange={(event) => props.onDate(event.target.value)}
              />
            </label>
          </div>
        </details>
        <ErrorText message={props.error} />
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
