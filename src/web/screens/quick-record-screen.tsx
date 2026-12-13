import { useState } from "react";

import { useExpenseForm } from "../state/dashboard/use-expense-form";
import type { ActiveCategory, DashboardData } from "../state/session/use-app-state";
import { SegmentedToggle } from "../ui/controls";
import { BottomSheet } from "../ui/dialog";
import { ExpenseFormView } from "../ui/expense-form-view";
import { Toast } from "../ui/feedback";
import { RecordEditorScreen } from "./record-editor-screen";

type Props = {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly dashboard: DashboardData;
  readonly categories: readonly ActiveCategory[];
  readonly onRecorded: () => Promise<void>;
  readonly onNavigate: (to: string) => void;
};

export const QuickRecordScreen = ({
  open,
  onClose,
  dashboard,
  categories,
  onRecorded,
  onNavigate,
}: Props) => {
  const [mode, setMode] = useState<"expense" | "top-up">("expense");
  const [topUpBusy, setTopUpBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const form = useExpenseForm(categories, dashboard.today, dashboard.cycleStartedOn, onRecorded);
  const close = () => {
    setMode("expense");
    onClose();
  };
  return (
    <>
      <BottomSheet
        open={open}
        title="記録する"
        dismissible={!form.submitting && !topUpBusy}
        onClose={close}
      >
        <SegmentedToggle
          label="記録の種類"
          options={[
            { value: "expense", label: "支出" },
            { value: "top-up", label: "途中補充" },
          ]}
          value={mode}
          onChange={setMode}
          disabled={form.submitting || topUpBusy}
        />
        {mode === "expense" ? (
          <ExpenseFormView
            amountText={form.amountText}
            categories={categories}
            categoryId={form.categoryId}
            paymentKind={form.paymentKind}
            externalLabel={dashboard.external.label}
            occurredOn={form.occurredOn}
            today={dashboard.today}
            cycleStartedOn={dashboard.cycleStartedOn}
            memo={form.memo}
            amountError={form.amountError}
            occurredOnError={form.occurredOnError}
            memoError={form.memoError}
            bannerError={form.bannerError}
            submitting={form.submitting}
            onAmount={form.setAmountText}
            onCategory={form.selectCategory}
            onPaymentKind={form.setPaymentKind}
            onOccurredOn={form.setOccurredOn}
            onMemo={form.setMemo}
            onOpenCategorySetup={() => {
              close();
              onNavigate("/settings/categories");
            }}
            onSubmit={() => {
              void (async () => {
                const ok = await form.submit();
                if (ok) {
                  setNotice(null);
                  close();
                }
              })();
            }}
          />
        ) : null}
        <RecordEditorScreen
          visible={mode === "top-up"}
          row={null}
          dashboard={dashboard}
          categories={categories}
          onBusy={setTopUpBusy}
          onTransition={(to) => {
            close();
            void onRecorded().then(() => onNavigate(to));
          }}
          onReload={() => void onRecorded()}
          onDone={() => {
            close();
            setNotice("途中補充を記録しました");
            void onRecorded();
          }}
        />
      </BottomSheet>
      <Toast
        message={notice ?? form.recordedMessage}
        onDismiss={() => {
          setNotice(null);
          form.dismissRecorded();
        }}
      />
    </>
  );
};
