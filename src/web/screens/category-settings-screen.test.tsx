import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CategorySettingsScreen } from "./category-settings-screen";

const scrollIntoView = vi.fn();

beforeEach(() => {
  // jsdom には scrollIntoView がない
  Element.prototype.scrollIntoView = scrollIntoView;
});

afterEach(() => {
  scrollIntoView.mockClear();
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

describe("CategorySettingsScreen（カテゴリ管理画面の結合確認）", () => {
  it("属する予算の枠を選んで追加・保存でき、ShortcutDefaultCategoryArchived や 409 競合を表示できる", async () => {
    let putCount = 0;
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/budget-boxes")) {
        return Promise.resolve(
          Response.json({
            budgetBoxes: [
              { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 600 },
              { id: 2, kind: "period", name: "それ以外", cycleAmount: 38_000 },
            ],
          }),
        );
      }
      if (init?.method === "PUT") {
        putCount += 1;
        if (putCount === 1) {
          return Promise.resolve(
            Response.json({ error: { type: "ShortcutDefaultCategoryArchived" } }, { status: 422 }),
          );
        }
        if (putCount === 2) {
          return Promise.resolve(
            Response.json({ error: { type: "CategoriesChanged" } }, { status: 409 }),
          );
        }
        return Promise.resolve(
          Response.json({
            categories: [
              { id: 1, name: "食費", budgetBoxId: 2, archived: false },
              { id: 2, name: "社食", budgetBoxId: 1, archived: false },
            ],
          }),
        );
      }
      return Promise.resolve(
        Response.json({
          categories: [{ id: 1, name: "食費", budgetBoxId: 2, archived: false }],
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const onAppStateChanged = vi.fn<() => Promise<void>>(() => Promise.resolve());
    render(
      <CategorySettingsScreen
        onAppStateChanged={onAppStateChanged}
        onNavigate={vi.fn()}
        onNotSetUp={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByText("食費")).toBeDefined();
    expect(screen.getByText("それ以外")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "食費をアーカイブ" }));
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    expect(
      await screen.findByText(/ショートカットの既定カテゴリに設定されているため/),
    ).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /アーカイブ済み/ }));
    fireEvent.click(screen.getByRole("button", { name: "食費を復元" }));
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    expect(await screen.findByText(/カテゴリの一覧が古くなっています/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    await waitFor(() => expect(screen.queryByText(/カテゴリの一覧が古くなっています/)).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "カテゴリを追加" }));
    fireEvent.change(screen.getByRole("textbox", { name: "項目名" }), {
      target: { value: "社食" },
    });
    fireEvent.click(screen.getByRole("button", { name: "昼ごはん" }));
    fireEvent.click(screen.getByRole("button", { name: "追加する" }));
    expect(scrollIntoView).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));

    await waitFor(() => expect(onAppStateChanged).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status").textContent).toContain("カテゴリを保存しました");
    const putCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
    const lastPut = putCalls[putCalls.length - 1];
    expect(JSON.parse(String(lastPut?.[1]?.body))).toEqual({
      categories: [
        { id: 1, name: "食費", budgetBoxId: 2, archived: false },
        { id: null, name: "社食", budgetBoxId: 1, archived: false },
      ],
    });
  });
});
