// hono/client のクライアントを作る唯一のファイル（coding-guide §2.5）
import { hc } from "hono/client";
import type { AppType } from "../../api/app-type";

/** 同じオリジンの /api を呼ぶ。Cloudflare Access の Cookie はブラウザが自動で付ける */
export const api = hc<AppType>("/").api;
