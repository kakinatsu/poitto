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
const firstCycleBody = {
  today: "2026-12-11",
  settlementTargetDate: "2026-12-28",
  days: 17,
  weekdays: 11,
};

const isFirstCycle = (input: Parameters<typeof fetch>[0]): boolean =>
  String(input).includes("/api/setup/first-cycle");

/** first-cycle には firstCycleBody を返し、それ以外（POST /api/setup）は setUp に任せる */
const routedFetch = (setUp: () => Promise<Response>) =>
  vi.fn<typeof fetch>((input) =>
    isFirstCycle(input) ? Promise.resolve(Response.json(firstCycleBody)) : setUp(),
  );

const okFetch = () =>
  routedFetch(() => Promise.resolve(Response.json(makeSetUpOkResponse(), { status: 201 })));

const setUpCalls = (fetchMock: ReturnType<typeof vi.fn<typeof fetch>>) =>
  fetchMock.mock.calls.filter(([input]) => !isFirstCycle(input));

type Wizard = { readonly current: ReturnType<typeof useSetupWizard> };

const answer = async (result: Wizard, text: string) => {
  act(() => result.current.change(text));
  await act(async () => {
    await result.current.next();
  });
};

const goNext = async (result: Wizard) => {
  await act(async () => {
    await result.current.next();
  });
};

/** 1〜4 問目に答えて、5 問目（残高）まで進む */
const answerFirstFour = async (result: Wizard, other = "38000") => {
  for (const text of ["25", "250000", "600", other]) {
    await answer(result, text);
  }
};

