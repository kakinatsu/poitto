import { useState } from "react";
import { useExpenseForm } from "../state/dashboard/use-expense-form";
import type { ActiveCategory, DashboardData } from "../state/session/use-app-state";
import { DashboardView } from "../ui/dashboard-view";
import { BottomSheet } from "../ui/dialog";
import { ExpenseFormView } from "../ui/expense-form-view";
import type { NavTab } from "../ui/shell";

type Props = {
  readonly dashboard: DashboardData;
  readonly categories: readonly ActiveCategory[];
  readonly onRecorded: () => Promise<void>;
  readonly onNavigate: (to: string) => void;
};

const pathForTab = (tab: NavTab): string => {
  switch (tab) {
    case "home":
      return "/";
    case "records":
      return "/records";
    case "settlements":
      return "/settlements";
    case "settings":
      return "/settings";
  }
};

export const DashboardScreen = ({ dashboard, categories, onRecorded, onNavigate }: Props) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  const form = useExpenseForm(categories, dashboard.today, dashboard.cycleStartedOn, onRecorded);
  const nameOf = new Map(categories.map((category) => [category.id, category.name]));

  return (
    <DashboardView
      cycleStartedOn={dashboard.cycleStartedOn}
      settlementTargetDate={dashboard.settlementTargetDate}
      spendableRemaining={dashboard.spendableRemaining}
      pace={dashboard.pace}
      debitBalance={dashboard.debitTheoreticalBalance}
      external={dashboard.external}
      categoryLimits={dashboard.categoryRemaining.map((limit) => ({
        id: limit.categoryId,
        name: nameOf.get(limit.categoryId) ?? "",
        limit: limit.cycleLimit,
        remaining: limit.remaining,
        over: limit.over,
      }))}
      dailyCap={dashboard.dailyCap}
      recorded={form.recorded}
      onDismissRecorded={form.dismissRecorded}
      onNavigateTab={(tab) => onNavigate(pathForTab(tab))}
      onOpenQuickRecord={() => setSheetOpen(true)}
      onOpenSettlement={() => onNavigate("/settlement/wizard")}
      quickRecordSheet={
        <BottomSheet
          open={sheetOpen}
          title="記録する"
          dismissible={!form.submitting}
          onClose={() => setSheetOpen(false)}
        >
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
              setSheetOpen(false);
              onNavigate("/settings/categories");
            }}
            onSubmit={() => {
              void (async () => {
                const ok = await form.submit();
                if (ok) {
                  setSheetOpen(false);
                }
              })();
            }}
          />
        </BottomSheet>
      }
    />
  );
};
