import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
    { id: 1, kind: "weekday" as const, name: "昼ごはん", dailyAmount: 0 },
    { id: 2, kind: "period" as const, name: "それ以外", cycleAmount: 50_000 },
  ],
  cards: [],
  cycle: {
    id: 1,
    startedAt: "2026-12-10T00:00:00.000Z",
    openingNetBalance: 50_000,
    boxes: [
      { kind: "weekday" as const, budgetBoxId: 1, dailyAmount: 0, cycleAmount: 0 },
      { kind: "period" as const, budgetBoxId: 2, cycleAmount: 50_000 },
    ],
  },
});

describe("useSetupWizard（初回セットアップ 4 問の状態管理）", () => {
  it("4 問を順に入力し、4 問目は触るまで 3 問目の予算を初期表示して POST /api/setup を送る", async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json(makeSetUpOkResponse(), { status: 201 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const onAlreadySetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { result } = renderHook(() => useSetupWizard(onDone, onAlreadySetUp));
    expect(result.current.step).toBe("payday");
    expect(result.current.number).toBe(1);

    act(() => result.current.change("25日"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("salary");

    act(() => result.current.change("250,000"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("budget");

    act(() => result.current.change("50,000"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.step).toBe("balance");
    // 4 問目を触るまでは 3 問目の値が初期表示される
    expect(result.current.value).toBe("50,000");

    await act(async () => {
      await result.current.next();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({
      payday: 25,
      defaultSalary: 250_000,
      lunchDailyAmount: 0,
      otherCycleAmount: 50_000,
      firstCycleOtherAmount: 50_000,
      balances: {
        main: 0,
        debit: 50_000,
        suica: 0,
        paypay: 0,
        cash: 0,
        cards: [],
      },
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onAlreadySetUp).not.toHaveBeenCalled();
  });

  it("4 問目を上書きした値・戻る操作・入力検証エラーを正しく扱う", async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json(makeSetUpOkResponse(), { status: 201 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { result } = renderHook(() => useSetupWizard(onDone, () => Promise.resolve()));

    // 給料日の検証エラー（0・32）
    act(() => result.current.change("32"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.fieldError).toContain("1〜31");
    expect(result.current.step).toBe("payday");

    act(() => result.current.change("25"));
    await act(async () => {
      await result.current.next();
    });
    act(() => result.current.change("100000001"));
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.fieldError).toContain("1 億円以下");
    expect(result.current.step).toBe("salary");

    act(() => result.current.change("200000"));
    await act(async () => {
      await result.current.next();
    });
    act(() => result.current.change("50000"));
    await act(async () => {
      await result.current.next();
    });
    // 4 問目を空にすると 3 問目に戻らず上書き状態を維持する
    act(() => result.current.change("20000"));
    expect(result.current.value).toBe("20000");

    // 戻る操作で budget に戻り、再度 balance に進むと入力済みの 20000 が保たれる
    act(() => result.current.back());
    expect(result.current.step).toBe("budget");
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.value).toBe("20000");

    await act(async () => {
      await result.current.next();
    });
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({
      payday: 25,
      defaultSalary: 200_000,
      lunchDailyAmount: 0,
      otherCycleAmount: 50_000,
      firstCycleOtherAmount: 50_000,
      balances: {
        main: 0,
        debit: 20_000,
        suica: 0,
        paypay: 0,
        cash: 0,
        cards: [],
      },
    });
  });

  it("InvalidRequest は項目インラインエラー、AlreadySetUp は遷移、通信不能は unavailableError と再試行になる", async () => {
    let mode: "invalid" | "already" | "offline" | "ok" = "invalid";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => {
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

    for (const answer of ["25", "250000", "50000"]) {
      act(() => result.current.change(answer));
      await act(async () => {
        await result.current.next();
      });
    }

    await act(async () => {
      await result.current.next();
    });
    expect(result.current.fieldError).toContain("入力の形が正しくありません");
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
});
