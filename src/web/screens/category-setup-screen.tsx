import { useCategorySetup } from "../state/categories/use-category-setup";
import { CategorySetupView } from "../ui/category-setup-view";

export const CategorySetupScreen = ({
  externalLabel,
  onDone,
}: {
  readonly externalLabel: string;
  readonly onDone: () => Promise<void>;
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
    />
  );
};
