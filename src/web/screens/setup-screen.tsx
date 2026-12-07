import { useSetupWizard } from "../state/setup/use-setup-wizard";
import { SetupQuestion } from "../ui/setup-question";

export const SetupScreen = ({ onDone }: { readonly onDone: () => Promise<void> }) => {
  const wizard = useSetupWizard(onDone);
  return (
    <SetupQuestion
      kind={wizard.step}
      number={wizard.number}
      total={wizard.total}
      value={wizard.value}
      budgetText={wizard.budgetText}
      error={wizard.error}
      submitting={wizard.submitting}
      onChange={wizard.change}
      onBack={wizard.back}
      onNext={() => void wizard.next()}
    />
  );
};
