// Worker 側での Cloudflare Access の JWT 検証（architecture §4.1、coding-guide §7 段階 3 の目安：
// 「有効な JWT を持たないリクエストは拒否されること」）
import { describe, expect, it } from "vitest";
import { useFreshDatabase } from "../integration/deps";
import { AUDIENCE, accessToken, createKey } from "./access-token";
import { buildApp } from "./app";

useFreshDatabase();

const get = (app: ReturnType<typeof buildApp>["app"], token?: string) =>
  app.request("/api/dashboard", {
    headers: token === undefined ? {} : { "Cf-Access-Jwt-Assertion": token },
  });

const unauthorized = { error: { type: "Unauthorized" } };

describe("Access の JWT 検証", () => {
  it("正しい JWT なら通る（セットアップ前なので 409 が返る）", async () => {
    const key = await createKey("k1");
    const { app } = buildApp(key);
    expect((await get(app, await accessToken(key))).status).toBe(409);
  });

  it("aud が単一の文字列でも通る", async () => {
    const key = await createKey("k1");
    const { app } = buildApp(key);
    expect((await get(app, await accessToken(key, { aud: AUDIENCE }))).status).toBe(409);
  });

  it.each([
    ["ヘッダーが無い", undefined],
    ["JWT の形でない", "not-a-jwt"],
  ])("%s なら 401", async (_, token) => {
    const key = await createKey("k1");
    const { app } = buildApp(key);
    const r = await get(app, token);
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual(unauthorized);
  });

  it.each([
    ["別の Access アプリの aud", { aud: ["other-app"] }],
    ["別のチームの iss", { iss: "https://other-team.cloudflareaccess.com" }],
    ["期限切れ（2001 年）", { exp: 1_000_000_000 }],
    ["まだ有効になっていない（2100 年から）", { nbf: 4_102_444_800 }],
  ])("%s なら 401", async (_, overrides) => {
    const key = await createKey("k1");
    const { app } = buildApp(key);
    expect((await get(app, await accessToken(key, overrides))).status).toBe(401);
  });

  it("知らない鍵で署名された JWT は、鍵を取り直しても見つからなければ 401", async () => {
    const key = await createKey("k1");
    const stranger = await createKey("k2");
    const refreshed: boolean[] = [];
    const { app } = buildApp(key, {
      keys: async (refresh) => {
        refreshed.push(refresh);
        return [key.publicJwk];
      },
    });
    expect((await get(app, await accessToken(stranger))).status).toBe(401);
    expect(refreshed).toEqual([false, true]);
  });

  it("鍵の入れ替え直後：覚えた鍵に無い kid なら取り直して検証する", async () => {
    const oldKey = await createKey("k1");
    const newKey = await createKey("k2");
    const { app } = buildApp(oldKey, {
      keys: async (refresh) =>
        refresh ? [oldKey.publicJwk, newKey.publicJwk] : [oldKey.publicJwk],
    });
    expect((await get(app, await accessToken(newKey))).status).toBe(409);
  });

  it("同じ kid で署名が違う（偽造）なら、取り直さずに 401", async () => {
    const key = await createKey("k1");
    const forged = await createKey("k1");
    const refreshed: boolean[] = [];
    const { app } = buildApp(key, {
      keys: async (refresh) => {
        refreshed.push(refresh);
        return [key.publicJwk];
      },
    });
    expect((await get(app, await accessToken(forged))).status).toBe(401);
    expect(refreshed).toEqual([false]);
  });

  it("チームドメインや AUD が未設定なら、正しい JWT でもすべて 401（設定漏れで素通しにしない）", async () => {
    const key = await createKey("k1");
    const { app } = buildApp(key, null);
    expect((await get(app, await accessToken(key))).status).toBe(401);
  });
});
