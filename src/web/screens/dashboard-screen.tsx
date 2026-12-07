import type { Category } from "../../contract/category";
import type { GetDashboardResponse } from "../../contract/dashboard";
import { useExpenseForm } from "../state/dashboard/use-expense-form";
import { DashboardView } from "../ui/dashboard-view";
import { ExpenseFormView } from "../ui/expense-form-view";

type Props = {
  readonly dashboard: GetDashboardResponse;
  readonly categories: readonly Category[];
  readonly onRecorded: () => Promise<void>;
};

export const DashboardScreen = ({ dashboard, categories, onRecorded }: Props) => {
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
      }
    />
  );
};
