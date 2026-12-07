import type { Context } from "hono";
import type { Failure } from "./error-response";

/** 失敗を応答にする。本文は contract の ErrorResponse の形 */
export const fail = (c: Context, failure: Failure) => c.json(failure.body, failure.status);
