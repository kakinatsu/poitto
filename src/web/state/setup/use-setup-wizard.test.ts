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

/** GET /api/setup/first-cycle の応答。端末の暦で計算した値（12/10 なら 18 日）と違う値にして、画面が API の値を使うことを確かめる */
const firstCycleBody = { today: "2026-12-11", settlementTargetDate: "2026-12-28", days: 17 };

const isFirstCycle = (input: Parameters<typeof fetch>[0]): boolean =>
  String(input).includes("/api/setup/first-cycle");

/** first-cycle には firstCycleBody を返し、それ以外（POST /api/setup）は setUp に任せる */
const routedFetch = (setUp: () => Promise<Response>) =>
  vi.fn<typeof fetch>((input) =>
    isFirstCycle(input) ? Promise.resolve(Response.json(firstCycleBody)) : setUp(),
  );

const setUpCalls = (fetchMock: ReturnType<typeof routedFetch>) =>
  fetchMock.mock.calls.filter(([input]) => !isFirstCycle(input));

describe("useSetupWizard（初回セットアップ 6 問の状態管理）", () => {
  it("5 問目を API の日数で日割り初期表示し、6 問目の 5 場所とカードを含めて POST /api/setup を送る", async () => {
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

    act(() => result.current.change("38,000"));
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("firstCycleOther");
    // 4 問目から進むときに、1 問目の給料日で初回サイクルを問い合わせる
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/api/setup/first-cycle?payday=25");
    // API の 17 日 → floor(38000 * 17 / 30) = 21533
    expect(result.current.proration).toEqual({
      days: 17,
      targetDate: "2026-12-28",
      cycleAmount: 38_000,
      amount: 21_533,
    });
    expect(result.current.value).toBe("21533");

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
    expect(setUpCalls(fetchMock)).toHaveLength(1);
    const [, init] = setUpCalls(fetchMock)[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({
      payday: 25,
      defaultSalary: 250_000,
      lunchDailyAmount: 600,
      otherCycleAmount: 38_000,
      firstCycleOtherAmount: 21_533,
      balances: {
        main: 30_000,
        debit: 20_000,
        suica: 2_000,
        paypay: 1_000,
        cash: 3_000,
        cards: [{ name: "メインカード", unpaid: 40_000 }],
      },
      firstCycleStartedOn: "2026-12-11",
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onAlreadySetUp).not.toHaveBeenCalled();
  });

  it("5 問目の初期値は 4 問目の変更に追従し、上書きしたあとは戻って再訪しても保つ", async () => {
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
    // floor(40000 * 17 / 30) = 22666
    expect(result.current.value).toBe("22666");

    // 5 問目を触る前に 4 問目を直すと、5 問目の初期値も追従する
    act(() => result.current.back());
    expect(result.current.step).toBe("other");
    act(() => result.current.change("50000"));
    await act(async () => {
      await result.current.next();
    });
    // floor(50000 * 17 / 30) = 28333
    expect(result.current.value).toBe("28333");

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
    const [, init] = setUpCalls(fetchMock)[0] ?? [];
    expect(JSON.parse(String(init?.body))).toMatchObject({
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
    expect(setUpCalls(fetchMock)).toHaveLength(0);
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

  it("初回サイクルを受け取れないと 5 問目に進まず、再試行で問い合わせ直して進む", async () => {
    let firstCycle: "offline" | "internal" | "ok" = "offline";
    const fetchMock = vi.fn<typeof fetch>((input) => {
      if (!isFirstCycle(input)) {
        return Promise.resolve(Response.json(makeSetUpOkResponse(), { status: 201 }));
      }
      switch (firstCycle) {
        case "offline":
          return Promise.reject(new Error("network down"));
        case "internal":
          return Promise.resolve(
            Response.json({ error: { type: "InternalError" } }, { status: 500 }),
          );
        case "ok":
          return Promise.resolve(Response.json(firstCycleBody));
      }
    });
    vi.stubGlobal("fetch", fetchMock);
    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() => useSetupWizard(onDone, () => Promise.resolve()));

    for (const answer of ["25", "250000", "600", "38000"]) {
      act(() => result.current.change(answer));
      await act(async () => {
        await result.current.next();
      });
    }
    expect(result.current.step).toBe("other");
    expect(result.current.proration).toBeNull();
    expect(result.current.submitting).toBe(false);
    expect(result.current.unavailableError).toContain("サーバーとやりとりできませんでした");

    firstCycle = "internal";
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.step).toBe("other");
    expect(result.current.unavailableError).toContain("サーバーで問題が起きました");

    firstCycle = "ok";
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.unavailableError).toBeNull();
    expect(result.current.step).toBe("firstCycleOther");
    expect(result.current.value).toBe("21533");
    // 再試行は初回サイクルの問い合わせだけをやり直し、セットアップはまだ送らない
    expect(fetchMock.mock.calls.filter(([input]) => !isFirstCycle(input))).toHaveLength(0);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("登録が FirstCycleChanged で戻されたら、5 問目を今日の日付で作り直して確かめ直してもらう", async () => {
    let cycle = firstCycleBody;
    let setUpResult: "changed" | "ok" = "changed";
    const fetchMock = vi.fn<typeof fetch>((input) => {
      if (isFirstCycle(input)) {
        return Promise.resolve(Response.json(cycle));
      }
      return Promise.resolve(
        setUpResult === "changed"
          ? Response.json({ error: { type: "FirstCycleChanged" } }, { status: 409 })
          : Response.json(makeSetUpOkResponse(), { status: 201 }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() => useSetupWizard(onDone, () => Promise.resolve()));

    for (const answer of ["25", "250000", "600", "38000"]) {
      act(() => result.current.change(answer));
      await act(async () => {
        await result.current.next();
      });
    }
    // 5 問目を手で書き換えてから、6 問目で登録する
    act(() => result.current.change("20000"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("balances");

    // 登録が届くまでに給料日をまたぎ、目安日が 1/28 に変わった
    cycle = { today: "2026-12-25", settlementTargetDate: "2027-01-28", days: 34 };
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("firstCycleOther");
    expect(result.current.bannerError).toContain("次の精算目安日が変わりました");
    expect(result.current.submitting).toBe(false);
    // 手で入れた額は前のサイクルの前提なので捨て、新しい日数で日割りし直す：floor(38000 × 34 ÷ 30) = 43066
    expect(result.current.value).toBe("43066");
    expect(onDone).not.toHaveBeenCalled();

    setUpResult = "ok";
    await act(async () => {
      await result.current.next();
    });
    await act(async () => {
      await result.current.next();
    });
    const posts = fetchMock.mock.calls.filter(([input]) => !isFirstCycle(input));
    expect(posts).toHaveLength(2);
    expect(JSON.parse(String(posts[0]?.[1]?.body))).toMatchObject({
      firstCycleOtherAmount: 20_000,
      firstCycleStartedOn: "2026-12-11",
    });
    expect(JSON.parse(String(posts[1]?.[1]?.body))).toMatchObject({
      firstCycleOtherAmount: 43_066,
      firstCycleStartedOn: "2026-12-25",
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
