// API の入口（coding-guide §4.6）。ハンドラーは「検証 → ユースケースの呼び出し → 応答への対応づけ」だけを行う。
import { type Context, Hono, type MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type {
  BudgetBoxRepository,
  CardRepository,
  CategoryRepository,
  Clock,
  DashboardRepository,
  ExpenseRepository,
  PlanRepository,
  RecordRepository,
  RecurringCostRepository,
  ReminderRepository,
  SettingsRepository,
  SettlementRepository,
  SetupRepository,
  StatementRepository,
} from "../usecase/ports";
import { type AccessAuthConfig, accessAuth } from "./access-auth";
import { internalError, malformedBody } from "./error-response";
import { budgetBoxRoutes } from "./routes/budget-boxes";
import { cardRoutes } from "./routes/cards";
import { categoryRoutes } from "./routes/categories";
import { dashboardRoutes } from "./routes/dashboard";
import { expenseRoutes } from "./routes/expenses";
import { planRoutes } from "./routes/plan";
import { pushSubscriptionRoutes } from "./routes/push-subscriptions";
import { recordRoutes } from "./routes/records";
import { recurringCostRoutes } from "./routes/recurring-costs";
import { settingsRoutes } from "./routes/settings";
import { settlementDraftRoutes } from "./routes/settlement-draft";
import { settlementHistoryRoutes } from "./routes/settlement-history";
import { setupRoutes } from "./routes/setup";
import { shortcutExpensePath, shortcutExpenseRoutes } from "./routes/shortcut-expenses";
import { statementRoutes } from "./routes/statement";
import { shortcutAuth } from "./shortcut-auth";

export type ApiDeps = {
  readonly reminders: ReminderRepository;
  readonly statements: StatementRepository;
  readonly setup: SetupRepository;
  readonly budgetBoxes: BudgetBoxRepository;
  readonly categories: CategoryRepository;
  readonly cards: CardRepository;
  readonly expenses: ExpenseRepository;
  readonly records: RecordRepository;
  readonly recurringCosts: RecurringCostRepository;
  readonly settings: SettingsRepository;
  readonly settlements: SettlementRepository;
  readonly dashboard: DashboardRepository;
  readonly plan: PlanRepository;
  readonly clock: Clock;
  /** null は Secrets の設定漏れ。Access が必要なリクエストを 401 で拒む */
  readonly access: AccessAuthConfig | null;
  readonly shortcutToken?: string;
  /** Web Push の VAPID の公開鍵（Worker の Secrets）。画面が端末を購読するときに使う */
  readonly vapidPublicKey?: string;
};

const apiPath = "/api";

const apiAuth = (deps: ApiDeps): MiddlewareHandler => {
  const jwt = accessAuth(deps.access);
  const bearer = shortcutAuth(deps.shortcutToken);
  // パスだけでなくメソッドも絞り、他の API では専用トークンを認証に使わない。
  return (c, next) =>
    c.req.method === "POST" && c.req.path === `${apiPath}${shortcutExpensePath}`
      ? bearer(c, next)
      : jwt(c, next);
};

export const createApp = (deps: ApiDeps) =>
  new Hono()
    .basePath(apiPath)
    .use(apiAuth(deps))
    .route("/", shortcutExpenseRoutes(deps))
    .route("/", statementRoutes(deps))
    .route("/", pushSubscriptionRoutes(deps))
    .route("/", setupRoutes(deps))
    .route("/", budgetBoxRoutes(deps))
    .route("/", categoryRoutes(deps))
    .route("/", cardRoutes(deps))
    .route("/", expenseRoutes(deps))
    .route("/", recordRoutes(deps))
    .route("/", dashboardRoutes(deps))
    .route("/", planRoutes(deps))
    .route("/", recurringCostRoutes(deps))
    .route("/", settingsRoutes(deps))
    .route("/", settlementDraftRoutes(deps))
    .route("/", settlementHistoryRoutes(deps))
    .onError((error, c) => {
      // 本文が JSON として読めないと、Hono の検証が Zod に渡す前に 400 の例外を投げる。契約どおり InvalidRequest にする
      if (error instanceof HTTPException && error.status === 400) {
        return c.json(malformedBody.body, malformedBody.status);
      }
      // 想定外の失敗（D1 に接続できないなど）は 500 にまとめる。中身は応答に出さない（coding-guide §4.4）
      logUnexpected(error, c);
      return c.json(internalError.body, internalError.status);
    });

/**
 * 想定外の失敗をログに残す。例外のメッセージや本体は出さない。
 * Drizzle のクエリの失敗はメッセージに SQL の引数（支出の金額やメモ）を含むので、Worker のログに家計の値が残りうるため。
 * 代わりに、失敗の種類・操作・照合用の ID（Cloudflare の cf-ray）だけを出す
 */
const logUnexpected = (error: unknown, c: Context) => {
  const nameOf = (e: unknown) => (e instanceof Error ? e.name : typeof e);
  console.error(
    JSON.stringify({
      event: "unexpected_error",
      error: nameOf(error),
      cause: error instanceof Error && error.cause !== undefined ? nameOf(error.cause) : null,
      operation: `${c.req.method} ${c.req.routePath}`,
      rayId: c.req.header("cf-ray") ?? null,
    }),
  );
};

export type App = ReturnType<typeof createApp>;
