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

const makeDashboard = (cycleRemaining: number) => ({
  cycleId: 1,
  today: "2026-12-10",
  cycleStartedOn: "2026-11-25",
  settlementTargetDate: "2026-12-25",
  boxes: [
    {
      kind: "period" as const,
      budgetBoxId: 2,
      name: "それ以外",
      cycleAmount: 50_000,
      weekAllowance: 12_000,
      weekRemaining: 12_000,
      cycleRemaining,
    },
  ],
  settlementDue: false,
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
              budgetBoxId: 2,
              archived: false,
            },
            {
              id: 2,
              name: "旧カテゴリ",
              budgetBoxId: 2,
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
      expect(result.current.state.dashboard.boxes[0]?.cycleRemaining).toBe(42_000);
      expect(result.current.state.categories.map((c) => c.name)).toEqual(["食費"]);
    }

    remaining = 40_800;
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.state.kind).toBe("ready");
    if (result.current.state.kind === "ready") {
      expect(result.current.state.dashboard.boxes[0]?.cycleRemaining).toBe(40_800);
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

  it("NotSetUp（409）では not_set_up になり、Date ヘッダーがあれば JST の today を返す", async () => {
    let headers: HeadersInit | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(
          Response.json(
            { error: { type: "NotSetUp" } },
            headers === undefined ? { status: 409 } : { status: 409, headers },
          ),
        ),
      ),
    );

    const { result } = renderHook(() => useAppState(), { wrapper });
    await waitFor(() => expect(result.current.state.kind).toBe("not_set_up"));
    if (result.current.state.kind === "not_set_up") {
      expect(result.current.state.today).toBeNull();
    }

    headers = { Date: "Thu, 10 Dec 2026 15:00:00 GMT" };
    await act(async () => {
      await result.current.refresh();
    });
    if (result.current.state.kind === "not_set_up") {
      expect(result.current.state.today).toBe("2026-12-11");
    }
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
