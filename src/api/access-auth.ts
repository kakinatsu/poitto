// Worker 側での Cloudflare Access の JWT 検証（architecture §4.1）。
// Access の前段の設定漏れやバイパス経路があっても、未認証のリクエストがデータへ届かないようにする。
// 手順は Cloudflare の公式の説明（Validate JWTs）に従う：Cf-Access-Jwt-Assertion ヘッダーの JWT を、
// チームドメインの公開鍵（RS256）で検証し、iss がチームドメイン、aud が Access アプリの AUD タグであることを確かめる。
import type { MiddlewareHandler } from "hono";
import { decode, verifyWithJwks } from "hono/jwt";
import type { ErrorResponse } from "../contract/error";

/** JWT の検証に要る設定。チームドメインと AUD タグは Workers の Secrets から渡す（docs/deployment.md 手順 7） */
export type AccessAuthConfig = {
  /** 例：myteam.cloudflareaccess.com */
  readonly teamDomain: string;
  /** Access アプリケーションの AUD タグ */
  readonly audience: string;
  /** 公開鍵。refresh が true なら取り直す */
  readonly keys: (refresh: boolean) => Promise<readonly JsonWebKey[]>;
};

const unauthorized: ErrorResponse = { error: { type: "Unauthorized" } };

const verify = async (
  token: string,
  config: AccessAuthConfig,
  keys: readonly JsonWebKey[],
): Promise<boolean> => {
  try {
    await verifyWithJwks(token, {
      keys: [...keys],
      allowedAlgorithms: ["RS256"],
      verification: { iss: `https://${config.teamDomain}`, aud: config.audience },
    });
    return true;
  } catch {
    return false;
  }
};

/** 覚えている鍵に、トークンの kid が無いか。鍵が入れ替わった直後なら、取り直すと検証できる */
const signedWithUnknownKey = (token: string, keys: readonly JsonWebKey[]): boolean => {
  try {
    const { kid } = decode(token).header;
    return kid !== undefined && !keys.some((key) => "kid" in key && key.kid === kid);
  } catch {
    return false;
  }
};

/**
 * config が null（Secrets の設定漏れ）なら、すべてのリクエストを拒む。
 * 設定漏れのときに「検証しない」側へ倒れると、Access の前段だけが頼りになるため
 */
export const accessAuth =
  (config: AccessAuthConfig | null): MiddlewareHandler =>
  async (c, next) => {
    const token = c.req.header("Cf-Access-Jwt-Assertion");
    if (config === null || token === undefined) {
      return c.json(unauthorized, 401);
    }
    const keys = await config.keys(false);
    const ok =
      (await verify(token, config, keys)) ||
      (signedWithUnknownKey(token, keys) && (await verify(token, config, await config.keys(true))));
    if (!ok) {
      return c.json(unauthorized, 401);
    }
    await next();
    return undefined;
  };
