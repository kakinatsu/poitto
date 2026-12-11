// 月次精算ウィザード全体のレイアウト・固定バー・確認ダイアログ（ui-design §3.1・§5.2・§6.6）
import { formatYen } from "../format/yen";
import { ConfirmDialog } from "./dialog";
import { Banner } from "./feedback";
import {
  Step1IncomeView,
  Step2CostsView,
  type Step2RowView,
  Step3DebitView,
  Step4ExternalView,
} from "./settlement-steps-view";
import {
  type BlockingReasonItem,
  type PreviewResultView,
  Step5PreviewView,
  Step6CompleteView,
  type SweepAllocationView,
  type SweepRuleDisplay,
} from "./settlement-summary-view";
import type { ChecklistTransferItem } from "./settlement-transfer-list";
import { FocusShell, StickyActionBar } from "./shell";

export type WizardStepIndex = 1 | 2 | 3 | 4 | 5 | 6;

const STEP_TITLES = {
  1: "収入の確認",
  2: "定期支出の確認",
  3: "デビット実残高",
  4: "外部払い実績",
  5: "見込み確認・確定",
  6: "精算完了・振替",
} as const satisfies Record<WizardStepIndex, string>;

export type LowVariableWarningItem = {
  readonly recurringCostId: number;
  readonly name: string;
  readonly amount: number;
  readonly previous: number;
};

type Props = {
  readonly activeStep: WizardStepIndex;
  readonly busy: boolean;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly allowExitWithoutSave: boolean;
  readonly statusNotice: string | null;
  readonly startConfirmOpen: boolean;
  readonly completeConfirm: {
    readonly lowVariableWarnings: readonly LowVariableWarningItem[];
    readonly samePayPeriod: boolean;
  } | null;
  readonly undoConfirmOpen: boolean;
  readonly discardConfirmOpen: boolean;
  readonly step1: {
    readonly salaryText: string;
    readonly salaryWasUnset: boolean;
    readonly extraIncomeText: string;
    readonly extraIncomeMemo: string;
    readonly salaryError: string | null;
    readonly extraIncomeError: string | null;
    readonly extraIncomeMemoError: string | null;
    readonly onSalaryChange: (text: string) => void;
    readonly onExtraIncomeChange: (text: string) => void;
    readonly onExtraIncomeMemoChange: (text: string) => void;
  };
  readonly step2: {
    readonly rows: readonly Step2RowView[];
    readonly rowErrors: Readonly<Record<string, string>>;
    readonly unconfirmedCount: number;
    readonly renewalReminders: readonly string[];
    readonly newAdhocName: string;
    readonly newAdhocAmountText: string;
    readonly adhocNameError: string | null;
    readonly adhocAmountError: string | null;
    readonly adhocSubmitError: string | null;
    readonly onAmountChange: (key: string, text: string) => void;
    readonly onFillVariablePrevious: (key: string, previousAmount: number) => void;
    readonly onResetMaster: (key: string) => void;
    readonly onToggleOccasional: (key: string, enabled: boolean) => void;
    readonly onSetPreStartZero: () => void;
    readonly onAdhocNameChange: (text: string) => void;
    readonly onAdhocAmountChange: (text: string) => void;
    readonly onAddAdhoc: () => void;
    readonly onRemoveAdhoc: (key: string) => void;
  };
  readonly step3: {
    readonly debitOpeningBalance: number;
    readonly topUpTotal: number;
    readonly debitRecordedTotal: number;
    readonly debitTheoreticalBalance: number;
    readonly actualBalanceStale: boolean;
    readonly debitActualText: string;
    readonly debitActualError: string | null;
    readonly onDebitActualChange: (text: string) => void;
  };
  readonly step4: {
    readonly externalLabel: string;
    readonly recordedTotal: number;
    readonly byCategory: readonly {
      readonly categoryId: number;
      readonly name: string;
      readonly total: number;
    }[];
    readonly confirmedActual: number | null;
    readonly confirmedStale: boolean;
    readonly externalActualText: string;
    readonly externalActualError: string | null;
    readonly onConfirmRecorded: () => void;
    readonly onExternalActualChange: (text: string) => void;
    readonly onConfirmEdited: () => void;
  };
  readonly step5: {
    readonly blockingItems: readonly BlockingReasonItem[];
    readonly previewReady: PreviewResultView | null;
    readonly nextVariableBudget: number;
    readonly sweepRule: SweepRuleDisplay;
    readonly canComplete: boolean;
  };
  readonly step6: {
    readonly totalSweep: number;
    readonly debitRefill: number;
    readonly nextVariableBudget: number;
    readonly allocation: SweepAllocationView;
    readonly transfers: readonly ChecklistTransferItem[];
    readonly checkingTransferId: number | null;
    readonly onToggleTransfer: (transferId: number, checked: boolean) => void;
    readonly onOpenUndo: () => void;
  } | null;
  readonly onSelectStep: (step: number) => void;
  readonly onNext: () => void;
  readonly onInterrupt: () => void;
  readonly onReload: () => void;
  readonly onExitWithoutSave: () => void;
  readonly onDismissStatusNotice: () => void;
  readonly onConfirmStartSamePayPeriod: () => void;
  readonly onCancelStartSamePayPeriod: () => void;
  readonly onConfirmCompleteDialog: () => void;
  readonly onCancelCompleteDialog: () => void;
  readonly onConfirmUndo: () => void;
  readonly onCancelUndo: () => void;
  readonly onConfirmDiscard: () => void;
  readonly onCancelDiscard: () => void;
};

