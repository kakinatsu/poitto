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
  it("設定・カテゴリ件数・定期支出件数を集計する", async () => {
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
              variableBudget: 50_000,
              dailyCapAmount: null,
              pushEnabled: false,
              externalPaymentLabel: "Suica",
              shortcutDefaultCategoryId: null,
              sweepRule: { kind: "savings_only" },
            }),
          );
        }
        if (url.endsWith("/api/categories")) {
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
                  name: "旧",
                  defaultPaymentKind: "debit",
                  cycleLimit: null,
                  countsTowardDailyCap: false,
                  archived: true,
                },
              ],
            }),
          );
        }
        return Promise.resolve(
          Response.json({
            recurringCosts: [
              {
                id: 1,
                name: "家賃",
                costGroup: "living",
                archived: false,
                kind: "fixed",
                amount: 80_000,
              },
            ],
          }),
        );
      }),
    );

    const { result } = renderHook(() => useSettingsHub(), { wrapper });
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    if (result.current.state.kind === "ready") {
      expect(result.current.state.activeCategoryCount).toBe(1);
      expect(result.current.state.archivedCategoryCount).toBe(1);
      expect(result.current.state.activeRecurringCostCount).toBe(1);
      expect(result.current.state.archivedRecurringCostCount).toBe(0);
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
