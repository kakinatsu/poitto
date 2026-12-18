import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UpdateCategoriesRequest } from "../../../contract/category";
import { useCategorySettings } from "./use-category-settings";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const sampleBudgetBoxes = [
  { id: 1, kind: "weekday" as const, name: "昼ごはん", dailyAmount: 600 },
  { id: 2, kind: "period" as const, name: "それ以外", cycleAmount: 38_000 },
];

const sampleCategories = [
  { id: 1, name: "食費", budgetBoxId: 2, archived: false },
  { id: 2, name: "昼ごはん", budgetBoxId: 1, archived: false },
  { id: 3, name: "旧カテゴリ", budgetBoxId: 2, archived: true },
];

describe("useCategorySettings（カテゴリ管理の状態管理）", () => {
  it("一覧と予算の枠を取得し、追加/編集時の枠選択・検証・並び替え・保存を行う", async () => {
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/budget-boxes")) {
        return Promise.resolve(Response.json({ budgetBoxes: sampleBudgetBoxes }));
      }
      if (init?.method === "PUT") {
        return Promise.resolve(
          Response.json({
            categories: [
              { id: 2, name: "昼ごはん", budgetBoxId: 2, archived: false },
              { id: 4, name: "趣味", budgetBoxId: 1, archived: false },
              { ...sampleCategories[0], archived: true },
              sampleCategories[2],
            ],
          }),
        );
      }
      return Promise.resolve(Response.json({ categories: sampleCategories }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onAppStateChanged = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { result } = renderHook(() =>
      useCategorySettings({ onAppStateChanged, onNotSetUp: () => Promise.resolve() }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.budgetBoxes).toHaveLength(2);
    expect(result.current.activeItems).toHaveLength(2);
    expect(result.current.archivedItems).toHaveLength(1);

    // 追加時の既定は期間型の枠、名前重複（使用中 / アーカイブ済み）・51 文字を拒む
    act(() => result.current.openAdd());
    expect(result.current.editor?.budgetBoxId).toBe(2);

    act(() => result.current.setEditorName("食費"));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.nameError).toContain("同じ名前のカテゴリ");

    act(() => result.current.setEditorName("旧カテゴリ"));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.nameError).toContain("アーカイブ済みカテゴリ");

    act(() => result.current.setEditorName("あ".repeat(51)));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.nameError).toContain("1〜50 文字");

    // 平日型の枠を選んで追加
    act(() => result.current.setEditorName("趣味"));
    act(() => result.current.setEditorBudgetBoxId(1));
    act(() => expect(result.current.applyEditor()).toBe(true));

    // 既存カテゴリの所属枠を編集・並び替え・アーカイブ・復元
    act(() => result.current.openEdit("existing-2"));
    expect(result.current.editor?.budgetBoxId).toBe(1);
    act(() => result.current.setEditorBudgetBoxId(2));
    act(() => expect(result.current.applyEditor()).toBe(true));

    act(() => result.current.moveUp("existing-2"));
    expect(result.current.activeItems[0]?.id).toBe(2);
    act(() => result.current.archiveItem("existing-1"));
    act(() => result.current.archiveItem("existing-2"));
    act(() => result.current.restoreItem("existing-2"));

    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    const sent = UpdateCategoriesRequest.parse(JSON.parse(String(putCall?.[1]?.body)));
    expect(sent.categories.some((item) => item.id === 3)).toBe(false);
    expect(sent.categories.find((item) => item.id === 1)?.archived).toBe(true);
    expect(sent.categories.find((item) => item.id === 2)?.budgetBoxId).toBe(2);
    expect(sent.categories.find((item) => item.name === "趣味")?.budgetBoxId).toBe(1);
    expect(onAppStateChanged).toHaveBeenCalledTimes(1);
    expect(result.current.savedNotice).toBe("カテゴリを保存しました");
  });

  it("ShortcutDefaultCategoryArchived・CategoryNameDuplicated・409 競合・NotFound・NotSetUp・通信不可を分類する", async () => {
    let putMode:
      | "shortcut_default"
      | "duplicated"
      | "conflict"
      | "not_found"
      | "not_set_up"
      | "offline" = "shortcut_default";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/budget-boxes")) {
          return Promise.resolve(Response.json({ budgetBoxes: sampleBudgetBoxes }));
        }
        if (init?.method === "PUT") {
          if (putMode === "shortcut_default") {
            return Promise.resolve(
              Response.json(
                { error: { type: "ShortcutDefaultCategoryArchived" } },
                { status: 422 },
              ),
            );
          }
          if (putMode === "duplicated") {
            return Promise.resolve(
              Response.json(
                { error: { type: "CategoryNameDuplicated", name: "食費" } },
                { status: 422 },
              ),
            );
          }
          if (putMode === "conflict") {
            return Promise.resolve(
              Response.json({ error: { type: "CategoriesChanged" } }, { status: 409 }),
            );
          }
          if (putMode === "not_found") {
            return Promise.resolve(
              Response.json(
                { error: { type: "NotFound", resource: "budget_box" } },
                { status: 404 },
              ),
            );
          }
          if (putMode === "not_set_up") {
            return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
          }
          return Promise.reject(new Error("offline"));
        }
        return Promise.resolve(Response.json({ categories: sampleCategories }));
      }),
    );

    const onNotSetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() =>
      useCategorySettings({
        onAppStateChanged: () => Promise.resolve(),
        onNotSetUp,
      }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));

    act(() => result.current.archiveItem("existing-1"));
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("ショートカットの既定カテゴリ");
    expect(result.current.bannerReload).toBe(false);

    putMode = "duplicated";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("食費");
    expect(result.current.bannerReload).toBe(false);

    putMode = "conflict";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerReload).toBe(true);

    putMode = "not_found";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("対象が見つかりません");
    expect(result.current.bannerReload).toBe(true);

    putMode = "offline";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.unavailableOverlay).toContain("サーバーとやりとりできませんでした");

    putMode = "not_set_up";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(onNotSetUp).toHaveBeenCalledTimes(1);
  });
});
