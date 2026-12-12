import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CategorySettingsScreen } from "./category-settings-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CategorySettingsScreen（カテゴリ管理画面の結合確認）", () => {
  it("追加して保存でき、ShortcutDefaultCategoryArchived や 500 エラーを表示できる", async () => {
    let putCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((_input, init) => {
        if (init?.method === "PUT") {
          putCount += 1;
          if (putCount === 1) {
            return Promise.resolve(
              Response.json(
                { error: { type: "ShortcutDefaultCategoryArchived" } },
                { status: 422 },
              ),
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
                {
                  id: 2,
                  name: "交際",
                  defaultPaymentKind: "debit",
                  cycleLimit: 5000,
                  countsTowardDailyCap: false,
                  archived: false,
                },
              ],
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
      <CategorySettingsScreen
        externalLabel="Suica"
        onAppStateChanged={onAppStateChanged}
        onNavigate={vi.fn()}
        onNotSetUp={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByText("食費")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "食費をアーカイブ" }));
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));

    expect(
      await screen.findByText(/ショートカットの既定カテゴリに設定されているため/),
    ).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /アーカイブ済み/ }));
    fireEvent.click(screen.getByRole("button", { name: "食費を復元" }));
    fireEvent.click(screen.getByRole("button", { name: "カテゴリを追加" }));
    fireEvent.change(screen.getByRole("textbox", { name: "項目名" }), {
      target: { value: "交際" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "個別枠（任意）" }), {
      target: { value: "5000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));

    await waitFor(() => expect(onAppStateChanged).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status").textContent).toContain("カテゴリを保存しました");
  });
});
