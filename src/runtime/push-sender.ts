import { buildPushPayload } from "@block65/webcrypto-web-push";
import type { PushSender } from "../usecase/ports";

// 購読者の鍵だけを検査する。VAPID 設定や送信サービスの障害で購読を削除しない。
const validReceiverKeys = async (keys: { p256dh: string; auth: string }): Promise<boolean> => {
  const decode = (encoded: string) =>
    Uint8Array.from(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
      c.charCodeAt(0),
    );
  try {
    const point = decode(keys.p256dh);
    if (point.length !== 65 || point[0] !== 4 || decode(keys.auth).length !== 16) return false;
    await crypto.subtle.importKey("raw", point, { name: "ECDH", namedCurve: "P-256" }, false, []);
    return true;
  } catch (error) {
    if (
      error instanceof DOMException &&
      ["InvalidCharacterError", "DataError"].includes(error.name)
    )
      return false;
    throw error;
  }
};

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
    if (!(await validReceiverKeys(subscription.keys))) return "expired";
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
