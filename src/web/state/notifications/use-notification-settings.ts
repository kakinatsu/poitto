// 通知・PWA 設定画面（/settings/notifications）の状態と API 呼び出し（要件 §5.8、ui-design §5.2・§6.8 の 6）
import { useEffect, useRef, useState } from "react";
import {
  CreatePushSubscriptionRequest,
  PushPublicKeyResponse,
} from "../../../contract/push-subscription";
import { GetSettingsResponse, UpdateSettingsResponse } from "../../../contract/settings";
import { api } from "../api-client";
import { type CallResult, call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";
import {
  browserPushDevice,
  type DevicePermission,
  type DeviceSupport,
  type PushDevice,
} from "./push-device";

/** 通知のスイッチを押せるかと、押せないときの理由 */
export type NotificationAvailability =
  | "available"
  | "needs_install"
  | "unsupported"
  | "denied"
  | "no_server_key";

/** 204（本文なし）の応答を読むためのスキーマ。本文は見ない */
const NoContent = {
  safeParse: (_value: unknown) => ({ success: true as const, data: null }),
};

const availabilityOf = (
  support: DeviceSupport,
  permission: DevicePermission,
  publicKey: string | null,
): NotificationAvailability => {
  if (support !== "supported") {
    return support;
  }
  if (permission === "denied") {
    return "denied";
  }
  return publicKey === null ? "no_server_key" : "available";
};

export const useNotificationSettings = ({
  onNotSetUp,
  device = browserPushDevice,
}: {
  readonly onNotSetUp: () => Promise<void>;
  /** テストで偽物に差し替える */
  readonly device?: PushDevice;
}) => {
  const [phase, setPhase] = useState<"loading" | "ready" | "unavailable">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailableOverlay, setUnavailableOverlay] = useState<string | null>(null);

  const [settings, setSettings] = useState<GetSettingsResponse | null>(null);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [support, setSupport] = useState<DeviceSupport>("unsupported");
  const [permission, setPermission] = useState<DevicePermission>("default");
  const [deviceEndpoint, setDeviceEndpoint] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const loadSeqRef = useRef(0);
  const deviceRef = useRef(device);
  deviceRef.current = device;
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;

  const load = useRef(async () => {
    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    setPhase("loading");
    setLoadError(null);
    setUnavailableOverlay(null);
    setBannerError(null);
    const currentDevice = deviceRef.current;
    const [settingsResult, keyResult, subscription] = await Promise.all([
      call(() => api.settings.$get(), GetSettingsResponse),
      call(() => api["push-subscriptions"]["public-key"].$get(), PushPublicKeyResponse),
      currentDevice.currentSubscription().catch(() => null),
    ]);
    if (loadSeqRef.current !== seq) {
      return;
    }
    if (settingsResult.kind === "failed" && settingsResult.error.type === "NotSetUp") {
      await onNotSetUpRef.current();
      return;
    }
    if (settingsResult.kind !== "ok") {
      setLoadError(failureMessage(settingsResult) ?? "通知の設定を読み込めませんでした。");
      setPhase("unavailable");
      return;
    }
    if (keyResult.kind !== "ok") {
      setLoadError(failureMessage(keyResult) ?? "通知の設定を読み込めませんでした。");
      setPhase("unavailable");
      return;
    }
    setSettings(settingsResult.value);
    setPublicKey(keyResult.value.publicKey);
    setSupport(currentDevice.support());
    setPermission(currentDevice.permission());
    setDeviceEndpoint(subscription?.endpoint ?? null);
    setPhase("ready");
  }).current;

  useEffect(() => {
    void load();
    return () => {
      loadSeqRef.current += 1;
    };
  }, [load]);

  /** 失敗を画面に出す。セットアップ前なら /setup へ、ログイン切れ・500・通信断なら回復画面にする */
  const showFailure = async (result: Exclude<CallResult<unknown>, { readonly kind: "ok" }>) => {
    const action = classifyFailure(result);
    switch (action.pattern) {
      case "transition":
        if (action.to === "/setup") {
          await onNotSetUpRef.current();
          return;
        }
        setBannerError(failureMessage(result));
        return;
      case "unavailable":
        setUnavailableOverlay(action.message);
        return;
      case "inline":
      case "banner":
      case "blocking_list":
      case "confirm":
        setBannerError(failureMessage(result));
        return;
    }
  };

  /** pushEnabled だけを変えて、ほかの項目は読み込んだ値のまま送る（PUT は全項目を送る契約） */
  const savePushEnabled = async (
    current: GetSettingsResponse,
    pushEnabled: boolean,
  ): Promise<boolean> => {
    const result = await call(
      () => api.settings.$put({ json: { ...current, pushEnabled } }),
      UpdateSettingsResponse,
    );
    if (result.kind !== "ok") {
      await showFailure(result);
      return false;
    }
    setSettings(result.value);
    return true;
  };

  const enable = async (current: GetSettingsResponse, key: string) => {
    // 許可を求める呼び出し（device.subscribe の先頭）を、タップの直後に行うため、ここより前で await しない
    const subscribed = await deviceRef.current.subscribe(key);
    setPermission(deviceRef.current.permission());
    switch (subscribed.kind) {
      case "denied":
        setBannerError(
          "通知が許可されませんでした。許可しないと、精算の目安日に通知を受け取れません。",
        );
        return;
      case "failed":
        setBannerError(
          "この端末で通知の受け取りを始められませんでした。ページを再読み込みして、もう一度試してください。",
        );
        return;
      case "ok":
        break;
    }
    const request = CreatePushSubscriptionRequest.safeParse(subscribed.subscription);
    if (!request.success) {
      await deviceRef.current.unsubscribe().catch(() => undefined);
      setBannerError("このブラウザの通知の宛先は使えません。別のブラウザで試してください。");
      return;
    }
    const registered = await call(
      () => api["push-subscriptions"].$post({ json: request.data }),
      NoContent,
    );
    if (registered.kind !== "ok") {
      // サーバーに登録できなかった購読は、端末に残しても通知が届かないので、やめておく
      await deviceRef.current.unsubscribe().catch(() => undefined);
      await showFailure(registered);
      return;
    }
    setDeviceEndpoint(request.data.endpoint);
    if (current.pushEnabled || (await savePushEnabled(current, true))) {
      setSavedNotice("通知をオンにしました。精算の目安日の朝に届きます。");
    }
  };

  const disable = async (current: GetSettingsResponse, endpoint: string | null) => {
    // 先に設定をオフにして、配信を止める。端末の購読の削除に失敗しても、通知は届かなくなる
    if (current.pushEnabled && !(await savePushEnabled(current, false))) {
      return;
    }
    if (endpoint !== null) {
      const removed = await call(
        () => api["push-subscriptions"].$delete({ json: { endpoint } }),
        NoContent,
      );
      if (removed.kind !== "ok") {
        await showFailure(removed);
        return;
      }
      await deviceRef.current.unsubscribe().catch(() => undefined);
      setDeviceEndpoint(null);
    }
    setSavedNotice("通知をオフにしました。");
  };

  const toggle = async (next: boolean) => {
    if (settings === null || saving) {
      return;
    }
    setSaving(true);
    setBannerError(null);
    setSavedNotice(null);
    try {
      if (next) {
        if (publicKey !== null) {
          await enable(settings, publicKey);
        }
      } else {
        await disable(settings, deviceEndpoint);
      }
    } finally {
      setSaving(false);
    }
  };

  /** この端末では購読していないときに、設定だけをオフにする（ほかの端末への配信も止まる） */
  const turnOffEverywhere = async () => {
    if (settings === null || saving) {
      return;
    }
    setSaving(true);
    setBannerError(null);
    setSavedNotice(null);
    try {
      if (await savePushEnabled(settings, false)) {
        setSavedNotice("通知をオフにしました。");
      }
    } finally {
      setSaving(false);
    }
  };

  const pushEnabled = settings?.pushEnabled ?? false;
  const deviceSubscribed = deviceEndpoint !== null;

  return {
    phase,
    loadError,
    unavailableOverlay,
    availability: availabilityOf(support, permission, publicKey),
    /** スイッチの表示。設定がオンで、この端末が購読しているときだけオン */
    enabled: pushEnabled && deviceSubscribed,
    /** 設定はオンだが、この端末は購読していない（ほかの端末で受け取っているか、購読が消えている） */
    enabledElsewhere: pushEnabled && !deviceSubscribed,
    reminderOffsetDays: settings?.reminderOffsetDays ?? null,
    saving,
    bannerError,
    savedNotice,
    toggle: (next: boolean) => void toggle(next),
    turnOffEverywhere: () => void turnOffEverywhere(),
    dismissSavedNotice: () => setSavedNotice(null),
    reload: () => void load(),
    retryFromUnavailable: () => void load(),
  };
};
