import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTIVE_CARDS_MAX } from "../../../contract/card";
import { useSetupWizard } from "./use-setup-wizard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const makeSetUpOkResponse = () => ({
  settings: {
    payday: 25,
    reminderOffsetDays: 3,
    defaultSalary: 250_000,
    pushEnabled: false,
    shortcutDefaultCategoryId: null,
    sweepRule: { kind: "savings_only" as const },
  },
  budgetBoxes: [
    { id: 1, kind: "weekday" as const, name: "昼ごはん", dailyAmount: 600 },
    { id: 2, kind: "period" as const, name: "それ以外", cycleAmount: 38_000 },
  ],
  cards: [{ id: 1, name: "メインカード", archived: false }],
  cycle: {
    id: 1,
    startedAt: "2026-12-10T00:00:00.000Z",
    openingNetBalance: 10_000,
    boxes: [
      { kind: "weekday" as const, budgetBoxId: 1, dailyAmount: 600, cycleAmount: 7_200 },
      { kind: "period" as const, budgetBoxId: 2, cycleAmount: 22_800 },
    ],
  },
});

const requestUrl = (input: Parameters<typeof fetch>[0]): string =>
  input instanceof Request ? input.url : String(input);
const isPeriodRequest = (input: Parameters<typeof fetch>[0]): boolean =>
  requestUrl(input).includes("/api/setup/first-cycle");

/** GET /api/setup/first-cycle の応答（給料日ごと）。2026-12-10 にセットアップする想定 */
const PERIODS: Readonly<Record<string, { settlementTargetDate: string; days: number }>> = {
  "25": { settlementTargetDate: "2026-12-28", days: 18 },
  "10": { settlementTargetDate: "2027-01-13", days: 34 },
};
const periodResponse = (input: Parameters<typeof fetch>[0]): Response => {
  const payday = new URL(requestUrl(input), "http://localhost").searchParams.get("payday") ?? "";
  const period = PERIODS[payday];
  return period === undefined
    ? Response.json({ error: { type: "InternalError" } }, { status: 500 })
    : Response.json({ today: "2026-12-10", ...period });
};

/** 期間の取得には PERIODS で答え、それ以外（POST /api/setup）は handler に任せる */
const routedFetch = (handler: typeof fetch) =>
  vi.fn<typeof fetch>((input, init) =>
    isPeriodRequest(input) ? Promise.resolve(periodResponse(input)) : handler(input, init),
  );

const setupCalls = (mock: ReturnType<typeof routedFetch>) =>
  mock.mock.calls.filter(([input]) => !isPeriodRequest(input));

