import { useCategorySetup } from "../state/categories/use-category-setup";
import { CategorySetupView } from "../ui/category-setup-view";

export const CategorySetupScreen = ({
  externalLabel,
  onDone,
  onSkip,
}: {
  readonly externalLabel: string;
  readonly onDone: () => Promise<void>;
  /** あとで登録する（要件 §5.9：スキップして後から登録できる） */
  readonly onSkip: () => void;
}) => {
  const setup = useCategorySetup(onDone);
  return (
    <CategorySetupView
      rows={setup.drafts}
      externalLabel={externalLabel}
      newName={setup.newName}
      error={setup.error}
      submitting={setup.submitting}
      onToggle={setup.toggle}
      onPaymentKind={setup.setPaymentKind}
      onNewName={setup.setNewName}
      onAdd={setup.add}
      onSubmit={() => void setup.submit()}
      onSkip={onSkip}
    />
  );
};
