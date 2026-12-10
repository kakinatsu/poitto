import { useState } from "react";
import { useExpenseForm } from "../state/dashboard/use-expense-form";
import type { ActiveCategory, DashboardData } from "../state/session/use-app-state";
import { BottomSheet } from "../ui/bottom-sheet";
import { DashboardView } from "../ui/dashboard-view";
import { CategoryPromptView, ExpenseFormView } from "../ui/expense-form-view";

type Props = {
  readonly dashboard: DashboardData;
  readonly categories: readonly ActiveCategory[];
  readonly onRecorded: () => Promise<void>;
  readonly onOpenCategorySetup: () => void;
};

export const DashboardScreen = ({
  dashboard,
  categories,
  onRecorded,
  onOpenCategorySetup,
}: Props) => {
  const [open, setOpen] = useState(false);
  const form = useExpenseForm(categories, dashboard.today, async () => {
    setOpen(false);
    await onRecorded();
  });
  const nameOf = new Map(categories.map((category) => [category.id, category.name]));
  return (
    <DashboardView
      today={dashboard.today}
      cycleStartedOn={dashboard.cycleStartedOn}
      settlementTargetDate={dashboard.settlementTargetDate}
      spendableRemaining={dashboard.spendableRemaining}
      pace={dashboard.pace}
      debitBalance={dashboard.debitTheoreticalBalance}
      external={dashboard.external}
      categoryLimits={dashboard.categoryRemaining.map((limit) => ({
        name: nameOf.get(limit.categoryId) ?? "",
        limit: limit.cycleLimit,
        remaining: limit.remaining,
        over: limit.over,
      }))}
      dailyCap={dashboard.dailyCap}
      onRecord={() => setOpen(true)}
      recorded={form.recorded}
      form={
        <BottomSheet open={open} busy={form.submitting} onClose={() => setOpen(false)}>
          {categories.length === 0 ? (
            <CategoryPromptView onOpen={onOpenCategorySetup} />
          ) : (
            <ExpenseFormView
              amountText={form.amountText}
              categories={categories}
              categoryId={form.categoryId}
              paymentKind={form.paymentKind}
              externalLabel={dashboard.external.label}
              memo={form.memo}
              error={form.error}
              occurredOn={form.occurredOn}
              today={dashboard.today}
              startedOn={dashboard.cycleStartedOn}
              onDate={form.setOccurredOn}
              submitting={form.submitting}
              onAmount={form.setAmountText}
              onCategory={form.selectCategory}
              onPaymentKind={form.setPaymentKind}
              onMemo={form.setMemo}
              onSubmit={() => void form.submit()}
            />
          )}
        </BottomSheet>
      }
    />
  );
};
