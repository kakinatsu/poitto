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

const TODAY = "2026-12-10";
const CYCLE_START = "2026-11-25";

describe("useExpenseForm（state のテスト）", () => {
  it("カテゴリを切り替えると手動変更した支払方法が切り替え先の既定値に戻る", () => {
    const { result } = renderHook(() =>
      useExpenseForm([food, transit], TODAY, CYCLE_START, async () => {}),
    );

    expect(result.current.paymentKind).toBe("debit");

    act(() => result.current.selectCategory(2));
    expect(result.current.paymentKind).toBe("external");

    act(() => result.current.setPaymentKind("debit"));
    expect(result.current.paymentKind).toBe("debit");

    act(() => result.current.selectCategory(1));
    act(() => result.current.selectCategory(2));
    expect(result.current.paymentKind).toBe("external");
  });

  it("不正な金額や範囲外の日付では API を呼ばず項目エラーを返す", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useExpenseForm([food, transit], TODAY, CYCLE_START, async () => {}),
    );

    act(() => result.current.setAmountText("0"));
    let ok = true;
    await act(async () => {
      ok = await result.current.submit();
    });
    expect(ok).toBe(false);
    expect(result.current.amountError).not.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    act(() => {
      result.current.setAmountText("1200");
      result.current.setOccurredOn("2026-11-24");
    });
    await act(async () => {
      ok = await result.current.submit();
    });
    expect(ok).toBe(false);
    expect(result.current.occurredOnError).toContain("11月25日");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("API が失敗したときは入力値を残し、バナーエラーを設定して false を返す", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(
          Response.json(
            { error: { type: "AboveTotalLimit", scope: "cycle_expenses" } },
            { status: 422 },
          ),
        ),
      ),
    );

    const { result } = renderHook(() =>
      useExpenseForm([food, transit], TODAY, CYCLE_START, async () => {}),
    );
    act(() => {
      result.current.setAmountText("1200");
      result.current.setMemo("残るメモ");
    });

    let ok = true;
    await act(async () => {
      ok = await result.current.submit();
    });

    expect(ok).toBe(false);
    expect(result.current.amountText).toBe("1200");
    expect(result.current.memo).toBe("残るメモ");
    expect(result.current.bannerError).toContain("1兆円");
  });

  it("有効な金額の送信で POST /api/expenses を呼び、成功後に入力をリセットして onRecorded を呼ぶ", async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json(
          {
            id: 1,
            occurredOn: "2026-12-09",
            amount: 1200,
            categoryId: 2,
            paymentKind: "external",
            memo: "昼食",
            createdAt: "2026-12-10T09:00:00.000Z",
            source: "web",
          },
          { status: 201 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onRecorded = vi.fn(async () => {});

    const { result } = renderHook(() =>
      useExpenseForm([food, transit], TODAY, CYCLE_START, onRecorded),
    );
    act(() => {
      result.current.selectCategory(2);
      result.current.setAmountText("1,200");
      result.current.setOccurredOn("2026-12-09");
      result.current.setMemo("昼食");
    });

    let ok = false;
    await act(async () => {
      ok = await result.current.submit();
    });

    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
    const requestInit = fetchMock.mock.calls[0]?.[1];
    expect(requestInit?.method).toBe("POST");
    expect(requestInit?.body).toBe(
      JSON.stringify({
        amount: 1200,
        categoryId: 2,
        paymentKind: "external",
        occurredOn: "2026-12-09",
        memo: "昼食",
      }),
    );
    expect(result.current.amountText).toBe("");
    expect(result.current.memo).toBe("");
    expect(result.current.occurredOn).toBe(TODAY);
    expect(result.current.amountError).toBeNull();
    expect(result.current.occurredOnError).toBeNull();
    expect(result.current.bannerError).toBeNull();
    expect(result.current.recorded).toEqual({ amount: 1200, categoryName: "交通費" });
    expect(onRecorded).toHaveBeenCalledOnce();

    act(() => result.current.dismissRecorded());
    expect(result.current.recorded).toBeNull();
  });
});
