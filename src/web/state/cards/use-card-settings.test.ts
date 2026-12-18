import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UpdateCardsRequest } from "../../../contract/card";
import { useCardSettings } from "./use-card-settings";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sampleCards = [
  { id: 1, name: "楽天カード", archived: false },
  { id: 2, name: "三井住友", archived: false },
  { id: 3, name: "旧カード", archived: true },
];

describe("useCardSettings（カード管理の状態管理）", () => {
  it("一覧取得・追加/編集検証・並び替え・アーカイブ/復元・保存を行い、未変更アーカイブは送らない", async () => {
    const fetchMock = vi.fn<typeof fetch>((_input, init) => {
      if (init?.method === "PUT") {
        return Promise.resolve(
          Response.json({
            cards: [
              { id: 2, name: "三井住友ゴールド", archived: false },
              { id: 4, name: "あ".repeat(50), archived: false },
              { id: 1, name: "楽天カード", archived: true },
              { id: 3, name: "旧カード", archived: true },
            ],
          }),
        );
      }
      return Promise.resolve(Response.json({ cards: sampleCards }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useCardSettings({ onNotSetUp: () => Promise.resolve() }));
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.activeItems).toHaveLength(2);
    expect(result.current.archivedItems).toHaveLength(1);
    expect(result.current.canAddActive).toBe(true);

    // 空・51 文字・使用中重複・アーカイブ済み重複を拒む
    act(() => result.current.openAdd());
    act(() => result.current.setEditorName("   "));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.nameError).toContain("1〜50 文字");

    act(() => result.current.setEditorName("あ".repeat(51)));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.nameError).toContain("1〜50 文字");

    act(() => result.current.setEditorName("楽天カード"));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.nameError).toContain("同じ名前のカード");

    act(() => result.current.setEditorName("旧カード"));
    act(() => expect(result.current.applyEditor()).toBe(false));
    expect(result.current.editor?.nameError).toContain("アーカイブ済みカード");

    // 50 文字のカードを追加
    act(() => result.current.setEditorName("あ".repeat(50)));
    act(() => expect(result.current.applyEditor()).toBe(true));

    // 未保存カードを追加してすぐ削除すると archivedItems に入らない
    act(() => result.current.openAdd());
    act(() => result.current.setEditorName("一時カード"));
    act(() => expect(result.current.applyEditor()).toBe(true));
    const tempKey = result.current.activeItems[3]?.key ?? "";
    act(() => result.current.archiveItem(tempKey));
    expect(result.current.activeItems).toHaveLength(3);
    expect(result.current.archivedItems).toHaveLength(1);

    // 既存カードの名前編集・並び替え・アーカイブ・復元
    act(() => result.current.openEdit("existing-2"));
    act(() => result.current.setEditorName("三井住友ゴールド"));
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
    const sent = UpdateCardsRequest.parse(JSON.parse(String(putCall?.[1]?.body)));
    expect(sent.cards.some((card) => card.id === 3)).toBe(false);
    expect(sent.cards.find((card) => card.id === 1)?.archived).toBe(true);
    expect(result.current.savedNotice).toBe("カードを保存しました");
    expect(result.current.dirty).toBe(false);
  });

  it("使用中が 10 枚に達したら追加と復元を止め、アーカイブで 9 枚に減らすと再び追加できる", async () => {
    const tenActive = Array.from({ length: 10 }, (_, index) => ({
      id: index + 1,
      name: `カード${index + 1}`,
      archived: false,
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(
          Response.json({
            cards: [...tenActive, { id: 11, name: "予備カード", archived: true }],
          }),
        ),
      ),
    );

    const { result } = renderHook(() => useCardSettings({ onNotSetUp: () => Promise.resolve() }));
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.canAddActive).toBe(false);

    act(() => result.current.openAdd());
    expect(result.current.editor).toBeNull();

    act(() => result.current.restoreItem("existing-11"));
    expect(result.current.bannerError).toContain("最大 10 枚まで");

    act(() => result.current.archiveItem("existing-1"));
    expect(result.current.canAddActive).toBe(true);
    act(() => result.current.openAdd());
    expect(result.current.editor?.mode).toBe("add");
  });

  it("CardNameDuplicated（422）・CardsChanged / ActiveCardMissing（409）・NotSetUp・通信不可を正しく分類する", async () => {
    let putMode: "duplicated" | "changed" | "missing" | "invalid" | "not_set_up" | "offline" =
      "duplicated";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((_input, init) => {
        if (init?.method === "PUT") {
          if (putMode === "duplicated") {
            return Promise.resolve(
              Response.json(
                { error: { type: "CardNameDuplicated", name: "楽天カード" } },
                { status: 422 },
              ),
            );
          }
          if (putMode === "changed") {
            return Promise.resolve(
              Response.json({ error: { type: "CardsChanged" } }, { status: 409 }),
            );
          }
          if (putMode === "missing") {
            return Promise.resolve(
              Response.json({ error: { type: "ActiveCardMissing", cardId: 1 } }, { status: 409 }),
            );
          }
          if (putMode === "invalid") {
            return Promise.resolve(
              Response.json({ error: { type: "InvalidRequest", issues: [] } }, { status: 400 }),
            );
          }
          if (putMode === "not_set_up") {
            return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
          }
          return Promise.reject(new Error("offline"));
        }
        return Promise.resolve(Response.json({ cards: sampleCards }));
      }),
    );

    const onNotSetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() => useCardSettings({ onNotSetUp }));
    await waitFor(() => expect(result.current.phase).toBe("ready"));

    act(() => result.current.moveDown("existing-1"));
    const onExit = vi.fn();
    act(() => result.current.requestExit(onExit));
    expect(result.current.discardConfirmOpen).toBe(true);
    act(() => result.current.cancelDiscard());
    act(() => result.current.requestExit(onExit));
    act(() => result.current.confirmDiscard());
    expect(onExit).toHaveBeenCalledTimes(1);

    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("楽天カード");
    expect(result.current.bannerReload).toBe(false);

    putMode = "changed";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("カードの一覧が古くなっています");
    expect(result.current.bannerReload).toBe(true);

    putMode = "missing";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("カードの一覧が古くなっています");
    expect(result.current.bannerReload).toBe(true);

    putMode = "invalid";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("入力の形が正しくありません");
    expect(result.current.bannerReload).toBe(false);

    putMode = "offline";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.unavailableOverlay).toContain("サーバーとやりとりできませんでした");
    act(() => result.current.retryFromUnavailable());
    expect(result.current.unavailableOverlay).toBeNull();

    putMode = "not_set_up";
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(onNotSetUp).toHaveBeenCalledTimes(1);
  });

  it("初回読込で NotSetUp なら onNotSetUp を呼び、失敗時は unavailable になる", async () => {
    let mode: "not_set_up" | "unauthorized" = "not_set_up";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        mode === "not_set_up"
          ? Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }))
          : Promise.resolve(Response.json({ error: { type: "Unauthorized" } }, { status: 401 })),
      ),
    );
    const onNotSetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() => useCardSettings({ onNotSetUp }));
    await waitFor(() => expect(onNotSetUp).toHaveBeenCalledTimes(1));

    mode = "unauthorized";
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.phase).toBe("unavailable"));
    expect(result.current.loadError).toContain("ログインの期限");
  });
});