const completeDialogTitle = (confirm: NonNullable<Props["completeConfirm"]>): string => {
  if (confirm.lowVariableWarnings.length > 0 && confirm.samePayPeriod) {
    return "確定前の確認（変動費の金額・同一給料期間）";
  }
  if (confirm.samePayPeriod) {
    return "前回の精算から給料日を迎えていません";
  }
  return "毎月変動の金額が前回より少なくなっています";
};

const completeDialogDescription = (confirm: NonNullable<Props["completeConfirm"]>): string => {
  if (confirm.lowVariableWarnings.length > 0 && confirm.samePayPeriod) {
    return "次の点を確認のうえ、このまま精算を確定してよいですか？";
  }
  if (confirm.samePayPeriod) {
    return "前回の精算から給料日を迎えていません。このまま精算を確定してよいですか？";
  }
  return "0 円または前月実績の 50% 未満の項目があります。未確定のまま貯金等へ回しすぎないよう確認してください。";
};

const completeDialogDetails = (
  confirm: NonNullable<Props["completeConfirm"]>,
): readonly string[] => [
  ...confirm.lowVariableWarnings.map(
    (item) => `${item.name}：今回 ${formatYen(item.amount)}（前回 ${formatYen(item.previous)}）`,
  ),
  ...(confirm.samePayPeriod
    ? ["前回の精算から給料日を迎えていません（同一給料期間内の再精算）"]
    : []),
];

const renderFooter = (props: Props) => {
  switch (props.activeStep) {
    case 1:
      return (
        <StickyActionBar
          primaryLabel={props.busy ? "保存しています…" : "次へ"}
          onPrimary={props.onNext}
          primaryDisabled={props.busy}
        />
      );
    case 2:
    case 3:
    case 4: {
      const previousStep = props.activeStep - 1;
      return (
        <StickyActionBar
          secondaryLabel="戻る"
          onSecondary={() => props.onSelectStep(previousStep)}
          secondaryDisabled={props.busy}
          primaryLabel={props.busy ? "保存しています…" : "次へ"}
          onPrimary={props.onNext}
          primaryDisabled={props.busy}
        />
      );
    }
    case 5:
      return (
        <StickyActionBar
          secondaryLabel="戻る"
          onSecondary={() => props.onSelectStep(4)}
          secondaryDisabled={props.busy}
          primaryLabel={props.busy ? "確定しています…" : "精算を確定する"}
          onPrimary={props.onNext}
          primaryDisabled={props.busy || !props.step5.canComplete}
        />
      );
    case 6:
      return (
        <StickyActionBar
          primaryLabel="精算一覧へ"
          onPrimary={props.onInterrupt}
          primaryDisabled={props.busy}
        />
      );
  }
};

