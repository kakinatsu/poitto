import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UpdateCategoriesRequest } from "../../../contract/category";
import { useCategorySettings } from "./use-category-settings";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sampleCategories = [
  {
    id: 1,
    name: "食費",
    defaultPaymentKind: "debit" as const,
    cycleLimit: null,
    countsTowardDailyCap: true,
    archived: false,
  },
  {
    id: 2,
    name: "昼ごはん",
    defaultPaymentKind: "external" as const,
    cycleLimit: 10_000,
    countsTowardDailyCap: false,
    archived: false,
  },
  {
    id: 3,
    name: "旧カテゴリ",
    defaultPaymentKind: "debit" as const,
    cycleLimit: null,
    countsTowardDailyCap: false,
    archived: true,
  },
];

describe("useCategorySettings（カテゴリ管理の状態管理）", () => {
  it("一覧取得・追加/編集検証・並び替え・アーカイブ/復元・保存を行い、未変更アーカイブは送らない", async () => {
    const fetchMock = vi.fn<typeof fetch>((_input, init) => {
      if (init?.method === "PUT") {
        return Promise.resolve(
          Response.json({
            categories: [
              sampleCategories[1],
              {
                id: 4,
                name: "趣味",
                defaultPaymentKind: "debit",
                cycleLimit: 0,
                countsTowardDailyCap: false,
                archived: false,
              },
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
    expect(result.current.activeItems).toHaveLength(2);
    expect(result.current.archivedItems).toHaveLength(1);

    // 名前重複（使用中 / アーカイブ済み）・上限超えの検証
    act(() => result.current.openAdd());
    act(() => result.current.setEditorName("食費"));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.nameError).toContain("同じ名前のカテゴリ");

    act(() => result.current.setEditorName("旧カテゴリ"));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.nameError).toContain("アーカイブ済みカテゴリ");

    act(() => result.current.setEditorName("趣味"));
    act(() => result.current.setEditorCycleLimitText("100000001"));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.cycleLimitError).toContain("1 億円以下");

    // 0 円枠で追加
    act(() => result.current.setEditorCycleLimitText("0"));
    act(() => expect(result.current.applyEditor()).toBe(true));

    // 並び替え・編集・アーカイブ
    act(() => result.current.moveUp("existing-2"));
    expect(result.current.activeItems[0]?.id).toBe(2);
    act(() => result.current.archiveItem("existing-1"));

    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    const sent = UpdateCategoriesRequest.parse(JSON.parse(String(putCall?.[1]?.body)));
    expect(sent.categories.some((item) => item.id === 3)).toBe(false);
    expect(sent.categories.find((item) => item.id === 1)?.archived).toBe(true);
    expect(onAppStateChanged).toHaveBeenCalledTimes(1);
    expect(result.current.savedNotice).toBe("カテゴリを保存しました");
  });

  it("ShortcutDefaultCategoryArchived・409 競合・NotSetUp・通信不可を正しく分類する", async () => {
    let putMode: "shortcut_default" | "conflict" | "not_set_up" | "offline" = "shortcut_default";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((_input, init) => {
        if (init?.method === "PUT") {
          if (putMode === "shortcut_default") {
            return Promise.resolve(
              Response.json(
                { error: { type: "ShortcutDefaultCategoryArchived" } },
                { status: 422 },
              ),
            );
          }
          if (putMode === "conflict") {
            return Promise.resolve(
              Response.json({ error: { type: "CategoriesChanged" } }, { status: 409 }),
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

    putMode = "conflict";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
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
