import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettlementDetailScreen } from "./settlement-detail-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const makeDetailSettlement = (checkedAt: string | null = null) => ({
  id: 7,
  cycleId: 3,
  startedAt: "2026-11-25T00:00:00.000Z",
  completedAt: "2026-12-25T15:30:00.000Z",
  payMonth: { year: 2026, month: 12 },
  input: {
    salary: 250_000,
    extraIncome: 5000,
    extraIncomeMemo: "親戚からの臨時収入",
    costLines: [
      {
        source: {
          kind: "recurring_cost" as const,
          recurringCostId: 1,
          ruleKind: "fixed" as const,
          chargeDay: 25,
          costGroup: "living" as const,
        },
        name: "家賃",
        amount: 70_000,
      },
    ],
    balances: {
      main: 100_000,
      debit: 18_000,
      suica: 0,
      paypay: 0,
      cash: 0,
      cards: [],
    },
    nextVariableBudget: 50_000,
  },
  result: {
    netBalance: 118_000,
    unreflectedCostTotal: 0,
    chargedCostTotal: 70_000,
    previousOutflow: 0,
    expectedNetBalance: 120_000,
    unrecordedAmount: 2000,
    fromSavingsTotal: 0,
    flowSweep: 50_000,
    mainRequired: 70_000,
    totalSweep: 58_500,
    debitRefill: 32_000,
    mainRemaining: 30_000,
    sweepReduction: 0,
    savingsNet: 58_500,
    allocation: { kind: "surplus" as const, extraRepayment: 0, savings: 58_500 },
  },
  budgetLeftover: {
    boxes: [
      { budgetBoxId: 1, name: "昼ごはん", leftover: 2_200 },
      { budgetBoxId: 2, name: "それ以外", leftover: 3_500 },
    ],
    unrecorded: -1_200,
    total: 4_500,
  },
  transfers: [{ id: 701, kind: "debit_refill" as const, amount: 32_000, checkedAt }],
});

describe("SettlementDetailScreen（精算詳細画面の結合確認）", () => {
  it("精算詳細の表示・振替チェック更新・戻る導線が動作し、取り消しボタンを表示しない", async () => {
    let checkedAt: string | null = null;
    const onNavigate = vi.fn();

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/settlements")) {
          return Promise.resolve(
            Response.json({
              settlements: [makeDetailSettlement(checkedAt)],
              fromSavingsTotal: 0,
            }),
          );
        }
        if (url.endsWith("/api/settlements/7/transfers/701") && init?.method === "PATCH") {
          checkedAt = "2026-12-26T00:00:00.000Z";
          return Promise.resolve(
            Response.json({
              id: 701,
              kind: "debit_refill",
              amount: 32_000,
              checkedAt,
            }),
          );
        }
        return Promise.reject(new Error(`unexpected: ${url}`));
      }),
    );

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SettlementDetailScreen
          settlementId={7}
          onNavigate={onNavigate}
          onNotSetUp={async () => {}}
        />
      </SWRConfig>,
    );

    expect(
      await screen.findByRole("heading", { name: "2026年12月分（12月26日確定）" }),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: /取り消/ })).toBeNull();
    expect(screen.getByText("0 / 1 件完了")).toBeDefined();
    expect(screen.getByText("親戚からの臨時収入")).toBeDefined();
    expect(screen.getByText("家賃")).toBeDefined();

    fireEvent.click(screen.getByRole("checkbox", { name: /メイン口座 → デビット口座/ }));
    expect(await screen.findByText("1 / 1 件完了")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "精算" }));
    expect(onNavigate).toHaveBeenCalledWith("/settlements");
  });

  it("存在しない ID は空状態を表示して一覧へ戻れる", async () => {
    const onNavigate = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(
          Response.json({ settlements: [makeDetailSettlement()], fromSavingsTotal: 0 }),
        ),
      ),
    );

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SettlementDetailScreen
          settlementId={999}
          onNavigate={onNavigate}
          onNotSetUp={async () => {}}
        />
      </SWRConfig>,
    );

    expect(await screen.findByText("指定された精算が見つかりません")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "精算一覧へ戻る" }));
    expect(onNavigate).toHaveBeenCalledWith("/settlements");
  });

  it("各種失敗パターン（InternalError・NotFound・Unauthorized・NotSetUp）を処理する", async () => {
    let initialFail = true;
    let patchError: "not_found" | "unauthorized" = "not_found";
    const onNotSetUp = vi.fn(async () => {});

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (initialFail) {
          initialFail = false;
          return Promise.resolve(
            Response.json({ error: { type: "InternalError" } }, { status: 500 }),
          );
        }
        if (url.endsWith("/api/settlements")) {
          return Promise.resolve(
            Response.json({ settlements: [makeDetailSettlement()], fromSavingsTotal: 0 }),
          );
        }
        if (url.includes("/transfers/") && init?.method === "PATCH") {
          return patchError === "not_found"
            ? Promise.resolve(
                Response.json(
                  { error: { type: "NotFound", resource: "settlement" } },
                  { status: 404 },
                ),
              )
            : Promise.resolve(Response.json({ error: { type: "Unauthorized" } }, { status: 401 }));
        }
        return Promise.reject(new Error(`unexpected: ${url}`));
      }),
    );

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SettlementDetailScreen settlementId={7} onNavigate={vi.fn()} onNotSetUp={onNotSetUp} />
      </SWRConfig>,
    );

    expect(await screen.findByText(/サーバーで問題が起きました/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    expect(
      await screen.findByRole("heading", { name: "2026年12月分（12月26日確定）" }),
    ).toBeDefined();

    // 404 NotFound バナー＋再読み込み
    fireEvent.click(screen.getByRole("checkbox", { name: /メイン口座 → デビット口座/ }));
    expect(await screen.findByText(/対象が見つかりません/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());

    // 401 Unauthorized → UnavailableView と復帰
    patchError = "unauthorized";
    fireEvent.click(screen.getByRole("checkbox", { name: /メイン口座 → デビット口座/ }));
    expect(await screen.findByText(/ログインの期限が切れました/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    expect(
      await screen.findByRole("heading", { name: "2026年12月分（12月26日確定）" }),
    ).toBeDefined();

    // 初期 NotSetUp
    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 })),
      ),
    );
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SettlementDetailScreen settlementId={7} onNavigate={vi.fn()} onNotSetUp={onNotSetUp} />
      </SWRConfig>,
    );
    await waitFor(() => expect(onNotSetUp).toHaveBeenCalledOnce());
  });
});
