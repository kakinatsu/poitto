import type { ActiveCategory } from "../state/session/use-app-state";
import { type DraftStep, useSettlementWizard } from "../state/settlement/use-settlement-wizard";
import { SettlementWizardView } from "../ui/settlement-wizard-view";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly externalLabel: string;
  readonly categories: readonly ActiveCategory[];
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNavigate: (to: string, replace?: boolean) => void;
};

const toDraftStep = (step: number): DraftStep => {
  if (step === 2 || step === 3 || step === 4 || step === 5) {
    return step;
  }
  return 1;
};

export const SettlementWizardScreen = ({
  externalLabel,
  categories,
  onAppStateChanged,
  onNavigate,
}: Props) => {
  const wizard = useSettlementWizard(onAppStateChanged, onNavigate);
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));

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

  if (
    wizard.draft === null ||
    wizard.step1 === null ||
    wizard.step2 === null ||
    wizard.step3 === null ||
    wizard.step4 === null
  ) {
    if (wizard.phase === "completed" && wizard.completed !== null) {
      // Undo 以外の経由で completed のみが存在する状態でも描画できるようそのまま進む
    } else {
      return <LoadingView message="精算の下書きを読み込んでいます…" />;
    }
  }

  const { draft, step1, step2, step3, step4 } = wizard;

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
        salaryText: step1?.salaryText ?? "",
        salaryWasUnset: step1?.salaryWasUnset ?? false,
        extraIncomeText: step1?.extraIncomeText ?? "",
        extraIncomeMemo: step1?.extraIncomeMemo ?? "",
        salaryError: step1?.salaryError ?? null,
        extraIncomeError: step1?.extraIncomeError ?? null,
        extraIncomeMemoError: step1?.extraIncomeMemoError ?? null,
        onSalaryChange: wizard.setSalaryText,
        onExtraIncomeChange: wizard.setExtraIncomeText,
        onExtraIncomeMemoChange: wizard.setExtraIncomeMemo,
      }}
      step2={{
        rows: step2?.rows ?? [],
        rowErrors: step2?.rowErrors ?? {},
        unconfirmedCount: wizard.unconfirmedStep2Count,
        renewalReminders: wizard.renewalReminders,
        newAdhocName: step2?.newAdhocName ?? "",
        newAdhocAmountText: step2?.newAdhocAmountText ?? "",
        adhocNameError: step2?.adhocNameError ?? null,
        adhocAmountError: step2?.adhocAmountError ?? null,
        adhocSubmitError: step2?.adhocSubmitError ?? null,
        onAmountChange: wizard.setStep2Amount,
        onFillVariablePrevious: wizard.fillStep2VariablePrevious,
        onResetMaster: wizard.resetStep2Master,
        onToggleOccasional: wizard.toggleStep2OccasionalRow,
        onSetPreStartZero: wizard.setPreStartZero,
        onAdhocNameChange: wizard.changeAdhocName,
        onAdhocAmountChange: wizard.changeAdhocAmount,
        onAddAdhoc: wizard.submitAddAdhoc,
        onRemoveAdhoc: wizard.deleteAdhoc,
      }}
      step3={{
        debitOpeningBalance: step3?.debitOpeningBalance ?? 0,
        topUpTotal: step3?.topUpTotal ?? 0,
        debitRecordedTotal: step3?.debitRecordedTotal ?? 0,
        debitTheoreticalBalance: step3?.debitTheoreticalBalance ?? 0,
        actualBalanceStale: step3?.actualBalanceStale ?? false,
        debitActualText: step3?.debitActualText ?? "",
        debitActualError: step3?.debitActualError ?? null,
        onDebitActualChange: wizard.setDebitActualText,
      }}
      step4={{
        externalLabel,
        recordedTotal: step4?.recordedTotal ?? 0,
        byCategory: (step4?.byCategory ?? []).map((entry) => ({
          categoryId: entry.categoryId,
          name: categoryNames.get(entry.categoryId) ?? "アーカイブ済みカテゴリ",
          total: entry.total,
        })),
        confirmedActual: step4?.confirmedActual ?? null,
        confirmedStale: step4?.confirmedStale ?? false,
        externalActualText: step4?.externalActualText ?? "",
        externalActualError: step4?.externalActualError ?? null,
        onConfirmRecorded: () => void wizard.confirmRecordedExternal(),
        onExternalActualChange: wizard.setExternalActualText,
        onConfirmEdited: () => void wizard.confirmEditedExternal(),
      }}
      step5={{
        blockingItems: wizard.blockingErrors,
        previewReady:
          draft !== null && draft.preview.kind === "ready"
            ? {
                debitSpent: 0,
                unrecordedAmount: draft.preview.result.unrecordedAmount,
                mainSurplus: draft.preview.result.flowSweep,
                variableSurplus: 0,
                totalSweep: draft.preview.result.totalSweep,
                debitRefill: draft.preview.result.debitRefill,
                allocation: draft.preview.result.allocation,
                transfers: draft.preview.result.transfers,
              }
            : null,
        nextVariableBudget: draft?.nextVariableBudget ?? 0,
        sweepRule: draft?.sweepRule ?? { kind: "savings_only" },
        canComplete:
          draft !== null && draft.preview.kind === "ready" && wizard.blockingErrors.length === 0,
      }}
      step6={
        wizard.completed === null
          ? null
          : {
              totalSweep: wizard.completed.result.totalSweep,
              debitRefill: wizard.completed.result.debitRefill,
              nextVariableBudget: wizard.completed.input.nextVariableBudget,
              allocation: wizard.completed.result.allocation,
              transfers: wizard.completed.transfers,
              checkingTransferId: wizard.checkingTransferId,
              onToggleTransfer: (transferId, checked) =>
                void wizard.toggleTransfer(transferId, checked),
              onOpenUndo: wizard.openUndoDialog,
            }
      }
      onSelectStep={(stepNumber) => {
        if (stepNumber >= 1 && stepNumber <= 5) {
          void wizard.goToStep(toDraftStep(stepNumber));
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
