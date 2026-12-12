import { useCategorySetup } from "../state/categories/use-category-setup";
import { CategorySetupView } from "../ui/category-setup-view";
import { UnavailableView } from "../ui/status-view";

export const CategorySetupScreen = ({
  externalLabel,
  existingCategoryCount,
  onDone,
  onSkip,
  onOpenCategorySettings,
  onNotSetUp,
  onReload,
}: {
  readonly externalLabel: string;
  readonly existingCategoryCount: number;
  readonly onDone: () => Promise<void>;
  /** あとで登録する（要件 §5.9：スキップして後から登録できる） */
  readonly onSkip: () => void;
  readonly onOpenCategorySettings: () => void;
  readonly onNotSetUp: () => Promise<void>;
  readonly onReload: () => void;
}) => {
  const setup = useCategorySetup(onDone, onNotSetUp);

  if (setup.unavailableError !== null) {
    return <UnavailableView message={setup.unavailableError} onRetry={() => void setup.retry()} />;
  }

  return (
    <CategorySetupView
      rows={setup.drafts}
      externalLabel={externalLabel}
      alreadyRegisteredCount={existingCategoryCount}
      newName={setup.newName}
      addError={setup.addError}
      bannerError={setup.bannerError}
      bannerReload={setup.bannerReload}
      submitting={setup.submitting}
      onToggle={setup.toggle}
      onPaymentKind={setup.setPaymentKind}
      onNewName={setup.setNewName}
      onAdd={setup.add}
      onSubmit={() => void setup.submit()}
      onSkip={onSkip}
      onOpenCategorySettings={onOpenCategorySettings}
      onReload={onReload}
    />
  );
};
