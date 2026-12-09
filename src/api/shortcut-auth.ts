import type { MiddlewareHandler } from "hono";
import type { ErrorResponse } from "../contract/error";

const unauthorized: ErrorResponse = { error: { type: "Unauthorized" } };

const encoder = new TextEncoder();
const digest = (token: string) => crypto.subtle.digest("SHA-256", encoder.encode(token));

export const shortcutAuth =
  (secret: string | undefined): MiddlewareHandler =>
  async (c, next) => {
    const authorization = c.req.header("Authorization");
    const token = authorization?.match(/^Bearer +([A-Za-z0-9._~+/-]+=*)$/i)?.[1];
    if (!secret?.trim() || token === undefined) {
      return c.json(unauthorized, 401);
    }
    // 固定長のダイジェストを Workers の定時間比較で照合する。
    const [provided, expected] = await Promise.all([digest(token), digest(secret)]);
    const subtle = crypto.subtle;
    if (
      !("timingSafeEqual" in subtle) ||
      typeof subtle.timingSafeEqual !== "function" ||
      !subtle.timingSafeEqual(provided, expected)
    ) {
      return c.json(unauthorized, 401);
    }
    await next();
    return undefined;
  };
