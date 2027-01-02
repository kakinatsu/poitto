// 月次精算ウィザード全体のレイアウト・固定バー・確認ダイアログ（ui-design §3.1・§5.2・§6.6）

import { formatSignedYen, formatYen } from "../format/yen";
import type { BudgetLeftoverView } from "./budget-leftover-card";
import { ConfirmDialog } from "./dialog";
import { Banner } from "./feedback";
import {
  type BalancePlaceKey,
  type CardAmountKey,
  type RecentChargeView,
  Step1IncomeView,
  Step2CostsView,
  type Step2RowView,
  Step3BalancesView,
  type Step3CardView,
} from "./settlement-steps-view";
import {
  type BlockingReasonItem,
  type PreviewResultView,
  Step4PreviewView,
  Step5CompleteView,
  type SweepAllocationView,
  type SweepRuleDisplay,
} from "./settlement-summary-view";
import type { ChecklistTransferItem } from "./settlement-transfer-list";
import { FocusShell, StickyActionBar } from "./shell";

export type WizardStepIndex = 1 | 2 | 3 | 4 | 5;

const STEP_TITLES = {
  1: "収入の確認",
  2: "定期支出の確認",
  3: "残高を写す",
  4: "見込みの確認",
  5: "完了とチェックリスト",
} as const satisfies Record<WizardStepIndex, string>;

export type LowVariableWarningItem = {
  readonly recurringCostId: number;
  readonly name: string;
  readonly amount: number;
  readonly previous: number;
};

/** 確定前・確定時の確認（ui-design §5.2 パターン 4）。複数の理由が同時に出うる */
export type CompleteConfirmView = {
  readonly lowVariableWarnings: readonly LowVariableWarningItem[];
  readonly samePayPeriod: boolean;
  readonly unrecordedAmount: number | null;
  readonly chargeTodayNames: readonly string[];
};

