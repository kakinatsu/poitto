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
  budgetBoxId: 2,
  archived: false,
};

const lunch: ActiveCategory = {
  id: 2,
  name: "昼ごはん",
  budgetBoxId: 1,
  archived: false,
};

const TODAY = "2026-12-10";
const CYCLE_START = "2026-11-25";

const periodBox = {
  kind: "period" as const,
  budgetBoxId: 2,
  name: "それ以外",
  cycleAmount: 50_000,
  weekAllowance: 12_000,
  weekAllowanceChange: 0,
  weekRemaining: 10_800,
  cycleRemaining: 48_800,
  overflowReceived: 0,
  dailyGuide: 1_000,
};

describe("useExpenseForm（state のテスト）", () => {
  it("0 円＋0 ポイント・不正ポイント・範囲外の日付では API を呼ばず項目エラーを返す", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useExpenseForm([food, lunch], TODAY, CYCLE_START, async () => {}),
    );

    act(() => result.current.setAmountText("0"));
    let ok = true;
    await act(async () => {
      ok = await result.current.submit();
    });
    expect(ok).toBe(false);
    expect(result.current.amountError).toContain("1 円以上");
    expect(fetchMock).not.toHaveBeenCalled();

    act(() => {
      result.current.setAmountText("1000");
      result.current.setPointsText("1.5");
    });
    await act(async () => {
      ok = await result.current.submit();
    });
    expect(ok).toBe(false);
    expect(result.current.pointsError).toContain("1 億以下");
    expect(fetchMock).not.toHaveBeenCalled();

    act(() => {
      result.current.setPointsText("");
      result.current.setOccurredOn("2026-11-24");
    });
    await act(async () => {
      ok = await result.current.submit();
    });
    expect(ok).toBe(false);
    expect(result.current.occurredOnError).toContain("11月25日");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("全額ポイント払い（値段 1,200 円・1,200 ポイント）とポイント併用を送信でき、枠に応じた残りを通知する", async () => {
    let boxResponse: unknown = periodBox;
    let fromSavingsResponse = false;
    let fromSavingsTotalResponse = 0;
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json(
          {
            expense: {
              id: 1,
              occurredOn: "2026-12-09",
              amount: 0,
              pointsUsed: 1200,
              categoryId: 1,
              memo: "全額ポイント",
              fromSavings: fromSavingsResponse,
              createdAt: "2026-12-10T09:00:00.000Z",
              source: "web",
            },
            box: boxResponse,
            fromSavingsTotal: fromSavingsTotalResponse,
          },
          { status: 201 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onRecorded = vi.fn(async () => {});

    const { result } = renderHook(() =>
      useExpenseForm([food, lunch], TODAY, CYCLE_START, onRecorded),
    );
    act(() => {
      result.current.setAmountText("1,200");
      result.current.setPointsText("1,200");
      result.current.setOccurredOn("2026-12-09");
      result.current.setMemo("全額ポイント");
    });

    await act(async () => {
      expect(await result.current.submit()).toBe(true);
    });
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        amount: 0,
        pointsUsed: 1200,
        categoryId: 1,
        occurredOn: "2026-12-09",
        memo: "全額ポイント",
      }),
    );
    expect(result.current.recordedMessage).toBe(
      "記録 0円（食費・ポイント 1,200）\n今週の残り 10,800円",
    );
    expect(result.current.amountText).toBe("");
    expect(result.current.pointsText).toBe("");
    expect(result.current.memo).toBe("");
    expect(result.current.occurredOn).toBe(TODAY);
    expect(onRecorded).toHaveBeenCalledTimes(1);

    // 平日型（余り・超過・貯めた分・対象外）と期間型（マイナス）の表示を確かめる
    boxResponse = {
      kind: "weekday",
      budgetBoxId: 1,
      name: "昼ごはん",
      dailyAmount: 600,
      cycleAmount: 12_000,
      today: { kind: "weekday", remaining: 150 },
      carriedOver: 0,
      overflowToday: null,
    };
    act(() => {
      result.current.selectCategory(2);
      result.current.setAmountText("450");
    });
    await act(async () => {
      expect(await result.current.submit()).toBe(true);
    });
    expect(result.current.recordedMessage).toMatch(/\n今日の残り 150円$/u);

    boxResponse = {
      kind: "weekday",
      budgetBoxId: 1,
      name: "昼ごはん",
      dailyAmount: 600,
      cycleAmount: 12_000,
      today: { kind: "weekday", remaining: 0 },
      carriedOver: 0,
      overflowToday: { fromBoxName: "それ以外", amount: 100 },
    };
    act(() => result.current.setAmountText("700"));
    await act(async () => {
      expect(await result.current.submit()).toBe(true);
    });
    expect(result.current.recordedMessage).toMatch(/\n今日の残り 0円・超過 -100円$/u);

    boxResponse = {
      kind: "weekday",
      budgetBoxId: 1,
      name: "昼ごはん",
      dailyAmount: 600,
      cycleAmount: 12_000,
      today: { kind: "weekday", remaining: 0 },
      carriedOver: 150,
      overflowToday: null,
    };
    act(() => result.current.setAmountText("1200"));
    await act(async () => {
      expect(await result.current.submit()).toBe(true);
    });
    expect(result.current.recordedMessage).toMatch(/\n今日の残り 0円・貯めた分 150円$/u);

    boxResponse = {
      kind: "weekday",
      budgetBoxId: 1,
      name: "昼ごはん",
      dailyAmount: 600,
      cycleAmount: 12_000,
      today: { kind: "not_weekday" },
      carriedOver: 8_000,
      overflowToday: null,
    };
    act(() => result.current.setAmountText("500"));
    await act(async () => {
      expect(await result.current.submit()).toBe(true);
    });
    expect(result.current.recordedMessage).toMatch(/\n今日は対象外・貯めた分 8,000円$/u);

    boxResponse = {
      ...periodBox,
      weekRemaining: -500,
    };
    act(() => result.current.setAmountText("500"));
    await act(async () => {
      expect(await result.current.submit()).toBe(true);
    });
    expect(result.current.recordedMessage).toMatch(/\n今週の残り -500円$/u);

    fromSavingsResponse = true;
    fromSavingsTotalResponse = 10_000;
    act(() => {
      result.current.setAmountText("10000");
      result.current.setFromSavings(true);
    });
    await act(async () => {
      expect(await result.current.submit()).toBe(true);
    });
    expect(result.current.recordedMessage).toMatch(/\n貯金から（今月） 10,000円$/u);
    expect(result.current.fromSavings).toBe(false);

    act(() => result.current.dismissRecorded());
    expect(result.current.recorded).toBeNull();
  });

  it("API 失敗（422/400/409/通信不能）では入力値を残し、種類に応じたエラーを返す", async () => {
    let mode: "limit" | "range" | "invalid" | "archived" | "not_set_up" | "offline" = "limit";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => {
        if (mode === "limit") {
          return Promise.resolve(
            Response.json(
              { error: { type: "AboveTotalLimit", scope: "week_expenses" } },
              { status: 422 },
            ),
          );
        }
        if (mode === "range") {
          return Promise.resolve(
            Response.json(
              {
                error: {
                  type: "OccurredOnOutOfRange",
                  earliest: CYCLE_START,
                  latest: TODAY,
                },
              },
              { status: 422 },
            ),
          );
        }
        if (mode === "invalid") {
          return Promise.resolve(
            Response.json(
              { error: { type: "InvalidRequest", issues: [{ path: ["amount"], message: "bad" }] } },
              { status: 400 },
            ),
          );
        }
        if (mode === "archived") {
          return Promise.resolve(
            Response.json({ error: { type: "CategoryArchived" } }, { status: 422 }),
          );
        }
        if (mode === "not_set_up") {
          return Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 }));
        }
        return Promise.reject(new Error("offline"));
      }),
    );

    const onRecorded = vi.fn(async () => {});
    const { result } = renderHook(() =>
      useExpenseForm([food, lunch], TODAY, CYCLE_START, onRecorded),
    );
    act(() => {
      result.current.setAmountText("1000");
      result.current.setPointsText("200");
      result.current.setMemo("残るメモ");
    });

    await act(async () => {
      expect(await result.current.submit()).toBe(false);
    });
    expect(result.current.amountText).toBe("1000");
    expect(result.current.pointsText).toBe("200");
    expect(result.current.memo).toBe("残るメモ");
    expect(result.current.bannerError).toContain("今週の支出の合計が上限（1兆円）");

    mode = "range";
    await act(async () => {
      expect(await result.current.submit()).toBe(false);
    });
    expect(result.current.occurredOnError).toContain("11月25日");

    mode = "invalid";
    await act(async () => {
      expect(await result.current.submit()).toBe(false);
    });
    expect(result.current.amountError).toContain("入力の形が正しくありません");

    mode = "archived";
    await act(async () => {
      expect(await result.current.submit()).toBe(false);
    });
    expect(result.current.bannerError).toContain("カテゴリの一覧が古くなっています");

    mode = "offline";
    await act(async () => {
      expect(await result.current.submit()).toBe(false);
    });
    expect(result.current.bannerError).toContain("サーバーとやりとりできませんでした");

    mode = "not_set_up";
    await act(async () => {
      expect(await result.current.submit()).toBe(false);
    });
    expect(onRecorded).toHaveBeenCalledTimes(1);
  });
});
