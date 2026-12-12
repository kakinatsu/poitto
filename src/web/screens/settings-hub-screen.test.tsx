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
  it("要約を読み込んで各マスタ画面へ遷移でき、失敗時は再読み込みできる", async () => {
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
          return Promise.resolve(Response.json({ categories: [] }));
        }
        return Promise.resolve(Response.json({ recurringCosts: [] }));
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

    expect(await screen.findByText("給料日 25日 ・ 月枠 50,000円 ・ 全額貯金")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /カテゴリ管理/ }));
    expect(onNavigate).toHaveBeenCalledWith("/settings/categories");
  });
});
