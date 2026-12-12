import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppState } from "./use-app-state";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const wrapper = ({ children }: { readonly children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
);

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const makeDashboard = (spendableRemaining: number) => ({
  today: "2026-12-10",
  cycleStartedOn: "2026-11-25",
  settlementTargetDate: "2026-12-25",
  spendableRemaining,
  debitTheoreticalBalance: spendableRemaining,
  external: { label: "Suica", total: 1200 },
  categoryRemaining: [],
  dailyCap: null,
  pace: { kind: "on_track" as const, daysLeft: 15, perDay: 1333 },
});

describe("useAppState（SWR によるセッション・ダッシュボード取得）", () => {
  it("読み込み完了後に ready になり、アーカイブ済みカテゴリを除外し、refresh でチラつきなく更新する", async () => {
    let remaining = 42_000;
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/dashboard")) {
        return Promise.resolve(Response.json(makeDashboard(remaining)));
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
            {
              id: 2,
              name: "旧カテゴリ",
              defaultPaymentKind: "debit",
              cycleLimit: null,
              countsTowardDailyCap: false,
              archived: true,
            },
          ],
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useAppState(), { wrapper });
    expect(result.current.state.kind).toBe("loading");

    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    if (result.current.state.kind === "ready") {
      expect(result.current.state.dashboard.spendableRemaining).toBe(42_000);
      expect(result.current.state.categories.map((c) => c.name)).toEqual(["食費"]);
    }

    remaining = 40_800;
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.state.kind).toBe("ready");
    if (result.current.state.kind === "ready") {
      expect(result.current.state.dashboard.spendableRemaining).toBe(40_800);
    }
  });

  it("カテゴリが 0 件でも ready のまま categories が空配列になる", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/dashboard")) {
          return Promise.resolve(Response.json(makeDashboard(50_000)));
        }
        return Promise.resolve(Response.json({ categories: [] }));
      }),
    );

    const { result } = renderHook(() => useAppState(), { wrapper });
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    if (result.current.state.kind === "ready") {
      expect(result.current.state.categories).toEqual([]);
    }
  });

  it("NotSetUp（409）では not_set_up になる", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 })),
      ),
    );

    const { result } = renderHook(() => useAppState(), { wrapper });
    await waitFor(() => expect(result.current.state.kind).toBe("not_set_up"));
  });

  it("Unauthorized や通信失敗では unavailable になる", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(Response.json({ error: { type: "Unauthorized" } }, { status: 401 })),
      ),
    );

    const { result } = renderHook(() => useAppState(), { wrapper });
    await waitFor(() => expect(result.current.state.kind).toBe("unavailable"));
    if (result.current.state.kind === "unavailable") {
      expect(result.current.state.message).toContain("ログインの期限");
    }
  });
});
