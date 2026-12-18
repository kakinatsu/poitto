import { type BudgetBoxOption, useCategorySetup } from "../state/categories/use-category-setup";
import { CategorySetupView } from "../ui/category-setup-view";
import { UnavailableView } from "../ui/status-view";

export const CategorySetupScreen = ({
  budgetBoxes,
  existingCategoryCount,
  onDone,
  onSkip,
  onOpenCategorySettings,
  onNotSetUp,
  onReload,
}: {
  readonly budgetBoxes: readonly BudgetBoxOption[];
  readonly existingCategoryCount: number;
  readonly onDone: () => Promise<void>;
  /** あとで登録する（要件 §5.9：スキップして後から登録できる） */
  readonly onSkip: () => void;
  readonly onOpenCategorySettings: () => void;
  readonly onNotSetUp: () => Promise<void>;
  readonly onReload: () => void;
}) => {
  const setup = useCategorySetup(budgetBoxes, onDone, onNotSetUp);

  if (setup.unavailableError !== null) {
    return <UnavailableView message={setup.unavailableError} onRetry={() => void setup.retry()} />;
  }

  return (
    <CategorySetupView
      rows={setup.drafts}
      budgetBoxes={budgetBoxes}
      alreadyRegisteredCount={existingCategoryCount}
      newName={setup.newName}
      addError={setup.addError}
      bannerError={setup.bannerError}
      bannerReload={setup.bannerReload}
      submitting={setup.submitting}
      onToggle={setup.toggle}
      onBudgetBox={setup.setBudgetBoxId}
      onNewName={setup.setNewName}
      onAdd={setup.add}
      onSubmit={() => void setup.submit()}
      onSkip={onSkip}
      onOpenCategorySettings={onOpenCategorySettings}
      onReload={onReload}
    />
  );
};
