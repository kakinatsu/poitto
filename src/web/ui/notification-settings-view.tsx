// 通知・PWA 設定画面（/settings/notifications）の表示部品（要件 §5.8、ui-design §5.2・§6.8 の 6）
import { SwitchRow } from "./controls";
import { Banner, Toast } from "./feedback";
import { Button, Card, Note } from "./parts";
import { FocusShell } from "./shell";

/** 通知のスイッチを押せるかと、押せないときの理由 */
export type NotificationAvailabilityView =
  | "available"
  | "needs_install"
  | "unsupported"
  | "denied"
  | "no_server_key";

type Props = {
  readonly availability: NotificationAvailabilityView;
  readonly enabled: boolean;
  readonly enabledElsewhere: boolean;
  readonly reminderOffsetDays: number | null;
  readonly saving: boolean;
  readonly bannerError: string | null;
  readonly savedNotice: string | null;
  readonly onBack: () => void;
  readonly onToggle: (next: boolean) => void;
  readonly onTurnOffEverywhere: () => void;
  readonly onDismissSavedNotice: () => void;
};

const InstallSteps = () => (
  <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-text">
    <li>Safari でこの画面を開いたまま、下の共有ボタン（四角から上向きの矢印）を押す</li>
    <li>「ホーム画面に追加」を選び、右上の「追加」を押す</li>
    <li>ホーム画面にできた「ぽいっと」のアイコンから開き直し、この画面で通知をオンにする</li>
  </ol>
);

const LimitBanner = ({ availability }: { readonly availability: NotificationAvailabilityView }) => {
  switch (availability) {
    case "available":
      return null;
    case "needs_install":
      return (
        <Banner
          tone="info"
          title="iPhone では、ホーム画面に追加すると通知を受け取れます"
          message="Safari のタブで開いている間は、通知をオンにできません。"
        />
      );
    case "unsupported":
      return (
        <Banner
          tone="warning"
          title="このブラウザは通知に対応していません"
          message="iPhone ではホーム画面に追加したアプリから、パソコンでは Chrome・Edge・Firefox・Safari の最新版から開いてください。"
        />
      );
    case "denied":
      return (
        <Banner
          tone="warning"
          title="通知が拒否されています"
          message="この端末の設定で許可するまで、オンにできません。iPhone では「設定」→「通知」→「ぽいっと」で「通知を許可」をオンにして、アプリを開き直してください。パソコンでは、アドレスバーの左のアイコンからサイトの設定を開き、通知を許可してください。"
        />
      );
    case "no_server_key":
      return (
        <Banner
          tone="warning"
          title="サーバーの通知の準備がまだです"
          message="サーバーに通知用の鍵（VAPID）が登録されていません。管理者が登録するまで、オンにできません（手順は docs/deployment.md の「精算リマインダーの VAPID 鍵」）。"
        />
      );
  }
};

export const NotificationSettingsView = (props: Props) => {
  const toggleDisabled = props.saving || (!props.enabled && props.availability !== "available");
  return (
    <FocusShell title="通知・PWA 設定" backLabel="設定" onBack={props.onBack}>
      {props.bannerError === null ? null : <Banner tone="danger" message={props.bannerError} />}
      <LimitBanner availability={props.availability} />
      <Card>
        <SwitchRow
          label="精算のリマインダー通知"
          description={
            props.reminderOffsetDays === null
              ? "精算の目安日と、精算した翌日の振り返りを知らせます。"
              : `精算の目安日（給料日の ${props.reminderOffsetDays} 日後）と、精算した翌日の振り返りを知らせます。`
          }
          checked={props.enabled}
          onChange={props.onToggle}
          disabled={toggleDisabled}
        />
        {props.saving ? (
          <p role="status" className="text-muted text-xs">
            通知の設定を変えています…
          </p>
        ) : null}
        <Note>オン・オフは、いま使っているこの端末に対して設定します。</Note>
      </Card>
      {props.enabledElsewhere ? (
        <Card variant="subtle">
          <p className="break-words text-sm text-text">
            通知の設定はオンですが、この端末では受け取っていません。
          </p>
          <Note>この端末でも受け取るには、上のスイッチをオンにします。</Note>
          <div className="flex">
            <Button variant="secondary" onClick={props.onTurnOffEverywhere} disabled={props.saving}>
              すべての端末で通知を止める
            </Button>
          </div>
        </Card>
      ) : null}
      <Card variant="subtle">
        <p className="font-bold text-sm text-text">ホーム画面に追加する（iPhone）</p>
        <Note>ホーム画面に追加すると、アプリのように全画面で開け、通知も受け取れます。</Note>
        <InstallSteps />
      </Card>
      <Toast message={props.savedNotice} onDismiss={props.onDismissSavedNotice} />
    </FocusShell>
  );
};
