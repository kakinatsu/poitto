import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettlementHubScreen } from "./settlement-hub-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const makeSettlement = (id: number, checkedAt: string | null = null) => ({
  id,
  cycleId: id,
  startedAt: "2026-11-25T00:00:00.000Z",
  completedAt: "2026-12-25T15:30:00.000Z",
  payMonth: { year: 2026, month: 12 },
  input: {
    salary: 250_000,
    extraIncome: 0,
    extraIncomeMemo: null,
    costLines: [],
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
    totalSweep: 60_000,
    debitRefill: 32_000,
    mainRemaining: 30_000,
    sweepReduction: 0,
    savingsNet: 42_000,
    allocation: { kind: "surplus" as const, extraRepayment: 18_000, savings: 42_000 },
  },
  budgetLeftover: {
    boxes: [
      { budgetBoxId: 1, name: "昼ごはん", leftover: 2_200 },
      { budgetBoxId: 2, name: "それ以外", leftover: 3_500 },
    ],
    unrecorded: -1_200,
    total: 4_500,
  },
  transfers: [
    { id: 101, kind: "debit_refill" as const, amount: 32_000, checkedAt },
    { id: 102, kind: "savings" as const, amount: 42_000, checkedAt: "2026-12-26T00:00:00.000Z" },
  ],
});

const makeDraft = (currentStep: number) => ({
  cycleId: 11,
  currentStep,
  isFirstSettlement: false,
  samePayPeriod: false,
  step1: { salary: 250_000, defaultSalary: 250_000, extraIncome: 0, extraIncomeMemo: null },
  step2: { lines: [], previousActuals: [], occasionalHints: [], renewalReminders: [] },
  step3: {
    balances: null,
    stale: false,
    cardsChanged: false,
    activeCards: [],
    recentCharges: [],
  },
  nextVariableBudget: 50_000,
  sweepRule: { kind: "savings_only" as const },
  preview: { kind: "not_ready" as const, errors: [{ type: "BalancesMissing" as const }] },
});

