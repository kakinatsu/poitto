import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GeneralSettingsScreen } from "./general-settings-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

describe("GeneralSettingsScreen（基本設定画面の結合確認）", () => {
  it("設定を更新保存でき、CategoryArchived エラー時は再読み込みバナーを出す", async () => {
    let failFirstPut = true;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/settings") && init?.method === "PUT") {
          if (failFirstPut) {
            failFirstPut = false;
            return Promise.resolve(
              Response.json({ error: { type: "CategoryArchived" } }, { status: 422 }),
            );
          }
          return Promise.resolve(Response.json(JSON.parse(String(init.body))));
        }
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
              shortcutDefaultCategoryId: 1,
              sweepRule: { kind: "savings_only" },
            }),
          );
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
            ],
          }),
        );
      }),
    );

    const onAppStateChanged = vi.fn<() => Promise<void>>(() => Promise.resolve());
    render(
      <GeneralSettingsScreen
        onAppStateChanged={onAppStateChanged}
        onNavigate={vi.fn()}
        onNotSetUp={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByDisplayValue("Suica")).toBeDefined();
    fireEvent.change(screen.getByRole("textbox", { name: "外部払いの表示名" }), {
      target: { value: "PASMO" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    expect(await screen.findByText(/カテゴリの一覧が古くなっています/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    await waitFor(() => expect(onAppStateChanged).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status").textContent).toContain("基本設定を保存しました");
  });
});
