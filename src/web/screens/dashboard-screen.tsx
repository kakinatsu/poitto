import { useExpenseForm } from "../state/dashboard/use-expense-form";
import type { ActiveCategory, DashboardData } from "../state/session/use-app-state";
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
  const form = useExpenseForm(categories, onRecorded);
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
      form={
        categories.length === 0 ? (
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
            recorded={form.recorded}
            submitting={form.submitting}
            onAmount={form.setAmountText}
            onCategory={form.selectCategory}
            onPaymentKind={form.setPaymentKind}
            onMemo={form.setMemo}
            onSubmit={() => void form.submit()}
          />
        )
      }
    />
  );
};
