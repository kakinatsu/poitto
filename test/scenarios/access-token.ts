// テスト用の Cloudflare Access の JWT。本物と同じ RS256 の鍵の組をテストの中で作り、署名する
import { sign } from "hono/jwt";

export const TEAM_DOMAIN = "example-team.cloudflareaccess.com";
export const AUDIENCE = "test-aud-tag";

type KeyWithId = JsonWebKey & { readonly kid: string; readonly alg: string };
export type TestKey = { readonly publicJwk: KeyWithId; readonly privateJwk: KeyWithId };

export const createKey = async (kid: string): Promise<TestKey> => {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  if (!("privateKey" in pair)) {
    throw new Error("鍵の組を作れません");
  }
  const [publicJwk, privateJwk] = await Promise.all([
    crypto.subtle.exportKey("jwk", pair.publicKey),
    crypto.subtle.exportKey("jwk", pair.privateKey),
  ]);
  if (publicJwk instanceof ArrayBuffer || privateJwk instanceof ArrayBuffer) {
    throw new Error("JWK として書き出せません");
  }
  return {
    publicJwk: { ...publicJwk, kid, alg: "RS256" },
    privateJwk: { ...privateJwk, kid, alg: "RS256" },
  };
};

/** テストで現在時刻を読まずに済むよう、期限は遠い未来（2100-01-01）に固定する。期限切れの例は過去の値で作る */
const FAR_FUTURE = 4_102_444_800;

/** Access が付ける JWT と同じ形の主張（iss はチームドメインの URL、aud は AUD タグの配列） */
export const accessToken = (key: TestKey, overrides: Record<string, unknown> = {}) =>
  sign(
    {
      iss: `https://${TEAM_DOMAIN}`,
      aud: [AUDIENCE],
      sub: "user-1",
      email: "someone@example.com",
      iat: 1_700_000_000,
      exp: FAR_FUTURE,
      ...overrides,
    },
    key.privateJwk,
    "RS256",
  );
