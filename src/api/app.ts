// API の入口（coding-guide §4.6）。ハンドラーは「検証 → ユースケースの呼び出し → 応答への対応づけ」だけを行う。
import { Hono } from "hono";
import type {
  CategoryRepository,
  Clock,
  DashboardRepository,
  ExpenseRepository,
  SetupRepository,
} from "../usecase/ports";
import { type AccessAuthConfig, accessAuth } from "./access-auth";
import { internalError } from "./error-response";
import { categoryRoutes } from "./routes/categories";
import { dashboardRoutes } from "./routes/dashboard";
import { expenseRoutes } from "./routes/expenses";
import { setupRoutes } from "./routes/setup";

export type ApiDeps = {
  readonly setup: SetupRepository;
  readonly categories: CategoryRepository;
  readonly expenses: ExpenseRepository;
  readonly dashboard: DashboardRepository;
  readonly clock: Clock;
  /** null は Secrets の設定漏れ。すべてのリクエストを 401 で拒む */
  readonly access: AccessAuthConfig | null;
};

export const createApp = (deps: ApiDeps) =>
  new Hono()
    .basePath("/api")
    // ショートカット用（/api/shortcut/*）だけは、段階 4 で Bearer トークンの検証に分ける（architecture §4.1）。
    // それまでは、/api のすべてで Access の JWT を求める
    .use(accessAuth(deps.access))
    .route("/", setupRoutes(deps))
    .route("/", categoryRoutes(deps))
    .route("/", expenseRoutes(deps))
    .route("/", dashboardRoutes(deps))
    // 想定外の失敗（D1 に接続できないなど）は 500 にまとめる。中身は応答に出さず、ログにだけ残す（coding-guide §4.4）
    .onError((error, c) => {
      console.error(error);
      return c.json(internalError.body, internalError.status);
    });

export type App = ReturnType<typeof createApp>;
