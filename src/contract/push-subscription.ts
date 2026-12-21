import { z } from "zod";

/** 購読の送信先の URL の長さの上限 */
export const PUSH_ENDPOINT_MAX_LENGTH = 2048;
/** 購読の鍵（base64url）の長さの上限。p256dh は 87 文字、auth は 22 文字になる */
export const PUSH_KEY_MAX_LENGTH = 200;

/** プッシュサービスの送信先。https だけを受け付ける（architecture §4.1） */
const endpoint = z.url({ protocol: /^https$/ }).max(PUSH_ENDPOINT_MAX_LENGTH);

const base64urlKey = z
  .string()
  .regex(/^[A-Za-z0-9_-]+$/)
  .max(PUSH_KEY_MAX_LENGTH);

/**
 * POST /api/push-subscriptions（schema §6.1）。
 * ブラウザの PushSubscription.toJSON() の形をそのまま受け付ける。expirationTime は保存しない
 */
export const CreatePushSubscriptionRequest = z.strictObject({
  endpoint,
  expirationTime: z.number().nullable().optional(),
  keys: z.strictObject({ p256dh: base64urlKey, auth: base64urlKey }),
});
export type CreatePushSubscriptionRequest = z.infer<typeof CreatePushSubscriptionRequest>;

/** DELETE /api/push-subscriptions。送信先の URL で購読を指定する */
export const DeletePushSubscriptionRequest = z.strictObject({ endpoint });
export type DeletePushSubscriptionRequest = z.infer<typeof DeletePushSubscriptionRequest>;

/** VAPID の公開鍵。P-256 の非圧縮点（65 バイト、先頭 0x04）を base64url で書くと、B で始まる 87 文字になる */
const vapidPublicKey = z.string().regex(/^B[A-Za-z0-9_-]{86}$/);

/**
 * GET /api/push-subscriptions/public-key。端末で購読するときに使う VAPID の公開鍵
 * （ブラウザの pushManager.subscribe の applicationServerKey）。
 * null は、Worker の Secrets に VAPID_PUBLIC_KEY が未登録か、公開鍵の形でない値であることを表す。
 * 前後の空白も直さずに null にする（送信側は Secrets の値をそのまま使うので、ここで直すと登録の誤りが隠れる）
 */
export const PushPublicKeyResponse = z.strictObject({ publicKey: vapidPublicKey.nullable() });
export type PushPublicKeyResponse = z.infer<typeof PushPublicKeyResponse>;
