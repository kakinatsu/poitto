import { useSetupWizard } from "../state/setup/use-setup-wizard";
import { SetupQuestion } from "../ui/setup-question";
import { UnavailableView } from "../ui/status-view";

export const SetupScreen = ({
  onDone,
  onAlreadySetUp,
}: {
  readonly onDone: () => Promise<void>;
  readonly onAlreadySetUp: () => Promise<void>;
}) => {
  const wizard = useSetupWizard(onDone, onAlreadySetUp);

  if (wizard.unavailableError !== null) {
    return (
      <UnavailableView message={wizard.unavailableError} onRetry={() => void wizard.retry()} />
    );
  }

  return (
    <SetupQuestion
      kind={wizard.step}
      number={wizard.number}
      total={wizard.total}
      value={wizard.value}
      budgetText={wizard.budgetText}
      fieldError={wizard.fieldError}
      bannerError={wizard.bannerError}
      submitting={wizard.submitting}
      onChange={wizard.change}
      onBack={wizard.back}
      onNext={() => void wizard.next()}
    />
  );
};
