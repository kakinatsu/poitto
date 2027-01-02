import { type DraftStep, useSettlementWizard } from "../state/settlement/use-settlement-wizard";
import { SettlementWizardView } from "../ui/settlement-wizard-view";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNavigate: (to: string, replace?: boolean) => void;
};

/** ステップバーから選べるのは下書きのステップ（1〜4）だけ。Step 5 は確定のあとに出る */
const toDraftStep = (step: number): DraftStep | null =>
  step === 1 || step === 2 || step === 3 || step === 4 ? step : null;

export const SettlementWizardScreen = ({ onAppStateChanged, onNavigate }: Props) => {
  const wizard = useSettlementWizard(onAppStateChanged, onNavigate);

  if (wizard.unavailableOverlay !== null) {
    return (
      <UnavailableView message={wizard.unavailableOverlay} onRetry={wizard.retryFromUnavailable} />
    );
  }

  if (wizard.phase === "loading") {
    return <LoadingView message="精算の下書きを読み込んでいます…" />;
  }

  if (wizard.phase === "unavailable") {
    return (
      <UnavailableView
        message={wizard.loadError ?? "精算の下書きを読み込めませんでした。"}
        onRetry={wizard.reloadWizard}
      />
    );
  }

  const { draft, step1, step2, step3, completed } = wizard;
  if (draft === null || step1 === null || step2 === null || step3 === null) {
    return <LoadingView message="精算の下書きを読み込んでいます…" />;
  }

  const preview = draft.preview;

  return (
    <SettlementWizardView
      activeStep={wizard.activeStep}
      busy={wizard.busy}
      bannerError={wizard.bannerError}
      bannerReload={wizard.bannerReload}
      allowExitWithoutSave={wizard.allowExitWithoutSave}
      statusNotice={wizard.statusNotice}
      startConfirmOpen={wizard.startConfirmOpen}
      completeConfirm={wizard.completeConfirm}
      undoConfirmOpen={wizard.undoConfirmOpen}
      discardConfirmOpen={wizard.discardConfirmOpen}
      step1={{
        salaryText: step1.salaryText,
        salaryWasUnset: step1.salaryWasUnset,
        extraIncomeText: step1.extraIncomeText,
        extraIncomeMemo: step1.extraIncomeMemo,
        salaryError: step1.salaryError,
        extraIncomeError: step1.extraIncomeError,
        extraIncomeMemoError: step1.extraIncomeMemoError,
        onSalaryChange: wizard.setSalaryText,
        onExtraIncomeChange: wizard.setExtraIncomeText,
        onExtraIncomeMemoChange: wizard.setExtraIncomeMemo,
      }}
      step2={{
        rows: step2.rows,
        rowErrors: step2.rowErrors,
        unconfirmedCount: wizard.unconfirmedStep2Count,
        renewalReminders: wizard.renewalReminders,
        newAdhocName: step2.newAdhocName,
        newAdhocAmountText: step2.newAdhocAmountText,
        adhocNameError: step2.adhocNameError,
        adhocAmountError: step2.adhocAmountError,
        adhocSubmitError: step2.adhocSubmitError,
        onAmountChange: wizard.setStep2Amount,
        onFillVariablePrevious: wizard.fillStep2VariablePrevious,
        onResetMaster: wizard.resetStep2Master,
        onToggleOccasional: wizard.toggleStep2OccasionalRow,
        onAdhocNameChange: wizard.changeAdhocName,
        onAdhocAmountChange: wizard.changeAdhocAmount,
        onAddAdhoc: wizard.submitAddAdhoc,
        onRemoveAdhoc: wizard.deleteAdhoc,
      }}
      step3={{
        places: step3.places,
        placeErrors: step3.placeErrors,
        recentCharges: step3.recentCharges,
        cards: step3.cards,
        stale: draft.step3.stale,
        cardsChanged: draft.step3.cardsChanged,
        onPlaceChange: wizard.setBalanceText,
        onChargeUnreflectedChange: wizard.setChargeUnreflected,
        onCardChange: wizard.setCardAmountText,
      }}
      step4={{
        blockingItems: wizard.blockingErrors,
        previewReady:
          preview.kind === "ready"
            ? {
                netBalance: preview.result.netBalance,
                unreflectedCostTotal: preview.result.unreflectedCostTotal,
                expectedNetBalance: preview.result.expectedNetBalance,
                unrecordedAmount: preview.result.unrecordedAmount,
                totalSweep: preview.result.totalSweep,
                sweepReduction: preview.result.sweepReduction,
                mainRemaining: preview.result.mainRemaining,
                mainRequired: preview.result.mainRequired,
                fromSavingsTotal: preview.result.fromSavingsTotal,
                savingsNet: preview.result.savingsNet,
                allocation: preview.result.allocation,
                transfers: preview.result.transfers,
              }
            : null,
        sweepRule: draft.sweepRule,
        canComplete: preview.kind === "ready" && wizard.blockingErrors.length === 0,
      }}
      step5={
        completed === null
          ? null
          : {
              budgetLeftover: completed.budgetLeftover,
              unrecordedAmount: completed.result.unrecordedAmount,
              totalSweep: completed.result.totalSweep,
              nextVariableBudget: completed.input.nextVariableBudget,
              mainRemaining: completed.result.mainRemaining,
              fromSavingsTotal: completed.result.fromSavingsTotal,
              savingsNet: completed.result.savingsNet,
              allocation: completed.result.allocation,
              transfers: completed.transfers,
              checkingTransferId: wizard.checkingTransferId,
              onToggleTransfer: (transferId, checked) =>
                void wizard.toggleTransfer(transferId, checked),
              onOpenUndo: wizard.openUndoDialog,
            }
      }
      onSelectStep={(stepNumber) => {
        const target = toDraftStep(stepNumber);
        if (target !== null) {
          void wizard.goToStep(target);
        }
      }}
      onNext={() => void wizard.nextStep()}
      onInterrupt={() => void wizard.interrupt()}
      onReload={wizard.reloadWizard}
      onExitWithoutSave={wizard.exitWithoutSave}
      onDismissStatusNotice={wizard.dismissStatusNotice}
      onConfirmStartSamePayPeriod={wizard.confirmStartSamePayPeriod}
      onCancelStartSamePayPeriod={wizard.cancelStartSamePayPeriod}
      onConfirmCompleteDialog={wizard.confirmCompleteDialog}
      onCancelCompleteDialog={wizard.cancelCompleteDialog}
      onConfirmUndo={() => void wizard.confirmUndo()}
      onCancelUndo={wizard.cancelUndoDialog}
      onConfirmDiscard={wizard.confirmDiscard}
      onCancelDiscard={wizard.cancelDiscard}
    />
  );
};