type Props = {
  readonly activeStep: WizardStepIndex;
  readonly busy: boolean;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly allowExitWithoutSave: boolean;
  readonly statusNotice: string | null;
  readonly startConfirmOpen: boolean;
  readonly completeConfirm: CompleteConfirmView | null;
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
    readonly onAdhocNameChange: (text: string) => void;
    readonly onAdhocAmountChange: (text: string) => void;
    readonly onAddAdhoc: () => void;
    readonly onRemoveAdhoc: (key: string) => void;
  };
  readonly step3: {
    readonly places: Readonly<Record<BalancePlaceKey, string>>;
    readonly placeErrors: Readonly<Partial<Record<BalancePlaceKey, string>>>;
    readonly recentCharges: readonly RecentChargeView[];
    readonly cards: readonly Step3CardView[];
    readonly stale: boolean;
    readonly cardsChanged: boolean;
    readonly onPlaceChange: (place: BalancePlaceKey, text: string) => void;
    readonly onChargeUnreflectedChange: (recurringCostId: number, unreflected: boolean) => void;
    readonly onCardChange: (cardId: number, field: CardAmountKey, text: string) => void;
  };
  readonly step4: {
    readonly blockingItems: readonly BlockingReasonItem[];
    readonly previewReady: PreviewResultView | null;
    readonly sweepRule: SweepRuleDisplay;
    readonly canComplete: boolean;
  };
  readonly step5: {
    readonly budgetLeftover: BudgetLeftoverView;
    readonly unrecordedAmount: number;
    readonly totalSweep: number;
    readonly nextVariableBudget: number;
    readonly mainRemaining: number;
    readonly fromSavingsTotal: number;
    readonly savingsNet: number;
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

/** 記録漏れの原因の候補（ui-design §6.6 Step 4） */
const UNRECORDED_CAUSES = [
  "支出の記録のし忘れ",
  "臨時収入の入れ忘れ",
  "土日などでずれた引き落とし（「残高を写す」で「まだ引かれていない」をオンにできます）",
  "カード明細の反映遅れ",
] as const;

/** 定期支出の引き落とし日当日の確認（Issue #122）。計算は今日の引き落としを済んだものとして扱う */
const CHARGE_TODAY_DESCRIPTION =
  "今日の引き落としが済んだものとして計算します。まだ残高に反映されていなければ、「戻って直す」で閉じ、Step 3「残高を写す」に戻って「まだ引かれていない」をオンにしてください。";

const confirmReasonCount = (confirm: CompleteConfirmView): number =>
  (confirm.lowVariableWarnings.length > 0 ? 1 : 0) +
  (confirm.samePayPeriod ? 1 : 0) +
  (confirm.unrecordedAmount !== null ? 1 : 0) +
  (confirm.chargeTodayNames.length > 0 ? 1 : 0);

export const completeDialogTitle = (confirm: CompleteConfirmView): string => {
  if (confirmReasonCount(confirm) > 1) {
    return "確定の前に確かめてください";
  }
  if (confirm.unrecordedAmount !== null) {
    return `記録漏れが ${formatSignedYen(confirm.unrecordedAmount)} あります`;
  }
  if (confirm.chargeTodayNames.length > 0) {
    return "今日は定期支出の引き落とし日です";
  }
  if (confirm.samePayPeriod) {
    return "前回の精算から給料日を迎えていません";
  }
  return "毎月変動の金額が前回より少なくなっています";
};

export const completeDialogDescription = (confirm: CompleteConfirmView): string => {
  if (confirmReasonCount(confirm) > 1) {
    return "次の点をすべて確かめたうえで、このまま確定してよいですか？";
  }
  if (confirm.unrecordedAmount !== null) {
    return "記録漏れは、今月の変動費に入れます。次のような原因がないか確かめてください。";
  }
  if (confirm.chargeTodayNames.length > 0) {
    return CHARGE_TODAY_DESCRIPTION;
  }
  if (confirm.samePayPeriod) {
    return "前回の精算から給料日を迎えていません。このまま精算を確定してよいですか？";
  }
  return "0 円や、前回よりかなり少ない項目があります。金額の入れ間違いがないか確かめてください。";
};

export const completeDialogDetails = (confirm: CompleteConfirmView): readonly string[] => {
  const multiple = confirmReasonCount(confirm) > 1;
  return [
    ...confirm.lowVariableWarnings.map(
      (item) => `${item.name}：今回 ${formatYen(item.amount)}（前回 ${formatYen(item.previous)}）`,
    ),
    ...(confirm.samePayPeriod && multiple
      ? ["前回の精算から給料日を迎えていません（同じ給料期間の再精算）"]
      : []),
    ...(confirm.unrecordedAmount === null
      ? []
      : [
          ...(multiple ? [`記録漏れ：${formatSignedYen(confirm.unrecordedAmount)}`] : []),
          ...UNRECORDED_CAUSES.map((cause) => `原因の候補：${cause}`),
        ]),
    ...(confirm.chargeTodayNames.length > 0 && multiple ? [CHARGE_TODAY_DESCRIPTION] : []),
    ...confirm.chargeTodayNames.map((name) => `今日が引き落とし日：${name}`),
  ];
};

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
    case 3: {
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
    case 4:
      return (
        <StickyActionBar
          secondaryLabel="戻る"
          onSecondary={() => props.onSelectStep(3)}
          secondaryDisabled={props.busy}
          primaryLabel={props.busy ? "確定しています…" : "精算を確定する"}
          onPrimary={props.onNext}
          primaryDisabled={props.busy || !props.step4.canComplete}
        />
      );
    case 5:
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
      return <Step3BalancesView {...props.step3} busy={props.busy} />;
    case 4:
      return (
        <Step4PreviewView
          blockingItems={props.step4.blockingItems}
          previewReady={props.step4.previewReady}
          sweepRule={props.step4.sweepRule}
          onJumpToStep={(step) => props.onSelectStep(step)}
          onReload={props.onReload}
        />
      );
    case 5:
      return props.step5 === null ? null : <Step5CompleteView {...props.step5} busy={props.busy} />;
  }
};

export const SettlementWizardView = (props: Props) => {
  const bannerAction = props.bannerReload
    ? { label: "再読み込み", onClick: props.onReload }
    : props.allowExitWithoutSave
      ? { label: "保存せず中断する", onClick: props.onExitWithoutSave }
      : undefined;
  const completed = props.activeStep === 5;

  return (
    <>
      <FocusShell
        title={STEP_TITLES[props.activeStep]}
        backLabel={completed ? "精算一覧" : "中断"}
        onBack={props.onInterrupt}
        step={{
          current: props.activeStep,
          total: 5,
          onSelectStep: completed ? undefined : props.onSelectStep,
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
        description="前回の精算からまだ給料日を迎えていません。1 回分の給料に対して定期支出やまとめ払い積立が二重に差し引かれないよう確認のうえ、このまま精算を続けるか選んでください。"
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
          confirmLabel="このまま確定する"
          cancelLabel="戻って直す"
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
