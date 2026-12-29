// クイック記録シートの中身（要件 §5.2、ui-design §6.3）：支出の記録（支払い方法なし・ポイント欄あり）
import { ChipGroup, SwitchRow } from "./controls";
import { Banner, EmptyState } from "./feedback";
import { DateField, YenField } from "./fields";
import { Button, TextField } from "./parts";
import { PointsField } from "./points-field";

type Props = {
  readonly amountText: string;
  readonly pointsText: string;
  readonly paidAmount: number | null;
  readonly categories: readonly { readonly id: number; readonly name: string }[];
  readonly categoryId: number | null;
  readonly occurredOn: string;
  readonly today: string;
  readonly cycleStartedOn: string;
  readonly memo: string;
  readonly fromSavings: boolean;
  readonly amountError: string | null;
  readonly pointsError: string | null;
  readonly occurredOnError: string | null;
  readonly memoError: string | null;
  readonly bannerError: string | null;
  readonly submitting: boolean;
  readonly onAmount: (text: string) => void;
  readonly onPoints: (text: string) => void;
  readonly onCategory: (id: number) => void;
  readonly onOccurredOn: (date: string) => void;
  readonly onMemo: (text: string) => void;
  readonly onFromSavings: (checked: boolean) => void;
  readonly onOpenCategorySetup: () => void;
  readonly onSubmit: () => void;
};

export const ExpenseFormView = (props: Props) => {
  return (
    <div className="flex flex-col gap-4">
      {props.categories.length === 0 ? (
        <EmptyState
          title="カテゴリが未登録です"
          description="支出を記録するには、先にカテゴリ（食費・日用品などの分類）を登録してください。"
          action={{ label: "先にカテゴリを登録する", onClick: props.onOpenCategorySetup }}
        />
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            props.onSubmit();
          }}
        >
          {/* 送信中は入力欄をすべて止め、二重送信を防ぐ（ui-design §5.3） */}
          <fieldset disabled={props.submitting} className="flex min-w-0 flex-col gap-4">
            {props.bannerError === null ? null : (
              <Banner tone="danger" message={props.bannerError} />
            )}
            <YenField
              label="金額"
              placeholder="例：1,200"
              value={props.amountText}
              error={props.amountError}
              disabled={props.submitting}
              onChange={props.onAmount}
            />
            <ChipGroup
              legend="カテゴリ"
              options={props.categories.map((category) => ({
                value: category.id,
                label: category.name,
              }))}
              value={props.categoryId}
              disabled={props.submitting}
              onChange={props.onCategory}
            />
            <DateField
              label="発生日"
              value={props.occurredOn}
              min={props.cycleStartedOn}
              max={props.today}
              error={props.occurredOnError}
              disabled={props.submitting}
              onChange={props.onOccurredOn}
            />
            <TextField
              label="メモ（任意）"
              value={props.memo}
              maxLength={200}
              error={props.memoError}
              disabled={props.submitting}
              onChange={props.onMemo}
            />
            <PointsField
              value={props.pointsText}
              paidAmount={props.paidAmount}
              error={props.pointsError}
              disabled={props.submitting}
              onChange={props.onPoints}
            />
            <SwitchRow
              label="貯金から出す"
              {...(props.fromSavings ? { description: "精算で貯金口座から戻します" } : {})}
              checked={props.fromSavings}
              disabled={props.submitting}
              onChange={props.onFromSavings}
            />
            <div className="flex">
              <Button type="submit" disabled={props.submitting}>
                {props.submitting ? "記録しています…" : "記録する"}
              </Button>
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
};
