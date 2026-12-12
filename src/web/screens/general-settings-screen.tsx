import { useGeneralSettings } from "../state/settings/use-general-settings";
import { GeneralSettingsView } from "../ui/general-settings-view";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
};

export const GeneralSettingsScreen = ({ onAppStateChanged, onNavigate, onNotSetUp }: Props) => {
  const settings = useGeneralSettings({ onAppStateChanged, onNotSetUp });

  if (settings.unavailableOverlay !== null) {
    return (
      <UnavailableView
        message={settings.unavailableOverlay}
        onRetry={settings.retryFromUnavailable}
      />
    );
  }

  if (settings.phase === "loading") {
    return <LoadingView message="基本設定を読み込んでいます…" />;
  }

  if (settings.phase === "unavailable") {
    return (
      <UnavailableView
        message={settings.loadError ?? "基本設定を読み込めませんでした。"}
        onRetry={settings.reload}
      />
    );
  }

  return (
    <GeneralSettingsView
      activeCategories={settings.activeCategories}
      paydayText={settings.paydayText}
      reminderOffsetDaysText={settings.reminderOffsetDaysText}
      defaultSalaryText={settings.defaultSalaryText}
      variableBudgetText={settings.variableBudgetText}
      dailyCapAmountText={settings.dailyCapAmountText}
      externalPaymentLabel={settings.externalPaymentLabel}
      shortcutDefaultCategoryId={settings.shortcutDefaultCategoryId}
      sweepRuleKind={settings.sweepRuleKind}
      sweepLabel={settings.sweepLabel}
      sweepFixedAmountText={settings.sweepFixedAmountText}
      sweepRatioText={settings.sweepRatioText}
      dirty={settings.dirty}
      saving={settings.saving}
      bannerError={settings.bannerError}
      bannerReload={settings.bannerReload}
      savedNotice={settings.savedNotice}
      discardConfirmOpen={settings.discardConfirmOpen}
      paydayError={settings.paydayError}
      reminderOffsetDaysError={settings.reminderOffsetDaysError}
      defaultSalaryError={settings.defaultSalaryError}
      variableBudgetError={settings.variableBudgetError}
      dailyCapAmountError={settings.dailyCapAmountError}
      externalPaymentLabelError={settings.externalPaymentLabelError}
      sweepLabelError={settings.sweepLabelError}
      sweepFixedAmountError={settings.sweepFixedAmountError}
      sweepRatioError={settings.sweepRatioError}
      onRequestBack={() => settings.requestExit(() => onNavigate("/settings"))}
      onReload={settings.reload}
      onDismissSavedNotice={settings.dismissSavedNotice}
      onChangePayday={settings.setPaydayText}
      onChangeOffsetDays={settings.setReminderOffsetDaysText}
      onChangeDefaultSalary={settings.setDefaultSalaryText}
      onChangeVariableBudget={settings.setVariableBudgetText}
      onChangeDailyCapAmount={settings.setDailyCapAmountText}
      onChangeExternalPaymentLabel={settings.setExternalPaymentLabel}
      onChangeShortcutDefaultCategoryId={settings.setShortcutDefaultCategoryId}
      onChangeSweepRuleKind={settings.setSweepRuleKind}
      onChangeSweepLabel={settings.setSweepLabel}
      onChangeSweepFixedAmount={settings.setSweepFixedAmountText}
      onChangeSweepRatio={settings.setSweepRatioText}
      onSave={() => void settings.save()}
      onConfirmDiscard={settings.confirmDiscard}
      onCancelDiscard={settings.cancelDiscard}
    />
  );
};
