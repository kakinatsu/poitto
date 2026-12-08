// API の応答を、contract のスキーマで読み直す（coding-guide §2.5 state）。
// 型は Hono RPC でも付くが、応答が本当にその形かは実行時にしか分からないため、ここで確かめる
import { type ApiError, ErrorResponse } from "../../contract/error";

/**
 * 呼び出しの結果。
 * - failed：API が失敗の応答（{ error }）を返した
 * - unreachable：通信できなかったか、API ではない応答だった。Cloudflare Access のログインが切れると、
 *   API の代わりにログイン画面への転送が返り、ここに来る
 */
export type CallResult<T> =
  | { readonly kind: "ok"; readonly value: T }
  | { readonly kind: "failed"; readonly error: ApiError }
  | { readonly kind: "unreachable" };

/** contract の Zod スキーマのうち、ここで使う部分（state は zod を直接 import しない。coding-guide §2.5） */
type Schema<T> = {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
};

/** hono/client の応答のうち、ここで使う部分 */
type JsonResponse = { readonly ok: boolean; json(): Promise<unknown> };

const readJson = async (response: JsonResponse): Promise<unknown> => {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
};

/** fetch を呼び、成功なら schema、失敗なら ErrorResponse で読む。どちらでも読めなければ unreachable */
export const call = async <T>(
  request: () => Promise<JsonResponse>,
  schema: Schema<T>,
): Promise<CallResult<T>> => {
  let response: JsonResponse;
  try {
    response = await request();
  } catch {
    return { kind: "unreachable" };
  }
  const body = await readJson(response);
  if (response.ok) {
    const parsed = schema.safeParse(body);
    return parsed.success ? { kind: "ok", value: parsed.data } : { kind: "unreachable" };
  }
  const failure = ErrorResponse.safeParse(body);
  return failure.success ? { kind: "failed", error: failure.data.error } : { kind: "unreachable" };
};
