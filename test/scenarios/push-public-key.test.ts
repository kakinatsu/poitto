import { expect, it } from "vitest";
import { createApp } from "../../src/api/app";
import { buildDeps, jst, useFreshDatabase } from "../integration/deps";
import { AUDIENCE, accessToken, createKey, TEAM_DOMAIN } from "./access-token";
import { caller } from "./app";

useFreshDatabase();

// P-256 の非圧縮点（65 バイト）を base64url で書いた形のダミー
const PUBLIC_KEY = `B${"A".repeat(86)}`;

const appWith = async (vapidPublicKey: string | undefined) => {
  const key = await createKey("vapid");
  const app = createApp({
    ...buildDeps(jst("2026-12-10T08:00")),
    access: { teamDomain: TEAM_DOMAIN, audience: AUDIENCE, keys: async () => [key.publicJwk] },
    ...(vapidPublicKey === undefined ? {} : { vapidPublicKey }),
  });
  return { app, call: caller(app, await accessToken(key)) };
};

const path = "/api/push-subscriptions/public-key";

it("Access の JWT がなければ公開鍵を返さない", async () => {
  const { app } = await appWith(PUBLIC_KEY);
  expect((await app.request(path)).status).toBe(401);
});

it("登録済みの公開鍵を返す。初回セットアップ前でも返す", async () => {
  const { call } = await appWith(PUBLIC_KEY);
  expect(await call("GET", path)).toEqual({ status: 200, body: { publicKey: PUBLIC_KEY } });
});

it.each([
  ["未登録", undefined],
  ["空", ""],
  ["base64url でない値", "not base64url!"],
  // 送信側は値をそのまま使うので、空白を直して返すと、画面ではオンにできるのに配信だけが失敗する
  ["前後に空白や改行を含む値", ` ${PUBLIC_KEY}\n`],
  ["取り違えて登録した秘密鍵の長さ（43 文字）", "A".repeat(43)],
])("公開鍵が%sなら null を返す", async (_, value) => {
  const { call } = await appWith(value);
  expect(await call("GET", path)).toEqual({ status: 200, body: { publicKey: null } });
});