describe("useSetupWizard（初回セットアップ 6 問の状態管理）", () => {
  it("残高を聞いてから、使うつもりの額を API の日数で日割りして初期表示し、使えるお金と並べて POST /api/setup を送る", async () => {
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const onAlreadySetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { result } = renderHook(() => useSetupWizard(onDone, onAlreadySetUp));
    expect(result.current.step).toBe("payday");
    expect(result.current.number).toBe(1);
    expect(result.current.total).toBe(6);

    await answer(result, "25日");
    expect(result.current.step).toBe("salary");
    await answer(result, "250,000");
    expect(result.current.step).toBe("lunch");
    await answer(result, "600");
    expect(result.current.step).toBe("other");
    await answer(result, "38,000");
    expect(result.current.step).toBe("balances");
    expect(result.current.number).toBe(5);
    expect(result.current.places).toEqual({
      main: "0",
      debit: "0",
      suica: "0",
      paypay: "0",
      cash: "0",
    });
    expect(result.current.declaration).toBeNull();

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
      // カード会社のアプリの 2 つの額をそのまま入れ、足し算はアプリがする
      result.current.changeCardAmount(cardKey, "billed", "30,000");
      result.current.changeCardAmount(cardKey, "pending", "10,000");
    });
    expect(fetchMock).not.toHaveBeenCalled();

    await goNext(result);
    expect(result.current.step).toBe("firstCycleOther");
    expect(result.current.number).toBe(6);
    // 残高から進むときに、1 問目の給料日で初回サイクルを問い合わせる
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/api/setup/first-cycle?payday=25");
    // API の 17 日 → floor(38000 × 17 ÷ 30) = 21533
    expect(result.current.proration).toEqual({
      days: 17,
      targetDate: "2026-12-28",
      cycleAmount: 38_000,
      amount: 21_533,
    });
    expect(result.current.value).toBe("21533");
    // 昼ごはんの目安 600 × 平日 11 = 6,600。使えるお金 56,000 − 40,000 = 16,000。合計の目安 28,133 は超える
    expect(result.current.declaration).toEqual({
      lunchDailyAmount: 600,
      lunchEstimate: 6_600,
      total: 28_133,
      assetsTotal: 56_000,
      cardsUnpaid: 40_000,
      netBalance: 16_000,
      exceedsNetBalance: true,
    });

    // 知らせるだけで、止めない。額を下げれば知らせは消える
    act(() => result.current.change("9,400"));
    expect(result.current.declaration).toMatchObject({ total: 16_000, exceedsNetBalance: false });

    await goNext(result);
    expect(setUpCalls(fetchMock)).toHaveLength(1);
    const [, init] = setUpCalls(fetchMock)[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({
      payday: 25,
      defaultSalary: 250_000,
      lunchDailyAmount: 600,
      otherCycleAmount: 38_000,
      firstCycleOtherAmount: 9_400,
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

  it("参考の額は 4 問目の変更に追従し、上書きしたあとは戻って再訪しても保つ", async () => {
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() =>
      useSetupWizard(
        () => Promise.resolve(),
        () => Promise.resolve(),
      ),
    );

    await answerFirstFour(result, "40000");
    await goNext(result);
    // floor(40000 × 17 ÷ 30) = 22666
    expect(result.current.value).toBe("22666");

    // 触る前に 4 問目を直すと、参考の額も追従する
    act(() => result.current.back());
    act(() => result.current.back());
    expect(result.current.step).toBe("other");
    await answer(result, "50000");
    await goNext(result);
    // floor(50000 × 17 ÷ 30) = 28333
    expect(result.current.value).toBe("28333");

    // 上書きしたあとは、戻って再訪しても上書き値を保つ
    act(() => result.current.change("18000"));
    act(() => result.current.back());
    await goNext(result);
    expect(result.current.value).toBe("18000");

    await goNext(result);
    const [, init] = setUpCalls(fetchMock)[0] ?? [];
    expect(JSON.parse(String(init?.body))).toMatchObject({
      otherCycleAmount: 50_000,
      firstCycleOtherAmount: 18_000,
      balances: { main: 0, debit: 0, suica: 0, paypay: 0, cash: 0, cards: [] },
    });
  });

  it("1〜4 問目の検証と、残高・カード重複・10 枚上限・削除の検証。残高が正しくなるまで問い合わせない", async () => {
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() =>
      useSetupWizard(
        () => Promise.resolve(),
        () => Promise.resolve(),
      ),
    );

    await answer(result, "32");
    expect(result.current.fieldError).toContain("1〜31");
    await answer(result, "25");
    await answer(result, "100000001");
    expect(result.current.fieldError).toContain("1 億円以下");
    for (const text of ["250000", "600", "38000"]) {
      await answer(result, text);
    }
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
      result.current.changeCardAmount(k3 ?? "", "billed", "abc");
      result.current.changeCardAmount(k2 ?? "", "billed", "100000000");
      result.current.changeCardAmount(k2 ?? "", "pending", "1");
    });

    await goNext(result);
    expect(result.current.step).toBe("balances");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.placeErrors.main).toContain("1 億円以下");
    expect(result.current.cards[0]?.nameError).toContain("1〜50 文字");
    expect(result.current.cards[1]?.nameError).toContain("同じ名前");
    expect(result.current.cards[2]?.nameError).toContain("同じ名前");
    expect(result.current.cards[2]?.billedError).toContain("1 億円以下");
    expect(result.current.cards[2]?.pendingError).toBeNull();
    // 1 枚の未払いは合わせて 1 億円まで。超えたときは未確定の利用額の欄で知らせる
    expect(result.current.cards[1]?.billedError).toBeNull();
    expect(result.current.cards[1]?.pendingError).toContain("合計が 1 億円を超えています");
    // どちらの欄を直しても、合計の知らせは消える
    act(() => result.current.changeCardAmount(k2 ?? "", "billed", "99999999"));
    expect(result.current.cards[1]?.pendingError).toBeNull();
    act(() => result.current.changeCardAmount(k3 ?? "", "pending", "5"));
    expect(result.current.cards[2]?.billedError).toContain("1 億円以下");
    expect(result.current.cards[2]?.pendingError).toBeNull();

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

    // 使うつもりの額は空にできない
    act(() => {
      for (const card of result.current.cards) {
        result.current.removeCard(card.key);
      }
    });
    await goNext(result);
    expect(result.current.step).toBe("firstCycleOther");
    act(() => result.current.change(""));
    await goNext(result);
    expect(result.current.fieldError).toContain("1 億円以下");
    expect(setUpCalls(fetchMock)).toHaveLength(0);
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

    await answerFirstFour(result);
    await goNext(result);
    expect(result.current.step).toBe("firstCycleOther");

    await goNext(result);
    expect(result.current.bannerError).toContain("入力の形が正しくありません");
    expect(result.current.submitting).toBe(false);

    mode = "already";
    await goNext(result);
    expect(onAlreadySetUp).toHaveBeenCalledTimes(1);

    mode = "offline";
    await goNext(result);
    expect(result.current.unavailableError).toContain("サーバーとやりとりできませんでした");

    mode = "ok";
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.unavailableError).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["通信できない", () => Promise.reject(new Error("network down"))],
    [
      "サーバーの失敗",
      () => Promise.resolve(Response.json({ error: { type: "InternalError" } }, { status: 500 })),
    ],
  ] as const)(
    "参考の額を受け取れない（%s）ときも最後の問いに進み、入力欄を空にして、入れた額で登録できる",
    async (_label, firstCycle) => {
      const fetchMock = vi.fn<typeof fetch>((input) =>
        isFirstCycle(input)
          ? firstCycle()
          : Promise.resolve(Response.json(makeSetUpOkResponse(), { status: 201 })),
      );
      vi.stubGlobal("fetch", fetchMock);
      const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());
      const { result } = renderHook(() => useSetupWizard(onDone, () => Promise.resolve()));

      await answerFirstFour(result);
      act(() => result.current.changePlace("debit", "20000"));
      await goNext(result);
      expect(result.current.step).toBe("firstCycleOther");
      expect(result.current.unavailableError).toBeNull();
      expect(result.current.submitting).toBe(false);
      expect(result.current.proration).toBeNull();
      expect(result.current.value).toBe("");
      expect(result.current.declaration).toEqual({
        lunchDailyAmount: 600,
        lunchEstimate: null,
        total: null,
        assetsTotal: 20_000,
        cardsUnpaid: 0,
        netBalance: 20_000,
        exceedsNetBalance: false,
      });

      // 昼ごはんの目安が分からないので、それ以外だけで使えるお金と比べる
      act(() => result.current.change("25000"));
      expect(result.current.declaration).toMatchObject({
        total: 25_000,
        exceedsNetBalance: true,
      });
      await goNext(result);
      const [, init] = setUpCalls(fetchMock)[0] ?? [];
      expect(JSON.parse(String(init?.body))).toMatchObject({ firstCycleOtherAmount: 25_000 });
      expect(onDone).toHaveBeenCalledTimes(1);
    },
  );
});
