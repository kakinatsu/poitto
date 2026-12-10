import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActiveCategory } from "../session/use-app-state";
import { useExpenseForm } from "./use-expense-form";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const food: ActiveCategory = {
  id: 1,
  name: "食費",
  defaultPaymentKind: "debit",
  cycleLimit: null,
  countsTowardDailyCap: true,
  archived: false,
};

const transit: ActiveCategory = {
  id: 2,
  name: "交通費",
  defaultPaymentKind: "external",
  cycleLimit: null,
  countsTowardDailyCap: false,
  archived: false,
};

describe("useExpenseForm（state のテスト例）", () => {
  it("カテゴリを切り替えると手動変更した支払方法が切り替え先の既定値に戻る", () => {
    const { result } = renderHook(() => useExpenseForm([food, transit], async () => {}));

    expect(result.current.paymentKind).toBe("debit");

    act(() => result.current.selectCategory(2));
    expect(result.current.paymentKind).toBe("external");

    act(() => result.current.setPaymentKind("debit"));
    expect(result.current.paymentKind).toBe("debit");

    act(() => result.current.selectCategory(1));
    act(() => result.current.selectCategory(2));
    expect(result.current.paymentKind).toBe("external");
  });

  it("不正な金額では API を呼ばずエラーを返す", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useExpenseForm([food, transit], async () => {}));
    act(() => result.current.setAmountText("0"));

    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.error).not.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("有効な金額の送信で POST /api/expenses を呼び、成功後に入力をリセットして onRecorded を呼ぶ", async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json(
          {
            id: 1,
            occurredOn: "2026-12-10",
            amount: 1200,
            categoryId: 1,
            paymentKind: "debit",
            memo: "昼食",
            source: "web",
          },
          { status: 201 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onRecorded = vi.fn(async () => {});

    const { result } = renderHook(() => useExpenseForm([food, transit], onRecorded));
    act(() => {
      result.current.setAmountText("1,200");
      result.current.setMemo("昼食");
    });

    await act(async () => {
      await result.current.submit();
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const requestInit = fetchMock.mock.calls[0]?.[1];
    expect(requestInit?.method).toBe("POST");
    expect(result.current.amountText).toBe("");
    expect(result.current.memo).toBe("");
    expect(result.current.error).toBeNull();
    expect(result.current.recorded).toEqual({ amount: 1200, categoryName: "食費" });
    expect(onRecorded).toHaveBeenCalledOnce();
  });
});
