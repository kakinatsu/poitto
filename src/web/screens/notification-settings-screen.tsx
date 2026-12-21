import type { PushDevice } from "../state/notifications/push-device";
import { useNotificationSettings } from "../state/notifications/use-notification-settings";
import { NotificationSettingsView } from "../ui/notification-settings-view";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
  /** テストで端末の偽物に差し替える。省略すると本物のブラウザの API を使う */
  readonly device?: PushDevice;
};

export const NotificationSettingsScreen = ({ onNavigate, onNotSetUp, device }: Props) => {
  const notifications = useNotificationSettings(
    device === undefined ? { onNotSetUp } : { onNotSetUp, device },
  );

  if (notifications.unavailableOverlay !== null) {
    return (
      <UnavailableView
        message={notifications.unavailableOverlay}
        onRetry={notifications.retryFromUnavailable}
      />
    );
  }

  if (notifications.phase === "loading") {
    return <LoadingView message="通知の設定を読み込んでいます…" />;
  }

  if (notifications.phase === "unavailable") {
    return (
      <UnavailableView
        message={notifications.loadError ?? "通知の設定を読み込めませんでした。"}
        onRetry={notifications.reload}
      />
    );
  }

  return (
    <NotificationSettingsView
      availability={notifications.availability}
      enabled={notifications.enabled}
      enabledElsewhere={notifications.enabledElsewhere}
      reminderOffsetDays={notifications.reminderOffsetDays}
      saving={notifications.saving}
      bannerError={notifications.bannerError}
      savedNotice={notifications.savedNotice}
      onBack={() => onNavigate("/settings")}
      onToggle={notifications.toggle}
      onTurnOffEverywhere={notifications.turnOffEverywhere}
      onDismissSavedNotice={notifications.dismissSavedNotice}
    />
  );
};
