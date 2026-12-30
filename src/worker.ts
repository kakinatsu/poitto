// Workers の入口（coding-guide §2.1）。db と runtime の実装を組み立て、api に渡す。
import { createApp } from "./api/app";
import { database } from "./db/client";
import { budgetBoxRepository } from "./db/repositories/budget-box-repository";
import { cardRepository } from "./db/repositories/card-repository";
import { categoryRepository } from "./db/repositories/category-repository";
import { dashboardRepository } from "./db/repositories/dashboard-repository";
import { expenseRepository } from "./db/repositories/expense-repository";
import { planRepository } from "./db/repositories/plan-repository";
import { recordRepository } from "./db/repositories/record-repository";
import { recurringCostRepository } from "./db/repositories/recurring-cost-repository";
import { reminderRepository } from "./db/repositories/reminder-repository";
import { settingsRepository } from "./db/repositories/settings-repository";
import { settlementRepository } from "./db/repositories/settlement-repository";
import { setupRepository } from "./db/repositories/setup-repository";
import { statementRepository } from "./db/repositories/statement-repository";
import { Instant } from "./domain/calendar/instant";
import { accessKeys } from "./runtime/access-keys";
import { systemClock } from "./runtime/clock";
import { pushSender } from "./runtime/push-sender";
import { sendReminders } from "./usecase/reminder/send-reminders";

/** wrangler.toml のバインディングと、Worker の Secrets（ダッシュボードか wrangler secret put で登録。docs/deployment.md 手順 7） */
export type Env = {
  readonly VAPID_PUBLIC_KEY?: string;
  readonly VAPID_PRIVATE_KEY?: string;
  readonly VAPID_SUBJECT?: string;
  readonly DB: D1Database;
  /** Cloudflare Access のチームドメイン（例：myteam.cloudflareaccess.com） */
  readonly ACCESS_TEAM_DOMAIN?: string;
  /** Access アプリケーションの AUD タグ */
  readonly ACCESS_AUD?: string;
  /** iPhone ショートカット専用。未設定ならショートカットだけを 401 で拒む */
  readonly SHORTCUT_TOKEN?: string;
};

/** 公開鍵は Worker のインスタンスの中で覚えておく（runtime/access-keys.ts）。チームドメインごとに 1 つ */
const keyCache = new Map<string, ReturnType<typeof accessKeys>>();

const accessConfig = (env: Env) => {
  const teamDomain = env.ACCESS_TEAM_DOMAIN?.trim();
  const audience = env.ACCESS_AUD?.trim();
  if (!teamDomain || !audience) {
    console.error(
      "ACCESS_TEAM_DOMAIN か ACCESS_AUD が未設定のため、Access JWT が必要な API を拒否します",
    );
    return null;
  }
  const keys = keyCache.get(teamDomain) ?? accessKeys(teamDomain);
  keyCache.set(teamDomain, keys);
  return { teamDomain, audience, keys };
};

export default {
  async scheduled(event, env) {
    const at = Instant.of(event.scheduledTime);
    if (at.isErr()) throw new Error("Cron の時刻が範囲外です");
    const db = database(env.DB);
    const result = await sendReminders({
      clock: { now: () => at.value },
      setup: setupRepository(db),
      reminders: reminderRepository(db),
      send: pushSender(env),
    });
    if (result.isErr()) throw new Error("通知の配信に失敗しました");
  },
  fetch(request, env, ctx) {
    const db = database(env.DB);
    const app = createApp({
      reminders: reminderRepository(db),
      setup: setupRepository(db),
      budgetBoxes: budgetBoxRepository(db),
      categories: categoryRepository(db),
      cards: cardRepository(db),
      expenses: expenseRepository(db),
      records: recordRepository(db),
      recurringCosts: recurringCostRepository(db),
      settings: settingsRepository(db),
      settlements: settlementRepository(db),
      dashboard: dashboardRepository(db),
      plan: planRepository(db),
      statements: statementRepository(db),
      clock: systemClock,
      access: accessConfig(env),
      ...(env.SHORTCUT_TOKEN === undefined ? {} : { shortcutToken: env.SHORTCUT_TOKEN }),
      ...(env.VAPID_PUBLIC_KEY === undefined ? {} : { vapidPublicKey: env.VAPID_PUBLIC_KEY }),
    });
    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
