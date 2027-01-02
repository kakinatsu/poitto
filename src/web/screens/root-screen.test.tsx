import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RootScreen } from "./root-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const TestRouter = ({ initialPath = "/" }: { readonly initialPath?: string }) => {
  const [path, setPath] = useState(initialPath);
  return (
    <SWRConfig value={{ provider: () => new Map() }}>
      <RootScreen path={path} onNavigate={(to) => setPath(to)} />
    </SWRConfig>
  );
};

describe("RootScreen（画面遷移と残額更新の結合確認）", () => {
  it("NotSetUp では /setup（6問）→ /setup/categories → /setup/recurring-costs → / と初回導入を通しで進められる", async () => {
    let setUpDone = false;
    let categories: readonly {
      id: number;
      name: string;
      budgetBoxId: number;
      archived: boolean;
    }[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/setup") && init?.method === "POST") {
          setUpDone = true;
          return Promise.resolve(
            Response.json(
              {
                settings: {
                  payday: 25,
                  reminderOffsetDays: 3,
                  defaultSalary: 250_000,
                  pushEnabled: false,
                  shortcutDefaultCategoryId: null,
                  sweepRule: { kind: "savings_only" },
                },
                budgetBoxes: [
                  { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 600 },
                  { id: 2, kind: "period", name: "それ以外", cycleAmount: 38_000 },
                ],
                cards: [{ id: 1, name: "楽天カード", archived: false }],
                cycle: {
                  id: 1,
                  startedAt: "2026-12-10T00:00:00.000Z",
                  openingNetBalance: 10_000,
                  boxes: [
                    { kind: "weekday", budgetBoxId: 1, dailyAmount: 600, cycleAmount: 7_200 },
                    { kind: "period", budgetBoxId: 2, cycleAmount: 22_800 },
                  ],
                },
              },
              { status: 201 },
            ),
          );
        }
        if (url.includes("/api/setup/first-cycle?payday=25")) {
          return Promise.resolve(
            Response.json({
              today: "2026-12-10",
              settlementTargetDate: "2026-12-28",
              days: 18,
              weekdays: 12,
            }),
          );
        }
        if (!setUpDone) {
          return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
        }
        if (url.endsWith("/api/categories") && init?.method === "PUT") {
          categories = [
            {
              id: 1,
              name: "昼ごはん",
              budgetBoxId: 1,
              archived: false,
            },
            {
              id: 2,
              name: "食費",
              budgetBoxId: 2,
              archived: false,
            },
          ];
          return Promise.resolve(Response.json({ categories }));
        }
        if (url.endsWith("/api/categories")) {
          return Promise.resolve(Response.json({ categories }));
        }
        if (url.endsWith("/api/recurring-costs/markdown")) {
          return Promise.resolve(Response.json({ markdown: "# 定期支出マスタ" }));
        }
        if (url.endsWith("/api/recurring-costs")) {
          return Promise.resolve(Response.json({ today: "2026-12-10", recurringCosts: [] }));
        }
        return Promise.resolve(
          Response.json({
            cycleId: 1,
            today: "2026-12-10",
            cycleStartedOn: "2026-12-10",
            settlementTargetDate: "2026-12-28",
            boxes: [
              {
                kind: "weekday",
                budgetBoxId: 1,
                name: "昼ごはん",
                dailyAmount: 600,
                cycleAmount: 7_200,
                today: { kind: "weekday", remaining: 600 },
                carriedOver: 0,
                overflowToday: null,
              },
              {
                kind: "period",
                budgetBoxId: 2,
                name: "それ以外",
                cycleAmount: 22_800,
                weekAllowance: 22_800,
                weekAllowanceChange: 0,
                weekRemaining: 22_800,
                cycleRemaining: 22_800,
                overflowReceived: 0,
                dailyGuide: 1_000,
              },
            ],
            fromSavingsTotal: 0,
            settlementDue: false,
          }),
        );
      }),
    );

    render(<TestRouter />);

    // 1. /setup（6 問）
    expect(await screen.findByRole("heading", { name: "給料日は毎月何日ですか？" })).toBeDefined();
    fireEvent.change(screen.getByRole("textbox", { name: "毎月の給料日" }), {
      target: { value: "25" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.change(screen.getByRole("textbox", { name: "給料の手取り目安" }), {
      target: { value: "250000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.change(screen.getByRole("textbox", { name: "昼ごはんの 1 日の目安額" }), {
      target: { value: "600" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.change(screen.getByRole("textbox", { name: "昼ごはん以外の 1 サイクル予算" }), {
      target: { value: "38000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.change(screen.getByRole("textbox", { name: "メイン口座" }), {
      target: { value: "30000" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "デビット口座" }), {
      target: { value: "20000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "カードを追加" }));
    fireEvent.change(screen.getByRole("textbox", { name: "カード名" }), {
      target: { value: "楽天カード" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "次回請求額" }), {
      target: { value: "40000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    expect(
      (await screen.findByRole("textbox", { name: "初回サイクルの昼ごはん以外の額" })).getAttribute(
        "value",
      ),
    ).toBe("22800");
    fireEvent.click(screen.getByRole("button", { name: "登録して次へ" }));

    // 2. /setup/categories
    expect(
      await screen.findByRole("heading", { name: "支出のカテゴリを選んでください" }),
    ).toBeDefined();
    expect(screen.getAllByRole("button", { name: "それ以外" }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "登録して次へ" }));

    // 3. /setup/recurring-costs
    expect(
      await screen.findByRole("heading", { name: "毎月の決まった支払いを登録できます" }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "あとで登録する" }));

    // 4. /（ホーム）
    expect(await screen.findByRole("heading", { name: "ホーム" })).toBeDefined();
    expect(screen.getAllByText("22,800円").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("600円").length).toBeGreaterThanOrEqual(1);
  });

  it("支出を記録するとダッシュボードが再取得され、ホームの枠の残りとトーストが更新される", async () => {
    let remaining = 42_000;
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/expenses") && init?.method === "POST") {
        remaining -= 1200;
        return Promise.resolve(
          Response.json(
            {
              expense: {
                id: 1,
                occurredOn: "2026-12-10",
                amount: 1200,
                pointsUsed: 0,
                categoryId: 1,
                memo: null,
                fromSavings: false,
                createdAt: "2026-12-10T09:00:00.000Z",
                source: "web",
              },
              box: {
                kind: "period",
                budgetBoxId: 2,
                name: "それ以外",
                cycleAmount: 42_000,
                weekAllowance: 42_000,
                weekAllowanceChange: 0,
                weekRemaining: remaining,
                cycleRemaining: remaining,
                overflowReceived: 0,
                dailyGuide: 1_000,
              },
              fromSavingsTotal: 0,
            },
            { status: 201 },
          ),
        );
      }
      if (url.endsWith("/api/dashboard")) {
        return Promise.resolve(
          Response.json({
            cycleId: 1,
            today: "2026-12-10",
            cycleStartedOn: "2026-11-25",
            settlementTargetDate: "2026-12-25",
            boxes: [
              {
                kind: "period",
                budgetBoxId: 2,
                name: "それ以外",
                cycleAmount: 42_000,
                weekAllowance: 42_000,
                weekAllowanceChange: 0,
                weekRemaining: remaining,
                cycleRemaining: remaining,
                overflowReceived: 0,
                dailyGuide: 1_000,
              },
            ],
            fromSavingsTotal: 0,
            settlementDue: false,
          }),
        );
      }
      return Promise.resolve(
        Response.json({
          categories: [
            {
              id: 1,
              name: "食費",
              budgetBoxId: 2,
              archived: false,
            },
          ],
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<TestRouter />);
    expect(await screen.findAllByText("42,000円")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "記録" }));
    fireEvent.change(screen.getByRole("textbox", { name: "金額" }), {
      target: { value: "1200" },
    });
    fireEvent.click(screen.getByRole("button", { name: "記録する" }));

    expect((await screen.findAllByText("40,800円")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("status").textContent).toBe(
      "記録 1,200円（食費）\n今週の残り 40,800円",
    );
  });

  it("明細・精算ハブ・精算詳細、設定ハブ配下、/settlement/wizard、未知パスへ遷移できる", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/records")) return Promise.resolve(Response.json({ expenses: [] }));
        if (url.endsWith("/api/expenses")) return Promise.resolve(Response.json({ expenses: [] }));
        if (url.endsWith("/api/settlements")) {
          return Promise.resolve(
            Response.json({
              settlements: [
                {
                  id: 1,
                  cycleId: 1,
                  startedAt: "2026-11-25T00:00:00.000Z",
                  completedAt: "2026-12-01T00:00:00.000Z",
                  payMonth: { year: 2026, month: 12 },
                  input: {
                    salary: 250_000,
                    extraIncome: 0,
                    extraIncomeMemo: null,
                    costLines: [],
                    balances: {
                      main: 100_000,
                      debit: 20_000,
                      suica: 0,
                      paypay: 0,
                      cash: 0,
                      cards: [],
                    },
                    nextVariableBudget: 50_000,
                  },
                  result: {
                    netBalance: 120_000,
                    unreflectedCostTotal: 0,
                    chargedCostTotal: 70_000,
                    previousOutflow: 0,
                    expectedNetBalance: 120_000,
                    unrecordedAmount: 0,
                    fromSavingsTotal: 0,
                    flowSweep: 50_000,
                    mainRequired: 70_000,
                    totalSweep: 65_000,
                    debitRefill: 30_000,
                    mainRemaining: 30_000,
                    sweepReduction: 0,
                    savingsNet: 65_000,
                    allocation: { kind: "surplus", extraRepayment: 0, savings: 65_000 },
                  },
                  budgetLeftover: {
                    boxes: [
                      { budgetBoxId: 1, name: "昼ごはん", leftover: 2_200 },
                      { budgetBoxId: 2, name: "それ以外", leftover: 3_500 },
                    ],
                    unrecorded: -1_200,
                    total: 4_500,
                  },
                  transfers: [{ id: 11, kind: "debit_refill", amount: 30_000, checkedAt: null }],
                },
              ],
              fromSavingsTotal: 0,
            }),
          );
        }
        if (url.endsWith("/api/settlement/draft") && init?.method === "POST") {
          return Promise.resolve(
            Response.json({
              cycleId: 1,
              currentStep: 1,
              isFirstSettlement: false,
              samePayPeriod: false,
              step1: {
                salary: null,
                defaultSalary: 250_000,
                extraIncome: 0,
                extraIncomeMemo: null,
              },
              step2: {
                lines: [],
                previousActuals: [],
                occasionalHints: [],
                renewalReminders: [],
              },
              step3: {
                balances: null,
                stale: false,
                cardsChanged: false,
                activeCards: [],
                recentCharges: [],
              },
              nextVariableBudget: 50_000,
              sweepRule: { kind: "savings_only" },
              preview: { kind: "not_ready", errors: [{ type: "SalaryMissing" }] },
            }),
          );
        }
        if (url.endsWith("/api/settlement/draft")) {
          return Promise.resolve(
            Response.json(
              { error: { type: "NotFound", resource: "settlement_draft" } },
              { status: 404 },
            ),
          );
        }
        if (url.endsWith("/api/settings")) {
          return Promise.resolve(
            Response.json({
              payday: 25,
              reminderOffsetDays: 3,
              defaultSalary: 250_000,
              pushEnabled: false,
              shortcutDefaultCategoryId: 1,
              sweepRule: { kind: "savings_only" },
            }),
          );
        }
        if (url.endsWith("/api/plan")) {
          return Promise.resolve(
            Response.json({
              salary: 250_000,
              recurringCosts: {
                total: 150_000,
                includedCount: 3,
                unestimatedVariables: [],
                occasional: [],
              },
              budgetBoxes: [
                { kind: "weekday", id: 1, name: "昼ごはん", dailyAmount: 600, cycleAmount: 12_000 },
                { kind: "period", id: 2, name: "それ以外", cycleAmount: 38_000 },
              ],
              budgetBoxTotal: 50_000,
              surplus: 50_000,
              period: { start: "2027-01-28", end: "2027-02-27", weekdays: 20 },
              previousActual: null,
            }),
          );
        }
        if (url.endsWith("/api/budget-boxes")) {
          return Promise.resolve(
            Response.json({
              budgetBoxes: [
                { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 600 },
                { id: 2, kind: "period", name: "それ以外", cycleAmount: 38_000 },
              ],
            }),
          );
        }
        if (url.endsWith("/api/cards")) {
          return Promise.resolve(
            Response.json({
              cards: [{ id: 1, name: "楽天カード", archived: false }],
            }),
          );
        }
        if (url.endsWith("/api/recurring-costs/markdown")) {
          return Promise.resolve(Response.json({ markdown: "# 定期支出マスタ" }));
        }
        if (url.endsWith("/api/recurring-costs")) {
          return Promise.resolve(Response.json({ today: "2026-12-10", recurringCosts: [] }));
        }
        if (url.includes("/api/statement?")) {
          return Promise.resolve(Response.json({ markdown: "# 明細" }));
        }
        if (url.endsWith("/api/push-subscriptions/public-key")) {
          return Promise.resolve(Response.json({ publicKey: null }));
        }
        if (url.endsWith("/api/dashboard")) {
          return Promise.resolve(
            Response.json({
              cycleId: 1,
              today: "2026-12-10",
              cycleStartedOn: "2026-11-25",
              settlementTargetDate: "2026-12-25",
              boxes: [
                {
                  kind: "period",
                  budgetBoxId: 2,
                  name: "それ以外",
                  cycleAmount: 10_000,
                  weekAllowance: 10_000,
                  weekAllowanceChange: 0,
                  weekRemaining: 10_000,
                  cycleRemaining: 10_000,
                  overflowReceived: 0,
                  dailyGuide: 1_000,
                },
              ],
              fromSavingsTotal: 0,
              settlementDue: false,
            }),
          );
        }
        return Promise.resolve(
          Response.json({
            categories: [
              {
                id: 1,
                name: "食費",
                budgetBoxId: 2,
                archived: false,
              },
            ],
          }),
        );
      }),
    );

    render(<TestRouter />);
    expect(await screen.findAllByText("10,000円")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "明細" }));
    expect(await screen.findByText("このサイクルの記録はまだありません")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "ホーム" }));
    expect(screen.getAllByText("10,000円")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "精算" }));
    expect(await screen.findByRole("heading", { name: "今月の精算" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "詳細を見る" }));
    expect(
      await screen.findByRole("heading", { name: "2026年12月分（12月1日確定）" }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "精算" }));
    expect(await screen.findByRole("heading", { name: "今月の精算" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "ホーム" }));
    expect(screen.getAllByText("10,000円")).toHaveLength(2);

    // 設定ハブから 1か月の計画（および定期支出・予算の枠）とアプリの設定への遷移
    fireEvent.click(screen.getByRole("button", { name: "設定" }));
    expect(await screen.findByText("給料日 25日 ・ 全額貯金")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /1か月の計画/ }));
    expect(await screen.findByRole("heading", { name: "1か月の計画" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /枠の名前を変える/ }));
    expect(await screen.findByRole("heading", { name: "予算の枠" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "計画" }));
    expect(await screen.findByRole("heading", { name: "1か月の計画" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /定期支出/ }));
    expect(await screen.findByRole("heading", { name: "定期支出マスタ" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "計画" }));
    expect(await screen.findByRole("heading", { name: "1か月の計画" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "設定" }));
    expect(await screen.findByText("給料日 25日 ・ 全額貯金")).toBeDefined();

    fireEvent.click(await screen.findByRole("button", { name: /カテゴリ管理/ }));
    expect(await screen.findByRole("heading", { name: "カテゴリ管理" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "設定" }));

    fireEvent.click(await screen.findByRole("button", { name: /カード/ }));
    expect(await screen.findByRole("heading", { name: "カード" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "設定" }));

    fireEvent.click(await screen.findByRole("button", { name: /基本設定・配分ルール/ }));
    expect(await screen.findByRole("heading", { name: "基本設定・配分ルール" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "設定" }));

    fireEvent.click(await screen.findByRole("button", { name: /通知・PWA 設定/ }));
    expect(await screen.findByRole("heading", { name: "通知・PWA 設定" })).toBeDefined();
    // jsdom には Push API がないので、非対応のブラウザとして案内する
    expect(await screen.findByText("このブラウザは通知に対応していません")).toBeDefined();

    cleanup();
    render(<TestRouter initialPath="/settings/recurring-costs/export" />);
    expect(await screen.findByRole("heading", { name: "定期支出の出力" })).toBeDefined();

    cleanup();
    render(<TestRouter initialPath="/statement" />);
    expect(await screen.findByRole("heading", { name: "明細の出力" })).toBeDefined();

    cleanup();
    render(<TestRouter initialPath="/settlement/wizard" />);
    expect(await screen.findByRole("heading", { name: "収入の確認" })).toBeDefined();

    cleanup();
    render(<TestRouter initialPath="/settlements/abc" />);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "ページが見つかりません" })).toBeDefined(),
    );

    cleanup();
    render(<TestRouter initialPath="/unknown-page" />);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "ページが見つかりません" })).toBeDefined(),
    );
  });
});
