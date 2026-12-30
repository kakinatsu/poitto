import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSettingsHub } from "./use-settings-hub";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const wrapper = ({ children }: { readonly children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
);

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

describe("useSettingsHub（設定ハブの要約取得）", () => {
  it("設定・1か月の計画の余る額・カテゴリ件数・カード件数を集計する", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/settings")) {
          return Promise.resolve(
            Response.json({
              payday: 25,
              reminderOffsetDays: 3,
              defaultSalary: 250_000,
              pushEnabled: false,
              shortcutDefaultCategoryId: null,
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
        if (url.endsWith("/api/categories")) {
          return Promise.resolve(
            Response.json({
              categories: [
                { id: 1, name: "食費", budgetBoxId: 2, archived: false },
                { id: 2, name: "旧", budgetBoxId: 2, archived: true },
              ],
            }),
          );
        }
        return Promise.resolve(
          Response.json({
            cards: [
              { id: 1, name: "楽天カード", archived: false },
              { id: 2, name: "三井住友", archived: false },
              { id: 3, name: "旧カード", archived: true },
            ],
          }),
        );
      }),
    );

    const { result } = renderHook(() => useSettingsHub(), { wrapper });
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    if (result.current.state.kind === "ready") {
      expect(result.current.state.planSurplus).toBe(50_000);
      expect(result.current.state.activeCategoryCount).toBe(1);
      expect(result.current.state.archivedCategoryCount).toBe(1);
      expect(result.current.state.activeCardCount).toBe(2);
      expect(result.current.state.archivedCardCount).toBe(1);
    }
  });

  it("NotSetUp は not_set_up、通信失敗は unavailable になる", async () => {
    let mode: "not_set_up" | "offline" = "not_set_up";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        mode === "not_set_up"
          ? Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }))
          : Promise.reject(new Error("offline")),
      ),
    );

    const first = renderHook(() => useSettingsHub(), { wrapper });
    await waitFor(() => expect(first.result.current.state.kind).toBe("not_set_up"));

    mode = "offline";
    const second = renderHook(() => useSettingsHub(), { wrapper });
    await waitFor(() => expect(second.result.current.state.kind).toBe("unavailable"));
  });
});
