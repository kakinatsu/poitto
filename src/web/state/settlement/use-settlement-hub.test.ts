import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CompletedSettlement } from "../../../contract/settlement";
import { useSettlementHub } from "./use-settlement-hub";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const wrapper = ({ children }: { readonly children: ReactNode }) =>
  createElement(SWRConfig, { value: { provider: () => new Map() } }, children);

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const sampleSettlement = (overrides?: Partial<CompletedSettlement>): CompletedSettlement => ({
  id: 10,
  cycleId: 2,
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
    allocation: { kind: "surplus", extraRepayment: 18_000, savings: 42_000 },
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
    { id: 101, kind: "debit_refill", amount: 32_000, checkedAt: null },
    {
      id: 102,
      kind: "extra_repayment",
      label: "返済先",
      amount: 18_000,
      checkedAt: "2026-12-25T16:00:00.000Z",
    },
  ],
  ...overrides,
});

const makeDraftSummaryResponse = (currentStep: number) => ({
  cycleId: 3,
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

describe("useSettlementHub（精算ハブ・振替チェック・直近取り消しの状態管理）", () => {
  it("下書きなし（404 settlement_draft）と履歴 0 件を ready として読み込む", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/settlement/draft")) {
          return Promise.resolve(
            Response.json(
              { error: { type: "NotFound", resource: "settlement_draft" } },
              { status: 404 },
            ),
          );
        }
        return Promise.resolve(Response.json({ settlements: [], fromSavingsTotal: 0 }));
      }),
    );

    const { result } = renderHook(
      () =>
        useSettlementHub({
          onAppStateChanged: async () => {},
          onNavigate: vi.fn(),
          onNotSetUp: async () => {},
        }),
      { wrapper },
    );

    expect(result.current.state.kind).toBe("loading");
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    if (result.current.state.kind === "ready") {
      expect(result.current.state.draftStep).toBeNull();
      expect(result.current.state.settlements).toEqual([]);
      expect(result.current.state.latest).toBeNull();
      expect(result.current.state.hasUncheckedLatestTransfer).toBe(false);
    }
  });

  it("下書きあり・履歴ありを読み込み、振替チェック更新（多重送信抑止を含む）を行える", async () => {
    let resolvePatch: ((value: Response) => void) | null = null;
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settlement/draft")) {
        return Promise.resolve(Response.json(makeDraftSummaryResponse(3)));
      }
      if (url.endsWith("/api/settlements")) {
        return Promise.resolve(
          Response.json({ settlements: [sampleSettlement()], fromSavingsTotal: 0 }),
        );
      }
      if (url.includes("/transfers/101") && init?.method === "PATCH") {
        return new Promise<Response>((resolve) => {
          resolvePatch = resolve;
        });
      }
      return Promise.reject(new Error(`unexpected: ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(
      () =>
        useSettlementHub({
          onAppStateChanged: async () => {},
          onNavigate: vi.fn(),
          onNotSetUp: async () => {},
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    if (result.current.state.kind === "ready") {
      expect(result.current.state.draftStep).toBe(3);
      expect(result.current.state.hasUncheckedLatestTransfer).toBe(true);
    }

    let firstPromise: Promise<void> | undefined;
    act(() => {
      firstPromise = result.current.toggleLatestTransfer(10, 101, true);
    });
    expect(result.current.checkingTransferId).toBe(101);

    // 送信中は 2 回目の操作を無視する
    await act(async () => {
      await result.current.toggleLatestTransfer(10, 102, false);
    });
    const patchCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH");
    expect(patchCalls).toHaveLength(1);

    await act(async () => {
      resolvePatch?.(
        Response.json({
          id: 101,
          kind: "debit_refill",
          amount: 32_000,
          checkedAt: "2026-12-26T00:00:00.000Z",
        }),
      );
      await firstPromise;
    });

    expect(result.current.checkingTransferId).toBeNull();
    if (result.current.state.kind === "ready") {
      expect(result.current.state.hasUncheckedLatestTransfer).toBe(false);
    }
  });

  it("振替チェック・取り消しで各種失敗（NotFound/NextCycleNotEmpty/UndoConflict/NotSetUp/AlreadySetUp/unreachable）を扱う", async () => {
    let patchMode: "not_found" | "invalid" | "not_set_up" | "already_set_up" | "offline" =
      "not_found";
    let undoMode: "next_not_empty" | "undo_conflict" | "not_latest" | "not_set_up" | "offline" =
      "next_not_empty";
    const onNavigate = vi.fn();
    const onNotSetUp = vi.fn(async () => {});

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
            Response.json({ settlements: [sampleSettlement()], fromSavingsTotal: 0 }),
          );
        }
        if (url.includes("/transfers/") && init?.method === "PATCH") {
          switch (patchMode) {
            case "not_found":
              return Promise.resolve(
                Response.json(
                  { error: { type: "NotFound", resource: "transfer" } },
                  { status: 404 },
                ),
              );
            case "invalid":
              return Promise.resolve(
                Response.json({ error: { type: "InvalidRequest", issues: [] } }, { status: 400 }),
              );
            case "not_set_up":
              return Promise.resolve(
                Response.json({ error: { type: "NotSetUp" } }, { status: 409 }),
              );
            case "already_set_up":
              return Promise.resolve(
                Response.json({ error: { type: "AlreadySetUp" } }, { status: 409 }),
              );
            case "offline":
              return Promise.reject(new Error("offline"));
          }
        }
        if (url.endsWith("/api/settlements/latest/undo") && init?.method === "POST") {
          switch (undoMode) {
            case "next_not_empty":
              return Promise.resolve(
                Response.json({ error: { type: "NextCycleNotEmpty" } }, { status: 409 }),
              );
            case "undo_conflict":
              return Promise.resolve(
                Response.json({ error: { type: "UndoConflict" } }, { status: 409 }),
              );
            case "not_latest":
              return Promise.resolve(
                Response.json({ error: { type: "NotLatest" } }, { status: 409 }),
              );
            case "not_set_up":
              return Promise.resolve(
                Response.json({ error: { type: "NotSetUp" } }, { status: 409 }),
              );
            case "offline":
              return Promise.reject(new Error("offline"));
          }
        }
        return Promise.reject(new Error(`unexpected: ${url}`));
      }),
    );

    const { result } = renderHook(
      () =>
        useSettlementHub({
          onAppStateChanged: async () => {},
          onNavigate,
          onNotSetUp,
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.state.kind).toBe("ready"));

    await act(async () => {
      await result.current.toggleLatestTransfer(10, 101, true);
    });
    expect(result.current.bannerError).toContain("対象が見つかりません");
    expect(result.current.bannerReload).toBe(true);

    patchMode = "invalid";
    await act(async () => {
      await result.current.toggleLatestTransfer(10, 101, true);
    });
    expect(result.current.bannerError).toContain("入力の形が正しくありません");
    expect(result.current.bannerReload).toBe(false);

    patchMode = "not_set_up";
    await act(async () => {
      await result.current.toggleLatestTransfer(10, 101, true);
    });
    expect(onNotSetUp).toHaveBeenCalledTimes(1);

    patchMode = "already_set_up";
    await act(async () => {
      await result.current.toggleLatestTransfer(10, 101, true);
    });
    expect(onNavigate).toHaveBeenCalledWith("/", true);

    patchMode = "offline";
    await act(async () => {
      await result.current.toggleLatestTransfer(10, 101, true);
    });
    expect(result.current.unavailableOverlay).toContain("サーバーとやりとりできませんでした");

    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.unavailableOverlay).toBeNull();

    // 取り消し確認ダイアログと各エラー
    act(() => {
      result.current.openUndoDialog();
    });
    expect(result.current.undoConfirmOpen).toBe(true);
    act(() => {
      result.current.cancelUndoDialog();
    });
    expect(result.current.undoConfirmOpen).toBe(false);

    act(() => {
      result.current.openUndoDialog();
    });
    await act(async () => {
      await result.current.confirmUndo();
    });
    expect(result.current.undoConfirmOpen).toBe(false);
    expect(result.current.bannerError).toContain(
      "次のサイクルにすでに支出があるため取り消せません",
    );
    expect(result.current.bannerReload).toBe(false);

    undoMode = "undo_conflict";
    await act(async () => {
      await result.current.confirmUndo();
    });
    expect(result.current.bannerError).toContain("別の更新と重なりました");
    expect(result.current.bannerReload).toBe(true);

    undoMode = "not_latest";
    await act(async () => {
      await result.current.confirmUndo();
    });
    expect(result.current.bannerError).toContain("直近の精算ではないため取り消せません");
    expect(result.current.bannerReload).toBe(true);

    undoMode = "not_set_up";
    await act(async () => {
      await result.current.confirmUndo();
    });
    expect(onNotSetUp).toHaveBeenCalledTimes(2);

    undoMode = "offline";
    await act(async () => {
      await result.current.confirmUndo();
    });
    expect(result.current.unavailableOverlay).toContain("サーバーとやりとりできませんでした");
  });

  it("直近精算取り消し成功時はキャッシュとアプリ状態を更新し /settlement/wizard へ遷移する", async () => {
    const onAppStateChanged = vi.fn(async () => {});
    const onNavigate = vi.fn();
    let undoCalled = false;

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
            Response.json({ settlements: [sampleSettlement()], fromSavingsTotal: 0 }),
          );
        }
        if (url.endsWith("/api/settlements/latest/undo") && init?.method === "POST") {
          undoCalled = true;
          expect(init.body).toBe("{}");
          return Promise.resolve(Response.json(makeDraftSummaryResponse(5)));
        }
        return Promise.reject(new Error(`unexpected: ${url}`));
      }),
    );

    const { result } = renderHook(
      () =>
        useSettlementHub({
          onAppStateChanged,
          onNavigate,
          onNotSetUp: async () => {},
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.state.kind).toBe("ready"));

    act(() => {
      result.current.openUndoDialog();
    });
    await act(async () => {
      await result.current.confirmUndo();
    });

    expect(undoCalled).toBe(true);
    expect(onAppStateChanged).toHaveBeenCalledOnce();
    expect(onNavigate).toHaveBeenCalledWith("/settlement/wizard");
    if (result.current.state.kind === "ready") {
      expect(result.current.state.draftStep).toBe(5);
      expect(result.current.state.settlements).toEqual([]);
    }
  });

  it("初期ロード時の NotSetUp・Unauthorized・InternalError・不正な 404 を分類する", async () => {
    let scenario:
      | "settlements_not_set_up"
      | "draft_not_set_up"
      | "settlements_500"
      | "draft_401"
      | "draft_cycle_404" = "settlements_not_set_up";

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/settlements")) {
          if (scenario === "settlements_not_set_up") {
            return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
          }
          if (scenario === "settlements_500") {
            return Promise.resolve(
              Response.json({ error: { type: "InternalError" } }, { status: 500 }),
            );
          }
          return Promise.resolve(Response.json({ settlements: [], fromSavingsTotal: 0 }));
        }
        if (url.endsWith("/api/settlement/draft")) {
          if (scenario === "draft_not_set_up") {
            return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
          }
          if (scenario === "draft_401") {
            return Promise.resolve(
              Response.json({ error: { type: "Unauthorized" } }, { status: 401 }),
            );
          }
          if (scenario === "draft_cycle_404") {
            return Promise.resolve(
              Response.json({ error: { type: "NotFound", resource: "cycle" } }, { status: 404 }),
            );
          }
          return Promise.resolve(
            Response.json(
              { error: { type: "NotFound", resource: "settlement_draft" } },
              { status: 404 },
            ),
          );
        }
        return Promise.reject(new Error(`unexpected: ${url}`));
      }),
    );

    const hookArgs = {
      onAppStateChanged: async () => {},
      onNavigate: vi.fn(),
      onNotSetUp: async () => {},
    };

    const h1 = renderHook(() => useSettlementHub(hookArgs), { wrapper });
    await waitFor(() => expect(h1.result.current.state.kind).toBe("not_set_up"));

    scenario = "draft_not_set_up";
    const h2 = renderHook(() => useSettlementHub(hookArgs), { wrapper });
    await waitFor(() => expect(h2.result.current.state.kind).toBe("not_set_up"));

    scenario = "settlements_500";
    const h3 = renderHook(() => useSettlementHub(hookArgs), { wrapper });
    await waitFor(() => expect(h3.result.current.state.kind).toBe("unavailable"));

    scenario = "draft_401";
    const h4 = renderHook(() => useSettlementHub(hookArgs), { wrapper });
    await waitFor(() => expect(h4.result.current.state.kind).toBe("unavailable"));
    if (h4.result.current.state.kind === "unavailable") {
      expect(h4.result.current.state.message).toContain("ログインの期限");
    }

    scenario = "draft_cycle_404";
    const h5 = renderHook(() => useSettlementHub(hookArgs), { wrapper });
    await waitFor(() => expect(h5.result.current.state.kind).toBe("unavailable"));
  });
});
