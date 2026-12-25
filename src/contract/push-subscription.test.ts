import { describe, expect, it } from "vitest";
import {
  CreatePushSubscriptionRequest,
  DeletePushSubscriptionRequest,
  PUSH_ENDPOINT_MAX_LENGTH,
  PUSH_KEY_MAX_LENGTH,
  PushPublicKeyResponse,
} from "./push-subscription";

// ダミーの値。実在する購読ではない
const subscription = {
  endpoint: "https://push.example.com/send/abc",
  expirationTime: null,
  keys: { p256dh: "BNcR-_dummyKey0123456789", auth: "dummyAuth_0123456789-_" },
};

describe("CreatePushSubscriptionRequest（POST /api/push-subscriptions）", () => {
  it("PushSubscription.toJSON() の形を受け付ける", () => {
    expect(CreatePushSubscriptionRequest.parse(subscription)).toEqual(subscription);
  });
  it("expirationTime は省略・数値にできる", () => {
    const { expirationTime: _, ...rest } = subscription;
    expect(CreatePushSubscriptionRequest.safeParse(rest).success).toBe(true);
    expect(
      CreatePushSubscriptionRequest.safeParse({ ...subscription, expirationTime: 1_765_000_000 })
        .success,
    ).toBe(true);
  });
  it.each([
    "http://push.example.com/send/abc",
    "ftp://push.example.com/a",
    "httpsx://push.example.com/a",
    "xhttps://push.example.com/a",
    "push.example.com/a",
    "",
  ])("https 以外の送信先 %j を拒む", (endpoint) => {
    expect(CreatePushSubscriptionRequest.safeParse({ ...subscription, endpoint }).success).toBe(
      false,
    );
  });
  it(`送信先の URL は ${PUSH_ENDPOINT_MAX_LENGTH} 文字まで`, () => {
    expect(PUSH_ENDPOINT_MAX_LENGTH).toBe(2048);
    const url = (n: number) => `https://p.example/${"a".repeat(n - "https://p.example/".length)}`;
    expect(
      CreatePushSubscriptionRequest.safeParse({ ...subscription, endpoint: url(2048) }).success,
    ).toBe(true);
    expect(
      CreatePushSubscriptionRequest.safeParse({ ...subscription, endpoint: url(2049) }).success,
    ).toBe(false);
  });
  it.each([
    { p256dh: "", auth: "a" },
    { p256dh: "a+b", auth: "a" },
    { p256dh: "a", auth: "a/b" },
    { p256dh: "a", auth: "a=" },
    { p256dh: "a" },
    { p256dh: "a", auth: "a", extra: "a" },
  ])("base64url でない鍵や、鍵の過不足 %j を拒む", (keys) => {
    expect(CreatePushSubscriptionRequest.safeParse({ ...subscription, keys }).success).toBe(false);
  });
  it(`鍵は ${PUSH_KEY_MAX_LENGTH} 文字まで`, () => {
    expect(PUSH_KEY_MAX_LENGTH).toBe(200);
    const keys = (n: number) => ({ p256dh: "a".repeat(n), auth: "a" });
    expect(
      CreatePushSubscriptionRequest.safeParse({ ...subscription, keys: keys(200) }).success,
    ).toBe(true);
    expect(
      CreatePushSubscriptionRequest.safeParse({ ...subscription, keys: keys(201) }).success,
    ).toBe(false);
  });
  it("知らないキーを拒む", () => {
    expect(CreatePushSubscriptionRequest.safeParse({ ...subscription, x: 1 }).success).toBe(false);
  });
});

describe("DeletePushSubscriptionRequest", () => {
  it("送信先の URL だけを受け付ける", () => {
    expect(DeletePushSubscriptionRequest.parse({ endpoint: subscription.endpoint })).toEqual({
      endpoint: subscription.endpoint,
    });
    expect(DeletePushSubscriptionRequest.safeParse(subscription).success).toBe(false);
    expect(
      DeletePushSubscriptionRequest.safeParse({ endpoint: "http://push.example.com/a" }).success,
    ).toBe(false);
  });
});

describe("PushPublicKeyResponse（GET /api/push-subscriptions/public-key）", () => {
  // P-256 の非圧縮点（65 バイト）を base64url で書くと 87 文字になる。値はダミー
  const publicKey = `B${"A".repeat(86)}`;
  it("base64url の公開鍵と、未登録を表す null を受け付ける", () => {
    expect(PushPublicKeyResponse.parse({ publicKey })).toEqual({ publicKey });
    expect(PushPublicKeyResponse.parse({ publicKey: null })).toEqual({ publicKey: null });
  });
  it.each([
    "",
    "abc=",
    "a+b/c",
    `${publicKey}\n`,
    ` ${publicKey}`,
    `A${"A".repeat(86)}`,
    `B${"A".repeat(85)}`,
    `B${"A".repeat(87)}`,
    "A".repeat(43),
  ])("P-256 の公開鍵の形でない %j を拒む", (value) => {
    expect(PushPublicKeyResponse.safeParse({ publicKey: value }).success).toBe(false);
  });
  it("項目の省略と余分な項目を拒む", () => {
    expect(PushPublicKeyResponse.safeParse({}).success).toBe(false);
    expect(PushPublicKeyResponse.safeParse({ publicKey, extra: 1 }).success).toBe(false);
  });
});
