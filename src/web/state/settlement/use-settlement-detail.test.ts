import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CompletedSettlement } from "../../../contract/settlement";
import { useSettlementDetail } from "./use-settlement-detail";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const wrapper = ({ children }: { readonly children: ReactNode }) =>
  createElement(SWRConfig, { value: { provider: () => new Map() } }, children);

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const sampleSettlement = (id: number): CompletedSettlement => ({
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
  transfers: [{ id: 101, kind: "debit_refill", amount: 32_000, checkedAt: null }],
});

describe("useSettlementDetail（精算詳細と振替チェックの状態管理）", () => {
  it("対象 ID の精算を取得し、振替チェック更新（多重送信抑止を含む）を行える", async () => {
    let resolvePatch: ((value: Response) => void) | null = null;
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settlements")) {
        return Promise.resolve(
          Response.json({
            settlements: [sampleSettlement(12), sampleSettlement(11)],
            fromSavingsTotal: 0,
          }),
        );
      }
      if (url.endsWith("/api/settlements/12/transfers/101") && init?.method === "PATCH") {
        return new Promise<Response>((resolve) => {
          resolvePatch = resolve;
        });
      }
      return Promise.reject(new Error(`unexpected: ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(
      () =>
        useSettlementDetail({
          settlementId: 12,
          onNavigate: vi.fn(),
          onNotSetUp: async () => {},
        }),
      { wrapper },
    );

    expect(result.current.state.kind).toBe("loading");
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    if (result.current.state.kind === "ready") {
      expect(result.current.state.settlement.id).toBe(12);
    }

    let pending: Promise<void> | undefined;
    act(() => {
      pending = result.current.toggleTransfer(101, true);
    });
    expect(result.current.checkingTransferId).toBe(101);

    await act(async () => {
      await result.current.toggleTransfer(101, false);
    });
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH")).toHaveLength(1);

    await act(async () => {
      resolvePatch?.(
        Response.json({
          id: 101,
          kind: "debit_refill",
          amount: 32_000,
          checkedAt: "2026-12-26T00:00:00.000Z",
        }),
      );
      await pending;
    });

    expect(result.current.checkingTransferId).toBeNull();
    if (result.current.state.kind === "ready") {
      expect(result.current.state.settlement.transfers[0]?.checkedAt).toBe(
        "2026-12-26T00:00:00.000Z",
      );
    }
  });

  it("存在しない ID は not_found になり、各種失敗パターンを分類する", async () => {
    let patchMode: "not_found" | "not_set_up" | "unauthorized" | "offline" = "not_found";
    const onNotSetUp = vi.fn(async () => {});

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/settlements")) {
          return Promise.resolve(
            Response.json({ settlements: [sampleSettlement(1)], fromSavingsTotal: 0 }),
          );
        }
        if (url.includes("/transfers/") && init?.method === "PATCH") {
          switch (patchMode) {
            case "not_found":
              return Promise.resolve(
                Response.json(
                  { error: { type: "NotFound", resource: "settlement" } },
                  { status: 404 },
                ),
              );
            case "not_set_up":
              return Promise.resolve(
                Response.json({ error: { type: "NotSetUp" } }, { status: 409 }),
              );
            case "unauthorized":
              return Promise.resolve(
                Response.json({ error: { type: "Unauthorized" } }, { status: 401 }),
              );
            case "offline":
              return Promise.reject(new Error("offline"));
          }
        }
        return Promise.reject(new Error(`unexpected: ${url}`));
      }),
    );

    const missing = renderHook(
      () =>
        useSettlementDetail({
          settlementId: 999,
          onNavigate: vi.fn(),
          onNotSetUp,
        }),
      { wrapper },
    );
    await waitFor(() => expect(missing.result.current.state.kind).toBe("not_found"));

    const existing = renderHook(
      () =>
        useSettlementDetail({
          settlementId: 1,
          onNavigate: vi.fn(),
          onNotSetUp,
        }),
      { wrapper },
    );
    await waitFor(() => expect(existing.result.current.state.kind).toBe("ready"));

    await act(async () => {
      await existing.result.current.toggleTransfer(101, true);
    });
    expect(existing.result.current.bannerError).toContain("対象が見つかりません");
    expect(existing.result.current.bannerReload).toBe(true);

    patchMode = "not_set_up";
    await act(async () => {
      await existing.result.current.toggleTransfer(101, true);
    });
    expect(onNotSetUp).toHaveBeenCalledOnce();

    patchMode = "unauthorized";
    await act(async () => {
      await existing.result.current.toggleTransfer(101, true);
    });
    expect(existing.result.current.unavailableOverlay).toContain("ログインの期限");

    await act(async () => {
      await existing.result.current.refresh();
    });
    expect(existing.result.current.unavailableOverlay).toBeNull();

    patchMode = "offline";
    await act(async () => {
      await existing.result.current.toggleTransfer(101, true);
    });
    expect(existing.result.current.unavailableOverlay).toContain(
      "サーバーとやりとりできませんでした",
    );
  });

  it("初期ロード時の NotSetUp・InternalError・通信失敗を分類する", async () => {
    let loadMode: "not_set_up" | "internal" | "offline" = "not_set_up";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => {
        switch (loadMode) {
          case "not_set_up":
            return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
          case "internal":
            return Promise.resolve(
              Response.json({ error: { type: "InternalError" } }, { status: 500 }),
            );
          case "offline":
            return Promise.reject(new Error("offline"));
        }
      }),
    );

    const hookArgs = {
      settlementId: 1,
      onNavigate: vi.fn(),
      onNotSetUp: async () => {},
    };

    const h1 = renderHook(() => useSettlementDetail(hookArgs), { wrapper });
    await waitFor(() => expect(h1.result.current.state.kind).toBe("not_set_up"));

    loadMode = "internal";
    const h2 = renderHook(() => useSettlementDetail(hookArgs), { wrapper });
    await waitFor(() => expect(h2.result.current.state.kind).toBe("unavailable"));

    loadMode = "offline";
    const h3 = renderHook(() => useSettlementDetail(hookArgs), { wrapper });
    await waitFor(() => expect(h3.result.current.state.kind).toBe("unavailable"));
  });
});
