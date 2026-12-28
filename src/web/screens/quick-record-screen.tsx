import { useExpenseForm } from "../state/dashboard/use-expense-form";
import type { ActiveCategory, DashboardData } from "../state/session/use-app-state";
import { BottomSheet } from "../ui/dialog";
import { ExpenseFormView } from "../ui/expense-form-view";
import { Toast } from "../ui/feedback";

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
  const form = useExpenseForm(categories, dashboard.today, dashboard.cycleStartedOn, onRecorded);
  return (
    <>
      <BottomSheet open={open} title="記録する" dismissible={!form.submitting} onClose={onClose}>
        <ExpenseFormView
          amountText={form.amountText}
          pointsText={form.pointsText}
          paidAmount={form.paidAmount}
          categories={categories}
          categoryId={form.categoryId}
          occurredOn={form.occurredOn}
          today={dashboard.today}
          cycleStartedOn={dashboard.cycleStartedOn}
          memo={form.memo}
          fromSavings={form.fromSavings}
          amountError={form.amountError}
          pointsError={form.pointsError}
          occurredOnError={form.occurredOnError}
          memoError={form.memoError}
          bannerError={form.bannerError}
          submitting={form.submitting}
          onAmount={form.setAmountText}
          onPoints={form.setPointsText}
          onCategory={form.selectCategory}
          onOccurredOn={form.setOccurredOn}
          onMemo={form.setMemo}
          onFromSavings={form.setFromSavings}
          onOpenCategorySetup={() => {
            onClose();
            onNavigate("/settings/categories");
          }}
          onSubmit={() => {
            void (async () => {
              const ok = await form.submit();
              if (ok) {
                onClose();
              }
            })();
          }}
        />
      </BottomSheet>
      <Toast
        message={form.recordedMessage}
        onDismiss={() => {
          form.dismissRecorded();
        }}
      />
    </>
  );
};
