// Cloudflare Access の署名の公開鍵（JWKS）を取ってくる（architecture §4.1、
// https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/）。
// 鍵は定期的に入れ替わるので、コードに固定せず、チームドメインの certs から読む。

/** 鍵を覚えておく時間。Access は鍵を 6 週間ごとに入れ替え、古い鍵も 7 日間は有効なので、1 時間で足りる */
const CACHE_MS = 60 * 60 * 1000;

type Cached = { readonly keys: readonly JsonWebKey[]; readonly fetchedAt: number };

/**
 * チームドメイン（例：myteam.cloudflareaccess.com）の公開鍵を返す関数を作る。
 * 同じ Worker の中では 1 時間覚えておき、毎回の問い合わせを避ける。
 * refresh を true にすると覚えた鍵を捨てて取り直す（見知らぬ鍵で署名されていたとき、入れ替え直後の可能性があるため）
 */
export const accessKeys = (
  teamDomain: string,
  fetcher: (url: string) => Promise<Response> = (url) => fetch(url),
): ((refresh: boolean) => Promise<readonly JsonWebKey[]>) => {
  const cache: { current: Cached | null } = { current: null };
  return async (refresh) => {
    const now = Date.now();
    const cached = cache.current;
    if (!refresh && cached !== null && now - cached.fetchedAt < CACHE_MS) {
      return cached.keys;
    }
    const response = await fetcher(`https://${teamDomain}/cdn-cgi/access/certs`);
    if (!response.ok) {
      throw new Error(`Access の公開鍵を取得できません（HTTP ${response.status}）`);
    }
    const body: unknown = await response.json();
    const keys = readKeys(body);
    cache.current = { keys, fetchedAt: now };
    return keys;
  };
};

const readKeys = (body: unknown): readonly JsonWebKey[] => {
  if (typeof body !== "object" || body === null || !("keys" in body) || !Array.isArray(body.keys)) {
    throw new Error("Access の公開鍵の形が想定と違います");
  }
  return body.keys.filter((k): k is JsonWebKey => typeof k === "object" && k !== null);
};