describe("useSetupWizard（初回セットアップ 6 問の状態管理）", () => {
  it("4 問目から進むときに受け取った期間で 5 問目を日割り初期表示し、6 問目の 5 場所とカードを含めて POST /api/setup を送る", async () => {
    const fetchMock = routedFetch(() =>
      Promise.resolve(Response.json(makeSetUpOkResponse(), { status: 201 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const onAlreadySetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { result } = renderHook(() => useSetupWizard(onDone, onAlreadySetUp));
    expect(result.current.step).toBe("payday");
    expect(result.current.number).toBe(1);
    expect(result.current.total).toBe(6);

    act(() => result.current.change("25日"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("salary");

    act(() => result.current.change("250,000"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("lunch");

    act(() => result.current.change("600"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("other");
    // 1〜3 問目のあいだは、期間を取りに行かない
    expect(fetchMock).not.toHaveBeenCalled();

    act(() => result.current.change("38,000"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("firstCycleOther");
    expect(fetchMock.mock.calls.map(([input]) => requestUrl(input))).toEqual([
      "/api/setup/first-cycle?payday=25",
    ]);
    // API が返した 18 日 → floor(38000 * 18 / 30) = 22800
    expect(result.current.proration).toEqual({
      days: 18,
      targetDate: "2026-12-28",
      cycleAmount: 38_000,
      amount: 22_800,
    });
    expect(result.current.value).toBe("22800");

    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("balances");
    expect(result.current.places).toEqual({
      main: "0",
      debit: "0",
      suica: "0",
      paypay: "0",
      cash: "0",
    });

    act(() => {
      result.current.changePlace("main", "30,000");
      result.current.changePlace("debit", "20,000");
      result.current.changePlace("suica", "2,000");
      result.current.changePlace("paypay", "1,000");
      result.current.changePlace("cash", "3,000");
      result.current.addCard();
    });
    const cardKey = result.current.cards[0]?.key ?? "";
    act(() => {
      result.current.changeCardName(cardKey, " メインカード ");
      result.current.changeCardUnpaid(cardKey, "40,000");
    });

    await act(async () => {
      await result.current.next();
    });
    expect(setupCalls(fetchMock)).toHaveLength(1);
    const [, init] = setupCalls(fetchMock)[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({
      payday: 25,
      defaultSalary: 250_000,
      lunchDailyAmount: 600,
      otherCycleAmount: 38_000,
      firstCycleOtherAmount: 22_800,
      balances: {
        main: 30_000,
        debit: 20_000,
        suica: 2_000,
        paypay: 1_000,
        cash: 3_000,
        cards: [{ name: "メインカード", unpaid: 40_000 }],
      },
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onAlreadySetUp).not.toHaveBeenCalled();
  });

  it("4 問目や給料日を直すと 5 問目の初期値が追従し、5 問目を上書きした後は上書き値を保つ", async () => {
    const fetchMock = routedFetch(() =>
      Promise.resolve(Response.json(makeSetUpOkResponse(), { status: 201 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { result } = renderHook(() => useSetupWizard(onDone, () => Promise.resolve()));

    act(() => result.current.change("25"));
    await act(async () => {
      await result.current.next();
    });
    act(() => result.current.change("200000"));
    await act(async () => {
      await result.current.next();
    });
    act(() => result.current.change("500"));
    await act(async () => {
      await result.current.next();
    });
    act(() => result.current.change("40000"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("firstCycleOther");
    // floor(40000 × 18 ÷ 30)
    expect(result.current.value).toBe("24000");

    // 5 問目を触る前に 4 問目を直すと、5 問目の初期値も追従する
    act(() => result.current.back());
    expect(result.current.step).toBe("other");
    act(() => result.current.change("50000"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.value).toBe("30000");

    // 1 問目の給料日を直すと、5 問目へ進むときに期間を受け取り直す
    for (let i = 0; i < 4; i += 1) {
      act(() => result.current.back());
    }
    expect(result.current.step).toBe("payday");
    act(() => result.current.change("10"));
    // 給料日を直した直後は、古い給料日の期間を使わない
    expect(result.current.proration).toBeNull();
    for (let i = 0; i < 4; i += 1) {
      await act(async () => {
        await result.current.next();
      });
    }
    expect(result.current.step).toBe("firstCycleOther");
    expect(result.current.proration).toEqual({
      days: 34,
      targetDate: "2027-01-13",
      cycleAmount: 50_000,
      amount: 56_666,
    });
    expect(result.current.value).toBe("56666");

    // 5 問目を上書きしたあとは、戻って再訪しても上書き値を保つ
    act(() => result.current.change("18000"));
    expect(result.current.value).toBe("18000");
    act(() => result.current.back());
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.value).toBe("18000");

    await act(async () => {
      await result.current.next();
    });
    await act(async () => {
      await result.current.next();
    });
    const [, init] = setupCalls(fetchMock)[0] ?? [];
    expect(JSON.parse(String(init?.body))).toMatchObject({
      payday: 10,
      otherCycleAmount: 50_000,
      firstCycleOtherAmount: 18_000,
      balances: { main: 0, debit: 0, suica: 0, paypay: 0, cash: 0, cards: [] },
    });
  });

  it("1〜5 問目の検証、6 問目の残高・カード重複・10 枚上限・削除を検証する", async () => {
    const fetchMock = routedFetch(() =>
      Promise.resolve(Response.json(makeSetUpOkResponse(), { status: 201 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() =>
      useSetupWizard(
        () => Promise.resolve(),
        () => Promise.resolve(),
      ),
    );

    act(() => result.current.change("32"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.fieldError).toContain("1〜31");

    act(() => result.current.change("25"));
    await act(async () => {
      await result.current.next();
    });
    act(() => result.current.change("100000001"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.fieldError).toContain("1 億円以下");

    for (const answer of ["250000", "600", "38000"]) {
      act(() => result.current.change(answer));
      await act(async () => {
        await result.current.next();
      });
    }
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("balances");

    // 場所の不正値・空カード名・重複カード名・カード上限
    act(() => {
      result.current.changePlace("main", "-100");
      result.current.addCard();
      result.current.addCard();
      result.current.addCard();
    });
    const [k1, k2, k3] = result.current.cards.map((c) => c.key);
    act(() => {
      result.current.changeCardName(k1 ?? "", "   ");
      result.current.changeCardName(k2 ?? "", "楽天カード");
      result.current.changeCardName(k3 ?? "", "楽天カード");
      result.current.changeCardUnpaid(k3 ?? "", "abc");
    });

    await act(async () => {
      await result.current.next();
    });
    expect(setupCalls(fetchMock)).toHaveLength(0);
    expect(result.current.placeErrors.main).toContain("1 億円以下");
    expect(result.current.cards[0]?.nameError).toContain("1〜50 文字");
    expect(result.current.cards[1]?.nameError).toContain("同じ名前");
    expect(result.current.cards[2]?.nameError).toContain("同じ名前");
    expect(result.current.cards[2]?.unpaidError).toContain("1 億円以下");

    // 重複の片方を削除すると兄弟の重複エラーも消え、上限 10 枚を超えない
    act(() => {
      result.current.changePlace("main", "0");
      result.current.removeCard(k1 ?? "");
      result.current.removeCard(k3 ?? "");
    });
    expect(result.current.cards).toHaveLength(1);
    expect(result.current.cards[0]?.nameError).toBeNull();

    for (let i = 0; i < ACTIVE_CARDS_MAX; i += 1) {
      act(() => result.current.addCard());
    }
    expect(result.current.cards).toHaveLength(ACTIVE_CARDS_MAX);
    expect(result.current.canAddCard).toBe(false);
  });

  it("InvalidRequest・AlreadySetUp・通信不能と再試行を分類する", async () => {
    let mode: "invalid" | "already" | "offline" | "ok" = "invalid";
    vi.stubGlobal(
      "fetch",
      routedFetch(() => {
        if (mode === "invalid") {
          return Promise.resolve(
            Response.json(
              { error: { type: "InvalidRequest", issues: [{ path: ["payday"], message: "bad" }] } },
              { status: 400 },
            ),
          );
        }
        if (mode === "already") {
          return Promise.resolve(
            Response.json({ error: { type: "AlreadySetUp" } }, { status: 409 }),
          );
        }
        if (mode === "offline") {
          return Promise.reject(new Error("network down"));
        }
        return Promise.resolve(Response.json(makeSetUpOkResponse(), { status: 201 }));
      }),
    );

    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const onAlreadySetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() => useSetupWizard(onDone, onAlreadySetUp));

    for (const answer of ["25", "250000", "600", "38000"]) {
      act(() => result.current.change(answer));
      await act(async () => {
        await result.current.next();
      });
    }
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("balances");

    await act(async () => {
      await result.current.next();
    });
    expect(result.current.bannerError).toContain("入力の形が正しくありません");
    expect(result.current.submitting).toBe(false);

    mode = "already";
    await act(async () => {
      await result.current.next();
    });
    expect(onAlreadySetUp).toHaveBeenCalledTimes(1);

    mode = "offline";
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.unavailableError).toContain("サーバーとやりとりできませんでした");

    mode = "ok";
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.unavailableError).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("期間の取得に失敗したら 5 問目へ進まない。通信不能は再試行で取り直し、それ以外はバナーに出す", async () => {
    let mode: "invalid" | "offline" | "ok" = "invalid";
    const fetchMock = vi.fn<typeof fetch>((input) => {
      if (!isPeriodRequest(input)) {
        return Promise.resolve(Response.json(makeSetUpOkResponse(), { status: 201 }));
      }
      if (mode === "invalid") {
        return Promise.resolve(
          Response.json(
            { error: { type: "InvalidRequest", issues: [{ path: ["payday"], message: "bad" }] } },
            { status: 400 },
          ),
        );
      }
      if (mode === "offline") {
        return Promise.reject(new Error("network down"));
      }
      return Promise.resolve(periodResponse(input));
    });
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() =>
      useSetupWizard(
        () => Promise.resolve(),
        () => Promise.resolve(),
      ),
    );

    for (const answer of ["25", "250000", "600"]) {
      act(() => result.current.change(answer));
      await act(async () => {
        await result.current.next();
      });
    }
    act(() => result.current.change("38000"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("other");
    expect(result.current.bannerError).toContain("入力の形が正しくありません");
    expect(result.current.unavailableError).toBeNull();
    expect(result.current.loadingPeriod).toBe(false);

    mode = "offline";
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("other");
    expect(result.current.unavailableError).toContain("サーバーとやりとりできませんでした");

    // 再試行は、送信ではなく期間の取得をやり直す
    mode = "ok";
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.unavailableError).toBeNull();
    expect(result.current.step).toBe("firstCycleOther");
    expect(result.current.value).toBe("22800");
    expect(setupCalls(fetchMock)).toHaveLength(0);
  });
});
