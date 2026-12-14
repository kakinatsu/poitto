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
  it("NotSetUp では /setup → /setup/categories → /setup/recurring-costs → / と初回導入を通しで進められる", async () => {
    let setUpDone = false;
    let categories: readonly {
      id: number;
      name: string;
      defaultPaymentKind: "debit" | "external";
      cycleLimit: number | null;
      countsTowardDailyCap: boolean;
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
                  variableBudget: 50_000,
                  dailyCapAmount: null,
                  pushEnabled: false,
                  externalPaymentLabel: "Suica",
                  shortcutDefaultCategoryId: null,
                  sweepRule: { kind: "savings_only" },
                },
                cycle: {
                  id: 1,
                  startedAt: "2026-12-10T00:00:00.000Z",
                  debitOpeningBalance: 50_000,
                  variableBudget: 50_000,
                },
              },
              { status: 201 },
            ),
          );
        }
        if (!setUpDone) {
          return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
        }
        if (url.endsWith("/api/categories") && init?.method === "PUT") {
          categories = [
            {
              id: 1,
              name: "食費",
              defaultPaymentKind: "debit",
              cycleLimit: null,
              countsTowardDailyCap: false,
              archived: false,
            },
          ];
          return Promise.resolve(Response.json({ categories }));
        }
        if (url.endsWith("/api/categories")) {
          return Promise.resolve(Response.json({ categories }));
        }
        if (url.endsWith("/api/recurring-costs")) {
          return Promise.resolve(Response.json({ recurringCosts: [] }));
        }
        return Promise.resolve(
          Response.json({
            today: "2026-12-10",
            cycleStartedOn: "2026-12-10",
            settlementTargetDate: "2026-12-28",
            spendableRemaining: 50_000,
            debitTheoreticalBalance: 50_000,
            external: { label: "Suica", total: 0 },
            categoryRemaining: [],
            dailyCap: null,
            pace: { kind: "on_track", daysLeft: 18, perDay: 2777 },
          }),
        );
      }),
    );

    render(<TestRouter />);

    // 1. /setup（4 問）
    expect(await screen.findByRole("heading", { name: "給料日は毎月何日ですか？" })).toBeDefined();
    fireEvent.change(screen.getByRole("textbox", { name: "毎月の給料日" }), {
      target: { value: "25" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.change(screen.getByRole("textbox", { name: "給料の手取り目安" }), {
      target: { value: "250000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.change(screen.getByRole("textbox", { name: "1 か月の変動費予算" }), {
      target: { value: "50000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.click(screen.getByRole("button", { name: "登録して次へ" }));

    // 2. /setup/categories
    expect(
      await screen.findByRole("heading", { name: "支出のカテゴリを選んでください" }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "登録して次へ" }));

    // 3. /setup/recurring-costs
    expect(
      await screen.findByRole("heading", { name: "毎月の決まった支払いを登録できます" }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "あとで登録する" }));

    // 4. /（ホーム）
    expect(await screen.findByRole("heading", { name: "ホーム" })).toBeDefined();
    expect(screen.getAllByText("50,000円").length).toBeGreaterThanOrEqual(1);
  });

  it("支出を記録するとダッシュボードが再取得され、ホームの実質あと使える額が更新される", async () => {
    let remaining = 42_000;
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/expenses") && init?.method === "POST") {
        remaining -= 1200;
        return Promise.resolve(
          Response.json(
            {
              id: 1,
              occurredOn: "2026-12-10",
              amount: 1200,
              categoryId: 1,
              paymentKind: "debit",
              memo: null,
              createdAt: "2026-12-10T09:00:00.000Z",
              source: "web",
            },
            { status: 201 },
          ),
        );
      }
      if (url.endsWith("/api/dashboard")) {
        return Promise.resolve(
          Response.json({
            today: "2026-12-10",
            cycleStartedOn: "2026-11-25",
            settlementTargetDate: "2026-12-25",
            spendableRemaining: remaining,
            debitTheoreticalBalance: remaining + 3000,
            external: { label: "Suica", total: 3000 },
            categoryRemaining: [],
            dailyCap: null,
            pace: { kind: "on_track", daysLeft: 15, perDay: 2800 },
          }),
        );
      }
      return Promise.resolve(
        Response.json({
          categories: [
            {
              id: 1,
              name: "食費",
              defaultPaymentKind: "debit",
              cycleLimit: null,
              countsTowardDailyCap: true,
              archived: false,
            },
          ],
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<TestRouter />);
    expect(await screen.findByText("42,000円")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "記録" }));
    fireEvent.change(screen.getByRole("textbox", { name: "金額" }), {
      target: { value: "1200" },
    });
    fireEvent.click(screen.getByRole("button", { name: "記録する" }));

    expect(await screen.findByText("40,800円")).toBeDefined();
    expect(screen.getByRole("status").textContent).toContain("1,200円（食費）を記録しました");
  });

  it("明細・精算ハブ・精算詳細、設定ハブ配下、/settlement/wizard、未知パスへ遷移できる", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/expenses")) return Promise.resolve(Response.json({ expenses: [] }));
        if (url.endsWith("/api/top-ups")) return Promise.resolve(Response.json({ topUps: [] }));
        if (url.endsWith("/api/settlements")) {
          return Promise.resolve(
            Response.json({
              settlements: [
                {
                  id: 1,
                  cycleId: 1,
                  completedAt: "2026-12-01T00:00:00.000Z",
                  input: {
                    salary: 250_000,
                    extraIncome: 0,
                    extraIncomeMemo: null,
                    costLines: [],
                    debitActualBalance: 20_000,
                    external: { recordedTotal: 5000, actual: 5000 },
                    nextVariableBudget: 50_000,
                  },
                  result: {
                    debitSpent: 30_000,
                    unrecordedAmount: 0,
                    mainSurplus: 50_000,
                    variableSurplus: 15_000,
                    totalSweep: 65_000,
                    debitRefill: 30_000,
                    allocation: { kind: "surplus", extraRepayment: 0, savings: 65_000 },
                  },
                  transfers: [{ id: 11, kind: "debit_refill", amount: 30_000, checkedAt: null }],
                },
              ],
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
                debitOpeningBalance: 50_000,
                topUpTotal: 0,
                debitRecordedTotal: 0,
                debitTheoreticalBalance: 50_000,
                actualBalance: null,
              },
              step4: {
                recordedTotal: 0,
                byCategory: [],
                confirmed: null,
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
              variableBudget: 50_000,
              dailyCapAmount: null,
              pushEnabled: false,
              externalPaymentLabel: "Suica",
              shortcutDefaultCategoryId: 1,
              sweepRule: { kind: "savings_only" },
            }),
          );
        }
        if (url.endsWith("/api/recurring-costs")) {
          return Promise.resolve(Response.json({ recurringCosts: [] }));
        }
        if (url.endsWith("/api/dashboard")) {
          return Promise.resolve(
            Response.json({
              today: "2026-12-10",
              cycleStartedOn: "2026-11-25",
              settlementTargetDate: "2026-12-25",
              spendableRemaining: 10_000,
              debitTheoreticalBalance: 12_000,
              external: { label: "Suica", total: 2000 },
              categoryRemaining: [],
              dailyCap: null,
              pace: { kind: "on_track", daysLeft: 15, perDay: 666 },
            }),
          );
        }
        return Promise.resolve(
          Response.json({
            categories: [
              {
                id: 1,
                name: "食費",
                defaultPaymentKind: "debit",
                cycleLimit: null,
                countsTowardDailyCap: true,
                archived: false,
              },
            ],
          }),
        );
      }),
    );

    render(<TestRouter />);
    expect(await screen.findByText("10,000円")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "明細" }));
    expect(await screen.findByText("このサイクルの記録はまだありません")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "ホーム" }));
    expect(screen.getByText("10,000円")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "精算" }));
    expect(await screen.findByRole("heading", { name: "今月の精算" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "詳細を見る" }));
    expect(
      await screen.findByRole("heading", { name: "2026年12月1日(火) 確定の精算" }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "精算" }));
    expect(await screen.findByRole("heading", { name: "今月の精算" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "ホーム" }));
    expect(screen.getByText("10,000円")).toBeDefined();

    // 設定ハブと 4 つの設定画面への遷移
    fireEvent.click(screen.getByRole("button", { name: "設定" }));
    expect(await screen.findByText("給料日 25日 ・ 月枠 50,000円 ・ 全額貯金")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /定期支出マスタ/ }));
    expect(await screen.findByRole("heading", { name: "定期支出マスタ" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "設定" }));

    fireEvent.click(await screen.findByRole("button", { name: /カテゴリ管理/ }));
    expect(await screen.findByRole("heading", { name: "カテゴリ管理" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "設定" }));

    fireEvent.click(await screen.findByRole("button", { name: /基本設定・配分ルール/ }));
    expect(await screen.findByRole("heading", { name: "基本設定・配分ルール" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "設定" }));

    fireEvent.click(await screen.findByRole("button", { name: /通知・PWA 設定/ }));
    expect(await screen.findByRole("heading", { name: "通知・PWA 設定" })).toBeDefined();
    expect(screen.getByText("この画面は準備中です")).toBeDefined();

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