const renderStepBody = (props: Props) => {
  switch (props.activeStep) {
    case 1:
      return <Step1IncomeView {...props.step1} busy={props.busy} />;
    case 2:
      return <Step2CostsView {...props.step2} busy={props.busy} />;
    case 3:
      return <Step3DebitView {...props.step3} busy={props.busy} />;
    case 4:
      return <Step4ExternalView {...props.step4} busy={props.busy} />;
    case 5:
      return (
        <Step5PreviewView
          blockingItems={props.step5.blockingItems}
          previewReady={props.step5.previewReady}
          nextVariableBudget={props.step5.nextVariableBudget}
          sweepRule={props.step5.sweepRule}
          onJumpToStep={(step) => props.onSelectStep(step)}
          onReload={props.onReload}
        />
      );
    case 6:
      return props.step6 === null ? null : <Step6CompleteView {...props.step6} busy={props.busy} />;
  }
};

export const SettlementWizardView = (props: Props) => {
  const bannerAction = props.bannerReload
    ? { label: "再読み込み", onClick: props.onReload }
    : props.allowExitWithoutSave
      ? { label: "保存せず中断する", onClick: props.onExitWithoutSave }
      : undefined;

  return (
    <>
      <FocusShell
        title={STEP_TITLES[props.activeStep]}
        backLabel={props.activeStep === 6 ? "精算一覧" : "中断"}
        onBack={props.onInterrupt}
        step={{
          current: props.activeStep,
          total: 6,
          onSelectStep: props.activeStep === 6 ? undefined : props.onSelectStep,
        }}
        footer={renderFooter(props)}
      >
        {props.statusNotice === null ? null : (
          <Banner
            tone="success"
            message={props.statusNotice}
            action={{ label: "閉じる", onClick: props.onDismissStatusNotice }}
          />
        )}

        {props.bannerError === null ? null : (
          <Banner
            tone="danger"
            message={props.bannerError}
            {...(bannerAction === undefined ? {} : { action: bannerAction })}
          />
        )}

        {renderStepBody(props)}
      </FocusShell>

      <ConfirmDialog
        open={props.startConfirmOpen}
        title="前回の精算から給料日を迎えていません"
        description="前回の精算からまだ給料日を迎えていません。1 回分の給料に対して定期支出や年払い積立が二重に差し引かれないよう確認のうえ、このまま精算を続けるか選んでください。"
        confirmLabel="理解して精算を続ける"
        cancelLabel="やめる"
        dismissible={false}
        onConfirm={props.onConfirmStartSamePayPeriod}
        onCancel={props.onCancelStartSamePayPeriod}
      />

      {props.completeConfirm === null ? null : (
        <ConfirmDialog
          open={true}
          title={completeDialogTitle(props.completeConfirm)}
          description={completeDialogDescription(props.completeConfirm)}
          details={completeDialogDetails(props.completeConfirm)}
          confirmLabel="確認して精算を確定する"
          cancelLabel="戻って確認する"
          dismissible={false}
          busy={props.busy}
          onConfirm={props.onConfirmCompleteDialog}
          onCancel={props.onCancelCompleteDialog}
        />
      )}

      <ConfirmDialog
        open={props.undoConfirmOpen}
        title="直近の精算を取り消しますか？"
        description="実行時点の直近の精算を取り消して下書きへ戻します。すでに銀行アプリで振替済みの場合は手動調整が必要です。"
        confirmLabel={props.busy ? "取り消しています…" : "取り消して下書きへ戻す"}
        cancelLabel="やめる"
        tone="danger"
        dismissible={false}
        busy={props.busy}
        onConfirm={props.onConfirmUndo}
        onCancel={props.onCancelUndo}
      />

      <ConfirmDialog
        open={props.discardConfirmOpen}
        title="入力が正しくないため保存できません"
        description="このステップの変更を破棄して移動しますか？ 破棄すると、最後に保存した内容に戻ります。"
        confirmLabel="破棄して移動する"
        cancelLabel="入力に戻る"
        dismissible={false}
        onConfirm={props.onConfirmDiscard}
        onCancel={props.onCancelDiscard}
      />
    </>
  );
};