describe("SettlementHubScreen（精算ハブ＆履歴画面の結合確認）", () => {
  it("ハブ表示・振替チェック更新・詳細遷移・取り消しキャンセルと実行成功を行える", async () => {
    let checkedAt: string | null = null;
    const onNavigate = vi.fn();
    const onAppStateChanged = vi.fn(async () => {});

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/settlement/draft")) {
          return Promise.resolve(
            Response.json(
              { error: { type: "NotFound", resource: "settlement_draft" } },
              { status: 404 },
            ),
          );
        }
        if (url.endsWith("/api/settlements")) {
          return Promise.resolve(
            Response.json({ settlements: [makeSettlement(10, checkedAt)], fromSavingsTotal: 0 }),
          );
        }
        if (url.endsWith("/api/settlements/10/transfers/101") && init?.method === "PATCH") {
          checkedAt = "2026-12-26T01:00:00.000Z";
          return Promise.resolve(
            Response.json({
              id: 101,
              kind: "debit_refill",
              amount: 32_000,
              checkedAt,
            }),
          );
        }
        if (url.endsWith("/api/settlements/latest/undo") && init?.method === "POST") {
          return Promise.resolve(Response.json(makeDraft(5)));
        }
        return Promise.reject(new Error(`unexpected: ${url}`));
      }),
    );

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SettlementHubScreen
          settlementTargetDate="2026-12-28"
          settlementDue={false}
          onQuickRecord={vi.fn()}
          onAppStateChanged={onAppStateChanged}
          onNavigate={onNavigate}
          onNotSetUp={async () => {}}
        />
      </SWRConfig>,
    );

    expect(await screen.findByText("未完了 1 件")).toBeDefined();
    expect(screen.getByText("（確認が必要）")).toBeDefined();

    // 振替チェック更新で未完了が解消し通知ドットも消える
    fireEvent.click(screen.getByRole("checkbox", { name: /メイン口座 → デビット口座/ }));
    expect(await screen.findByText("すべて完了")).toBeDefined();
    expect(screen.queryByText("（確認が必要）")).toBeNull();

    // 詳細遷移
    fireEvent.click(screen.getByRole("button", { name: "詳細を見る" }));
    expect(onNavigate).toHaveBeenCalledWith("/settlements/10");

    // 開始ボタン
    fireEvent.click(screen.getByRole("button", { name: "今月の精算をはじめる" }));
    expect(onNavigate).toHaveBeenCalledWith("/settlement/wizard");

    // 取り消し確認ダイアログ：一度やめてから、もう一度開いて確定する
    fireEvent.click(screen.getByRole("button", { name: "直近の精算を取り消す" }));
    expect(screen.getByRole("dialog", { name: "直近の精算を取り消しますか？" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "直近の精算を取り消す" }));
    fireEvent.click(screen.getByRole("button", { name: "取り消して下書きへ戻す" }));
    await waitFor(() => expect(onAppStateChanged).toHaveBeenCalledOnce());
    expect(onNavigate).toHaveBeenCalledWith("/settlement/wizard");
  });

  it("API 失敗パターン（NextCycleNotEmpty/UndoConflict/NotFound/500/NotSetUp/通信断）を案内する", async () => {
    let initialLoadFail = true;
    let undoError: "next_not_empty" | "undo_conflict" = "next_not_empty";
    let patchError: "not_found" | "not_set_up" | "offline" = "not_found";
    const onNotSetUp = vi.fn(async () => {});

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (initialLoadFail) {
          initialLoadFail = false;
          return Promise.resolve(
            Response.json({ error: { type: "InternalError" } }, { status: 500 }),
          );
        }
        if (url.endsWith("/api/settlement/draft")) {
          return Promise.resolve(Response.json(makeDraft(2)));
        }
        if (url.endsWith("/api/settlements")) {
          return Promise.resolve(
            Response.json({ settlements: [makeSettlement(10, null)], fromSavingsTotal: 0 }),
          );
        }
        if (url.endsWith("/api/settlements/latest/undo") && init?.method === "POST") {
          return Promise.resolve(
            Response.json(
              {
                error: {
                  type: undoError === "next_not_empty" ? "NextCycleNotEmpty" : "UndoConflict",
                },
              },
              { status: 409 },
            ),
          );
        }
        if (url.includes("/transfers/") && init?.method === "PATCH") {
          if (patchError === "not_found") {
            return Promise.resolve(
              Response.json({ error: { type: "NotFound", resource: "transfer" } }, { status: 404 }),
            );
          }
          if (patchError === "not_set_up") {
            return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
          }
          return Promise.reject(new Error("offline"));
        }
        return Promise.reject(new Error(`unexpected: ${url}`));
      }),
    );

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SettlementHubScreen
          settlementTargetDate="2026-12-28"
          settlementDue={true}
          onQuickRecord={vi.fn()}
          onAppStateChanged={async () => {}}
          onNavigate={vi.fn()}
          onNotSetUp={onNotSetUp}
        />
      </SWRConfig>,
    );

    // 初期 500 → もう一度読み込むで復帰
    expect(await screen.findByText(/サーバーで問題が起きました/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));

    expect(
      await screen.findByRole("button", { name: "下書きから再開する（Step 2 / 5）" }),
    ).toBeDefined();

    // NextCycleNotEmpty バナー
    fireEvent.click(screen.getByRole("button", { name: "直近の精算を取り消す" }));
    fireEvent.click(screen.getByRole("button", { name: "取り消して下書きへ戻す" }));
    expect(
      await screen.findByText(/次のサイクルにすでに支出があるため取り消せません/),
    ).toBeDefined();

    // UndoConflict バナー＋再読み込み
    undoError = "undo_conflict";
    fireEvent.click(screen.getByRole("button", { name: "直近の精算を取り消す" }));
    fireEvent.click(screen.getByRole("button", { name: "取り消して下書きへ戻す" }));
    expect(await screen.findByText(/別の更新と重なりました/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());

    // 振替チェック NotFound バナー
    fireEvent.click(screen.getByRole("checkbox", { name: /メイン口座 → デビット口座/ }));
    expect(await screen.findByText(/対象が見つかりません/)).toBeDefined();

    // 振替チェック NotSetUp 遷移
    patchError = "not_set_up";
    fireEvent.click(screen.getByRole("checkbox", { name: /メイン口座 → デビット口座/ }));
    await waitFor(() => expect(onNotSetUp).toHaveBeenCalledOnce());

    // 振替チェック 通信断 → UnavailableView と回復
    patchError = "offline";
    fireEvent.click(screen.getByRole("checkbox", { name: /メイン口座 → デビット口座/ }));
    expect(await screen.findByText(/サーバーとやりとりできませんでした/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    expect(
      await screen.findByRole("button", { name: "下書きから再開する（Step 2 / 5）" }),
    ).toBeDefined();
  });

  it("初期ロードで NotSetUp（409）なら onNotSetUp を呼ぶ", async () => {
    const onNotSetUp = vi.fn(async () => {});
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 })),
      ),
    );

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SettlementHubScreen
          settlementTargetDate="2026-12-28"
          settlementDue={false}
          onQuickRecord={vi.fn()}
          onAppStateChanged={async () => {}}
          onNavigate={vi.fn()}
          onNotSetUp={onNotSetUp}
        />
      </SWRConfig>,
    );

    await waitFor(() => expect(onNotSetUp).toHaveBeenCalledOnce());
  });
});
