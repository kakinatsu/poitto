import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UpdateBudgetBoxesRequest } from "../../../contract/budget-box";
import { useBudgetBoxes } from "./use-budget-boxes";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sampleBoxes = [
  { id: 1, kind: "weekday" as const, name: "昼ごはん", dailyAmount: 600 },
  { id: 2, kind: "period" as const, name: "それ以外", cycleAmount: 38_000 },
];

describe("useBudgetBoxes（予算の枠の状態管理）", () => {
  it("一覧を読み込み、入力検証（空・51文字・重複・0円〜1億円境界）と保存を行う", async () => {
    const fetchMock = vi.fn<typeof fetch>((_input, init) => {
      if (init?.method === "PUT") {
        return Promise.resolve(
          Response.json({
            budgetBoxes: [
              { id: 1, kind: "weekday", name: "ランチ", dailyAmount: 0 },
              { id: 2, kind: "period", name: "生活費", cycleAmount: 100_000_000 },
            ],
          }),
        );
      }
      return Promise.resolve(Response.json({ budgetBoxes: sampleBoxes }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onAppStateChanged = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { result } = renderHook(() =>
      useBudgetBoxes({ onAppStateChanged, onNotSetUp: () => Promise.resolve() }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.items).toHaveLength(2);
    expect(result.current.dirty).toBe(false);

    // 空文字・51文字・上限超えを拒む
    act(() => result.current.setBoxName(1, "   "));
    act(() => result.current.setBoxName(2, "あ".repeat(51)));
    act(() => result.current.setBoxAmountText(1, "-1"));
    act(() => result.current.setBoxAmountText(2, "100000001"));
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.items[0]?.nameError).toContain("1〜50 文字");
    expect(result.current.items[1]?.nameError).toContain("1〜50 文字");
    expect(result.current.items[0]?.amountError).toContain("1 億円以下");
    expect(result.current.items[1]?.amountError).toContain("1 億円以下");

    // 名前重複を拒む
    act(() => result.current.setBoxName(1, "共通枠"));
    act(() => result.current.setBoxName(2, " 共通枠 "));
    act(() => result.current.setBoxAmountText(1, "0"));
    act(() => result.current.setBoxAmountText(2, "100,000,000"));
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.items[0]?.nameError).toContain("同じ名前");
    expect(result.current.items[1]?.nameError).toContain("同じ名前");

    // 境界値（0 円と 1 億円）で保存成功
    act(() => result.current.setBoxName(1, " ランチ "));
    act(() => result.current.setBoxName(2, "生活費"));
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });

    const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    const sent = UpdateBudgetBoxesRequest.parse(JSON.parse(String(putCall?.[1]?.body)));
    expect(sent).toEqual({
      budgetBoxes: [
        { id: 1, name: "ランチ", amount: 0 },
        { id: 2, name: "生活費", amount: 100_000_000 },
      ],
    });
    expect(result.current.dirty).toBe(false);
    expect(result.current.savedNotice).toBe("予算の枠を保存しました");
    expect(onAppStateChanged).toHaveBeenCalledTimes(1);
  });

  it("BudgetBoxesChanged（409）・InvalidRequest・NotSetUp・通信不可・未保存破棄ダイアログを扱う", async () => {
    let putMode: "changed" | "invalid" | "not_set_up" | "offline" = "changed";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((_input, init) => {
        if (init?.method === "PUT") {
          if (putMode === "changed") {
            return Promise.resolve(
              Response.json({ error: { type: "BudgetBoxesChanged" } }, { status: 409 }),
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
        return Promise.resolve(Response.json({ budgetBoxes: sampleBoxes }));
      }),
    );

    const onNotSetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() =>
      useBudgetBoxes({ onAppStateChanged: () => Promise.resolve(), onNotSetUp }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));

    const cleanExit = vi.fn();
    act(() => result.current.requestExit(cleanExit));
    expect(cleanExit).toHaveBeenCalledTimes(1);

    act(() => result.current.setBoxName(1, "弁当"));
    const dirtyExit = vi.fn();
    act(() => result.current.requestExit(dirtyExit));
    expect(result.current.discardConfirmOpen).toBe(true);
    act(() => result.current.cancelDiscard());
    expect(dirtyExit).not.toHaveBeenCalled();
    act(() => result.current.requestExit(dirtyExit));
    act(() => result.current.confirmDiscard());
    expect(dirtyExit).toHaveBeenCalledTimes(1);

    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("予算の枠が古くなっています");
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
    const { result } = renderHook(() =>
      useBudgetBoxes({ onAppStateChanged: () => Promise.resolve(), onNotSetUp }),
    );
    await waitFor(() => expect(onNotSetUp).toHaveBeenCalledTimes(1));

    mode = "unauthorized";
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.phase).toBe("unavailable"));
    expect(result.current.loadError).toContain("ログインの期限");
  });
});
