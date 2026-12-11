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
  it("NotSetUp では /setup へ誘導して初回セットアップ画面を出す", async () => {
    const onNavigate = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 })),
      ),
    );

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <RootScreen path="/" onNavigate={onNavigate} />
      </SWRConfig>,
    );

    expect(await screen.findByRole("heading", { name: "給料日は毎月何日ですか？" })).toBeDefined();
    expect(onNavigate).toHaveBeenCalledWith("/setup", true);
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

  it("未実装画面（/records・/settlements・/settings）、/settlement/wizard、未知パス、カテゴリ登録へ遷移できる", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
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
    expect(screen.getByText("この画面は準備中です")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "ホームへ戻る" }));
    expect(screen.getByText("10,000円")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "精算" }));
    expect(screen.getByText("この画面は準備中です")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "ホーム" }));
    expect(screen.getByText("10,000円")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "設定" }));
    expect(screen.getByText("この画面は準備中です")).toBeDefined();

    cleanup();
    render(<TestRouter initialPath="/settlement/wizard" />);
    expect(await screen.findByRole("heading", { name: "収入の確認" })).toBeDefined();

    cleanup();
    render(<TestRouter initialPath="/unknown-page" />);
    expect(await screen.findByRole("heading", { name: "ページが見つかりません" })).toBeDefined();

    cleanup();
    render(<TestRouter initialPath="/settings/categories" />);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "支出のカテゴリを選んでください" })).toBeDefined(),
    );
  });
});
