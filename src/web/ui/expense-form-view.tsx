// クイック記録シートの中身（要件 §5.2、ui-design §6.3）：支出の記録（途中補充は #57 で接続）
import { useState } from "react";
import { formatShortDate } from "../format/date";
import type { PaymentKindOption } from "./category-setup-view";
import { AccordionSection, ChipGroup, SegmentedToggle } from "./controls";
import { Banner, EmptyState } from "./feedback";
import { DateField, YenField } from "./fields";
import { Button, TextField } from "./parts";

type RecordMode = "expense" | "top_up";

type Props = {
  readonly amountText: string;
  readonly categories: readonly { readonly id: number; readonly name: string }[];
  readonly categoryId: number | null;
  readonly paymentKind: PaymentKindOption;
  readonly externalLabel: string;
  readonly occurredOn: string;
  readonly today: string;
  readonly cycleStartedOn: string;
  readonly memo: string;
  readonly amountError: string | null;
  readonly occurredOnError: string | null;
  readonly memoError: string | null;
  readonly bannerError: string | null;
  readonly submitting: boolean;
  readonly onAmount: (text: string) => void;
  readonly onCategory: (id: number) => void;
  readonly onPaymentKind: (kind: PaymentKindOption) => void;
  readonly onOccurredOn: (date: string) => void;
  readonly onMemo: (text: string) => void;
  readonly onOpenCategorySetup: () => void;
  readonly onSubmit: () => void;
};

export const ExpenseFormView = (props: Props) => {
  const [mode, setMode] = useState<RecordMode>("expense");

  const paymentText = props.paymentKind === "debit" ? "デビット" : props.externalLabel;
  const dateText = props.occurredOn === props.today ? "今日" : formatShortDate(props.occurredOn);
  const trimmedMemo = props.memo.trim();
  const memoText = trimmedMemo === "" ? "メモなし" : trimmedMemo;
  const detailSummary = `${paymentText} ・ ${dateText} ・ ${memoText}`;
  const detailBanner = props.occurredOnError ?? props.memoError;

  return (
    <div className="flex flex-col gap-4">
      <SegmentedToggle
        label="記録の種類"
        options={[
          { value: "expense", label: "支出" },
          { value: "top_up", label: "途中補充" },
        ]}
        value={mode}
        disabled={props.submitting}
        onChange={setMode}
      />

      {mode === "top_up" ? (
        <EmptyState
          title="途中補充の記録は準備中です"
          description="メイン口座 → デビット口座への途中補充の記録は今後の段階で追加します。支出の記録は「支出」タブから行えます。"
          action={{ label: "支出に戻る", onClick: () => setMode("expense") }}
        />
      ) : props.categories.length === 0 ? (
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
            {detailBanner === null ? null : <Banner tone="danger" message={detailBanner} />}
            <AccordionSection title={detailSummary} summary="変更" defaultOpen={false}>
              <SegmentedToggle
                label="支払方法"
                options={[
                  { value: "debit", label: "デビット" },
                  { value: "external", label: props.externalLabel },
                ]}
                value={props.paymentKind}
                disabled={props.submitting}
                onChange={props.onPaymentKind}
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
                hint="200 文字以内"
                error={props.memoError}
                disabled={props.submitting}
                onChange={props.onMemo}
              />
            </AccordionSection>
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
