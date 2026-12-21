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
      proration={wizard.proration}
      places={wizard.places}
      placeErrors={wizard.placeErrors}
      cards={wizard.cards}
      canAddCard={wizard.canAddCard}
      maxCards={wizard.maxCards}
      fieldError={wizard.fieldError}
      bannerError={wizard.bannerError}
      submitting={wizard.submitting}
      loadingPeriod={wizard.loadingPeriod}
      onChange={wizard.change}
      onChangePlace={wizard.changePlace}
      onAddCard={wizard.addCard}
      onRemoveCard={wizard.removeCard}
      onChangeCardName={wizard.changeCardName}
      onChangeCardUnpaid={wizard.changeCardUnpaid}
      onBack={wizard.back}
      onNext={() => void wizard.next()}
    />
  );
};
