import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsHubScreen } from "./settings-hub-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

describe("SettingsHubScreen（設定ハブ画面の結合確認）", () => {
  it("お金の計画とアプリの設定を読み込んで各画面へ遷移でき、失敗時は再読み込みできる", async () => {
    let failOnce = true;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input) => {
        if (failOnce) {
          failOnce = false;
          return Promise.reject(new Error("offline"));
        }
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
          return Promise.resolve(Response.json({ categories: [] }));
        }
        return Promise.resolve(
          Response.json({ cards: [{ id: 1, name: "楽天カード", archived: false }] }),
        );
      }),
    );

    const onNavigate = vi.fn();
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SettingsHubScreen
          settlementNotice={false}
          onNavigate={onNavigate}
          onNotSetUp={() => Promise.resolve()}
        />
      </SWRConfig>,
    );

    expect(await screen.findByText(/サーバーとやりとりできませんでした/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));

    expect(await screen.findByText("50,000円")).toBeDefined();
    expect(screen.getByText("使用中 1 枚")).toBeDefined();
    expect(screen.getByText("給料日 25日 ・ 全額貯金")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /1か月の計画/ }));
    expect(onNavigate).toHaveBeenCalledWith("/settings/plan");

    fireEvent.click(screen.getByRole("button", { name: /カード/ }));
    expect(onNavigate).toHaveBeenCalledWith("/settings/cards");

    fireEvent.click(screen.getByRole("button", { name: /カテゴリ管理/ }));
    expect(onNavigate).toHaveBeenCalledWith("/settings/categories");
  });
});
