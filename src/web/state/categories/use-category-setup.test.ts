import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CATEGORIES_MAX, UpdateCategoriesRequest } from "../../../contract/category";
import { type BudgetBoxOption, useCategorySetup } from "./use-category-setup";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const budgetBoxes: readonly BudgetBoxOption[] = [
  { id: 10, kind: "weekday", name: "昼ごはん" },
  { id: 20, kind: "period", name: "それ以外" },
];

describe("useCategorySetup（初期カテゴリ登録の状態管理）", () => {
  it("候補の初期枠（昼ごはんのみ平日枠）と追加の検証・PUT /api/categories の送信を行う", async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ categories: [] })));
    vi.stubGlobal("fetch", fetchMock);
    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const onNotSetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { result } = renderHook(() => useCategorySetup(budgetBoxes, onDone, onNotSetUp));
    expect(result.current.drafts).toHaveLength(7);
    expect(result.current.drafts[0]).toEqual({ name: "昼ごはん", budgetBoxId: 10, selected: true });
    expect(result.current.drafts[1]).toEqual({ name: "食費", budgetBoxId: 20, selected: true });
    expect(result.current.drafts[5]).toEqual({ name: "交通費", budgetBoxId: 20, selected: true });

    // 名前検証（空・重複・50 文字超）
    act(() => result.current.setNewName("   "));
    act(() => result.current.add());
    expect(result.current.addError).toContain("1〜50 文字");

    act(() => result.current.setNewName("食費"));
    act(() => result.current.add());
    expect(result.current.addError).toContain("もう一覧にあります");

    act(() => result.current.setNewName("あ".repeat(51)));
    act(() => result.current.add());
    expect(result.current.addError).toContain("1〜50 文字");

    // 正常追加・チェック外し・属する枠の変更
    act(() => result.current.setNewName("趣味"));
    act(() => result.current.add());
    expect(result.current.addError).toBeNull();
    expect(result.current.drafts).toHaveLength(8);
    expect(result.current.drafts[7]).toEqual({ name: "趣味", budgetBoxId: 20, selected: true });

    act(() => result.current.toggle(6)); // 予備を外す
    act(() => result.current.setBudgetBoxId(1, 10)); // 食費を昼ごはん枠に変更

    await act(async () => {
      await result.current.submit();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    const sent = UpdateCategoriesRequest.parse(JSON.parse(String(init?.body)));
    expect(sent.categories).toHaveLength(7);
    expect(sent.categories[0]).toMatchObject({ name: "昼ごはん", budgetBoxId: 10 });
    expect(sent.categories[1]).toMatchObject({ name: "食費", budgetBoxId: 10 });
    expect(sent.categories[6]).toMatchObject({ name: "趣味", budgetBoxId: 20 });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("0 件選択エラー、重複・競合・NotFound・NotSetUp、通信不能と再試行を分類する", async () => {
    let mode: "duplicate" | "changed" | "missing_box" | "not_set_up" | "offline" | "ok" =
      "duplicate";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => {
        if (mode === "duplicate") {
          return Promise.resolve(
            Response.json(
              { error: { type: "CategoryNameDuplicated", name: "食費" } },
              { status: 422 },
            ),
          );
        }
        if (mode === "changed") {
          return Promise.resolve(
            Response.json({ error: { type: "CategoriesChanged" } }, { status: 409 }),
          );
        }
        if (mode === "missing_box") {
          return Promise.resolve(
            Response.json({ error: { type: "NotFound", resource: "budget_box" } }, { status: 404 }),
          );
        }
        if (mode === "not_set_up") {
          return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
        }
        if (mode === "offline") {
          return Promise.reject(new Error("offline"));
        }
        return Promise.resolve(Response.json({ categories: [] }));
      }),
    );

    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const onNotSetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() => useCategorySetup(budgetBoxes, onDone, onNotSetUp));

    // 全解除すると送信前にエラー
    for (let i = 0; i < 7; i += 1) {
      act(() => result.current.toggle(i));
    }
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.bannerError).toContain("1 つ以上要ります");

    // 1 件戻して各種 API 失敗を確かめる
    act(() => result.current.toggle(0));
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.bannerError).toContain("「食費」は同じ名前");
    expect(result.current.bannerReload).toBe(false);

    mode = "changed";
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.bannerError).toContain("古くなっています");
    expect(result.current.bannerReload).toBe(true);

    mode = "missing_box";
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.bannerError).toContain("対象が見つかりません");
    expect(result.current.bannerReload).toBe(true);

    mode = "not_set_up";
    await act(async () => {
      await result.current.submit();
    });
    expect(onNotSetUp).toHaveBeenCalledTimes(1);

    mode = "offline";
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.unavailableError).toContain("サーバーとやりとりできませんでした");

    mode = "ok";
    await act(async () => {
      await result.current.retry();
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it(`カテゴリ上限（${CATEGORIES_MAX} 件）を超えると追加できない`, () => {
    const { result } = renderHook(() =>
      useCategorySetup(
        budgetBoxes,
        () => Promise.resolve(),
        () => Promise.resolve(),
      ),
    );
    for (let i = 0; i < CATEGORIES_MAX - 7; i += 1) {
      act(() => result.current.setNewName(`追加${i}`));
      act(() => result.current.add());
    }
    expect(result.current.drafts).toHaveLength(CATEGORIES_MAX);

    act(() => result.current.setNewName("上限超え"));
    act(() => result.current.add());
    expect(result.current.addError).toContain(`${CATEGORIES_MAX} 件まで`);
  });
});
