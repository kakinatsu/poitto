// Access の公開鍵の取得と、覚えておく期間（src/runtime/access-keys.ts）
import { afterEach, describe, expect, it, vi } from "vitest";
import { accessKeys } from "../../../src/runtime/access-keys";

const key = { kty: "RSA", kid: "k1", n: "x", e: "AQAB" };

const stubFetch = (responses: Response[]) => {
  const urls: string[] = [];
  const fetcher = async (url: string) => {
    urls.push(url);
    const next = responses.shift();
    if (next === undefined) {
      throw new Error("想定より多く取りに来た");
    }
    return next;
  };
  return { fetcher, urls };
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => {
  vi.useRealTimers();
});

describe("accessKeys", () => {
  it("チームドメインの certs から取り、1 時間は覚えておく。refresh なら取り直す", async () => {
    vi.useFakeTimers({ now: 0, toFake: ["Date"] });
    const { fetcher, urls } = stubFetch([
      json({ keys: [key] }),
      json({ keys: [] }),
      json({ keys: [key] }),
    ]);
    const keys = accessKeys("team.cloudflareaccess.com", fetcher);
    expect(await keys(false)).toEqual([key]);
    expect(await keys(false)).toEqual([key]);
    expect(urls).toEqual(["https://team.cloudflareaccess.com/cdn-cgi/access/certs"]);
    expect(await keys(true)).toEqual([]);
    vi.setSystemTime(60 * 60 * 1000);
    expect(await keys(false)).toEqual([key]);
    expect(urls).toHaveLength(3);
  });

  it("取得に失敗したら例外（api の onError で 500）", async () => {
    const { fetcher } = stubFetch([json({}, 503)]);
    await expect(accessKeys("t", fetcher)(false)).rejects.toThrow(/503/);
  });

  it.each([[null], [{}], [{ keys: "x" }]])("形が違う応答 %j は例外", async (body) => {
    const { fetcher } = stubFetch([json(body)]);
    await expect(accessKeys("t", fetcher)(false)).rejects.toThrow(/形/);
  });

  it("keys の中のオブジェクトでないものは捨てる", async () => {
    const { fetcher } = stubFetch([json({ keys: [key, "x", null] })]);
    expect(await accessKeys("t", fetcher)(false)).toEqual([key]);
  });
});
