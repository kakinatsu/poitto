// API のシナリオのテストで、本物のリポジトリとローカルの D1 を使ってアプリを組み立てる

import type { AccessAuthConfig } from "../../src/api/access-auth";
import { createApp } from "../../src/api/app";
import { buildDeps, jst } from "../integration/deps";
import { AUDIENCE, TEAM_DOMAIN, type TestKey } from "./access-token";

export const buildApp = (key: TestKey, access: Partial<AccessAuthConfig> | null = {}) => {
  const deps = buildDeps(jst("2026-12-10T08:00"));
  const app = createApp({
    ...deps,
    access:
      access === null
        ? null
        : {
            teamDomain: TEAM_DOMAIN,
            audience: AUDIENCE,
            keys: async () => [key.publicJwk],
            ...access,
          },
  });
  return { app, clock: deps.clock };
};

export type Call = (
  method: string,
  path: string,
  body?: unknown,
) => Promise<{ readonly status: number; readonly body: unknown }>;

/** JWT を付けて API を呼ぶ */
export const caller =
  (app: ReturnType<typeof buildApp>["app"], token: string): Call =>
  async (method, path, body) => {
    const response = await app.request(path, {
      method,
      headers: { "Cf-Access-Jwt-Assertion": token, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return {
      status: response.status,
      body: response.status === 204 ? null : await response.json(),
    };
  };
