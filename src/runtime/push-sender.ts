import { buildPushPayload } from "@block65/webcrypto-web-push";
import type { PushSender } from "../usecase/ports";

export const pushSender =
  (env: {
    readonly VAPID_PUBLIC_KEY?: string;
    readonly VAPID_PRIVATE_KEY?: string;
    readonly VAPID_SUBJECT?: string;
  }): PushSender =>
  async (subscription, message) => {
    const {
      VAPID_PUBLIC_KEY: publicKey,
      VAPID_PRIVATE_KEY: privateKey,
      VAPID_SUBJECT: subject,
    } = env;
    if (!publicKey || !privateKey || !subject) throw new Error("VAPID の設定が必要です");
    const request = await buildPushPayload(
      { data: { title: "ぽいっとすいーぷ", body: message }, options: { ttl: 86400 } },
      { ...subscription, expirationTime: null },
      { publicKey, privateKey, subject },
    );
    const response = await fetch(subscription.endpoint, { ...request, redirect: "manual" });
    if (response.status === 404 || response.status === 410) return "expired";
    if (!response.ok) throw new Error("Push サービスが送信を受理しませんでした");
    return "sent";
  };
