import { buildPushHTTPRequest } from "@pushforge/builder";
import type { PushSender } from "../usecase/ports";

export const pushSender =
  (env: { readonly VAPID_PRIVATE_JWK?: string; readonly VAPID_SUBJECT?: string }): PushSender =>
  async (subscription, message) => {
    if (!env.VAPID_PRIVATE_JWK || !env.VAPID_SUBJECT) throw new Error("VAPID の設定が必要です");
    const { endpoint, headers, body } = await buildPushHTTPRequest({
      privateJWK: env.VAPID_PRIVATE_JWK,
      subscription,
      message: {
        adminContact: env.VAPID_SUBJECT,
        payload: { title: "ぽいっとすいーぷ", body: message },
      },
    });
    const response = await fetch(endpoint, { method: "POST", headers, body, redirect: "manual" });
    if (response.status === 404 || response.status === 410) return "expired";
    if (!response.ok) throw new Error("Push サービスが送信を受理しませんでした");
    return "sent";
  };
