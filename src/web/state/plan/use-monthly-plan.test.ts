import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanResponse } from "../../../contract/plan";
import { useMonthlyPlan } from "./use-monthly-plan";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const samplePlan = (overrides: Partial<PlanResponse> = {}): PlanResponse => ({
  salary: 250_000,
  recurringCosts: {
    total: 150_000,
    includedCount: 8,
    unestimatedVariables: [],
    occasional: [],
  },
  budgetBoxes: [
    { kind: "weekday", id: 1, name: "昼ごはん", dailyAmount: 600, cycleAmount: 12_000 },
    { kind: "period", id: 2, name: "それ以外", cycleAmount: 38_000 },
  ],
  budgetBoxTotal: 50_000,
  surplus: 50_000,
  period: { start: "2027-01-28", end: "2027-02-27", weekdays: 20 },
  previousActual: {
    startedOn: "2026-11-28",
    completedOn: "2026-12-28",
    salary: 248_000,
    recurringCostTotal: 151_200,
    variableTotal: 47_200,
  },
  ...overrides,
});

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe("useMonthlyPlan（1か月の計画の状態管理）", () => {
  it("額を打ち替えるとプレビューで余る額が変わり、応答が前後しても最後の入力の結果を出す", async () => {
    const firstPreview = deferred<Response>();
    const secondPreview = deferred<Response>();
    let previewCall = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/plan/preview") && init?.method === "POST") {
          previewCall += 1;
          return previewCall === 1 ? firstPreview.promise : secondPreview.promise;
        }
        return Promise.resolve(Response.json(samplePlan()));
      }),
    );

    const { result } = renderHook(() =>
      useMonthlyPlan({
        onAppStateChanged: () => Promise.resolve(),
        onNotSetUp: () => Promise.resolve(),
      }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.surplus).toBe(50_000);

    // 1 回目の入力（それ以外 30,000 → 余る額 58,000）の応答より先に 2 回目（90,000 → 余る額 -2,000）が返る
    act(() => result.current.setBoxAmount(2, "30000"));
    act(() => result.current.setBoxAmount(2, "90000"));
    expect(previewCall).toBe(2);

    await act(async () => {
      secondPreview.resolve(
        Response.json(
          samplePlan({
            budgetBoxes: [
              { kind: "weekday", id: 1, name: "昼ごはん", dailyAmount: 600, cycleAmount: 12_000 },
              { kind: "period", id: 2, name: "それ以外", cycleAmount: 90_000 },
            ],
            budgetBoxTotal: 102_000,
            surplus: -2_000,
          }),
        ),
      );
      await Promise.resolve();
    });
    expect(result.current.surplus).toBe(-2_000);

    // 1 回目の古い応答が遅れて返ってきても無視される
    await act(async () => {
      firstPreview.resolve(
        Response.json(
          samplePlan({
            budgetBoxes: [
              { kind: "weekday", id: 1, name: "昼ごはん", dailyAmount: 600, cycleAmount: 12_000 },
              { kind: "period", id: 2, name: "それ以外", cycleAmount: 30_000 },
            ],
            budgetBoxTotal: 42_000,
            surplus: 58_000,
          }),
        ),
      );
      await Promise.resolve();
    });
    expect(result.current.surplus).toBe(-2_000);
  });

  it("範囲外の入力で余る額が null になりエラーが出て、通信失敗でも入力値を消さず再計算できる", async () => {
    let previewMode: "fail" | "ok" = "fail";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/plan/preview") && init?.method === "POST") {
          if (previewMode === "fail") {
            return Promise.reject(new Error("offline"));
          }
          return Promise.resolve(Response.json(samplePlan({ salary: 260_000, surplus: 60_000 })));
        }
        return Promise.resolve(Response.json(samplePlan()));
      }),
    );

    const { result } = renderHook(() =>
      useMonthlyPlan({
        onAppStateChanged: () => Promise.resolve(),
        onNotSetUp: () => Promise.resolve(),
      }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));

    // 範囲外入力で即座に surplus = null と欄エラー
    act(() => result.current.setSalary("100000001"));
    expect(result.current.surplus).toBeNull();
    expect(result.current.salaryError).toContain("1 億円以下");

    act(() => result.current.setBoxAmount(1, ""));
    expect(result.current.boxItems[0]?.amountError).toContain("0 円以上");
    expect(result.current.boxItems[0]?.cycleAmount).toBeNull();

    // 正常値へ戻すが通信失敗 → surplus は null、入力値はそのまま残る
    act(() => result.current.setBoxAmount(1, "600"));
    act(() => result.current.setSalary("260000"));
    await waitFor(() => expect(result.current.previewError).not.toBeNull());
    expect(result.current.surplus).toBeNull();
    expect(result.current.salaryText).toBe("260000");

    // 再計算で回復する
    previewMode = "ok";
    act(() => result.current.retryPreview());
    await waitFor(() => expect(result.current.surplus).toBe(60_000));
    expect(result.current.previewError).toBeNull();
  });

  it("保存と 409 BudgetBoxesChanged・未保存破棄確認を扱う", async () => {
    let conflict = true;
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/plan/preview") && init?.method === "POST") {
        return Promise.resolve(Response.json(samplePlan({ salary: 260_000, surplus: 60_000 })));
      }
      if (url.endsWith("/api/plan") && init?.method === "PUT") {
        if (conflict) {
          conflict = false;
          return Promise.resolve(
            Response.json({ error: { type: "BudgetBoxesChanged" } }, { status: 409 }),
          );
        }
        return Promise.resolve(Response.json(samplePlan({ salary: 260_000, surplus: 60_000 })));
      }
      return Promise.resolve(Response.json(samplePlan()));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onAppStateChanged = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { result } = renderHook(() =>
      useMonthlyPlan({ onAppStateChanged, onNotSetUp: () => Promise.resolve() }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));

    act(() => result.current.setSalary("260,000"));
    await waitFor(() => expect(result.current.surplus).toBe(60_000));

    // 未保存の移動確認
    const onExit = vi.fn();
    act(() => result.current.requestExit(onExit));
    expect(result.current.discardConfirmOpen).toBe(true);
    act(() => result.current.cancelDiscard());
    expect(onExit).not.toHaveBeenCalled();

    // 409 競合バナー → 再試行で保存成功
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("予算の枠が古くなっています");
    expect(result.current.bannerReload).toBe(true);

    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    expect(result.current.dirty).toBe(false);
    expect(result.current.savedNotice).toBe("1か月の計画を保存しました");
    expect(onAppStateChanged).toHaveBeenCalledTimes(1);
  });

  it("試算の応答前に保存が 409 で失敗しても試算を捨てず、今の入力の結果または「—」と再計算を出す", async () => {
    const firstPreview = deferred<Response>();
    const secondPreview = deferred<Response>();
    let previewCall = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/plan/preview") && init?.method === "POST") {
          previewCall += 1;
          return previewCall === 1 ? firstPreview.promise : secondPreview.promise;
        }
        if (url.endsWith("/api/plan") && init?.method === "PUT") {
          return Promise.resolve(
            Response.json({ error: { type: "BudgetBoxesChanged" } }, { status: 409 }),
          );
        }
        return Promise.resolve(Response.json(samplePlan()));
      }),
    );

    const { result } = renderHook(() =>
      useMonthlyPlan({
        onAppStateChanged: () => Promise.resolve(),
        onNotSetUp: () => Promise.resolve(),
      }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(result.current.surplus).toBe(50_000);

    // 38,000 → 90,000 に打ち替え、試算の応答前に保存して 409 で失敗する
    act(() => result.current.setBoxAmount(2, "90000"));
    expect(result.current.previewing).toBe(true);
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(result.current.bannerError).toContain("予算の枠が古くなっています");
    expect(result.current.previewing).toBe(true);

    // 進行中の試算が返ると今の入力の結果（-2,000）が反映される
    await act(async () => {
      firstPreview.resolve(
        Response.json(
          samplePlan({
            budgetBoxes: [
              { kind: "weekday", id: 1, name: "昼ごはん", dailyAmount: 600, cycleAmount: 12_000 },
              { kind: "period", id: 2, name: "それ以外", cycleAmount: 90_000 },
            ],
            budgetBoxTotal: 102_000,
            surplus: -2_000,
          }),
        ),
      );
      await Promise.resolve();
    });
    expect(result.current.surplus).toBe(-2_000);
    expect(result.current.previewing).toBe(false);

    // 試算が失敗した場合は「—」（null）になり再計算できる
    act(() => result.current.setBoxAmount(2, "95000"));
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    await act(async () => {
      secondPreview.reject(new Error("offline"));
      await Promise.resolve();
    });
    expect(result.current.surplus).toBeNull();
    expect(result.current.previewError).not.toBeNull();
  });

  it("試算の応答前に保存が成功した場合、後から返った古い試算応答で上書きしない", async () => {
    const slowPreview = deferred<Response>();

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/plan/preview") && init?.method === "POST") {
          return slowPreview.promise;
        }
        if (url.endsWith("/api/plan") && init?.method === "PUT") {
          return Promise.resolve(
            Response.json(
              samplePlan({
                budgetBoxes: [
                  {
                    kind: "weekday",
                    id: 1,
                    name: "昼ごはん",
                    dailyAmount: 600,
                    cycleAmount: 12_000,
                  },
                  { kind: "period", id: 2, name: "それ以外", cycleAmount: 90_000 },
                ],
                budgetBoxTotal: 102_000,
                surplus: -2_000,
              }),
            ),
          );
        }
        return Promise.resolve(Response.json(samplePlan()));
      }),
    );

    const { result } = renderHook(() =>
      useMonthlyPlan({
        onAppStateChanged: () => Promise.resolve(),
        onNotSetUp: () => Promise.resolve(),
      }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));

    act(() => result.current.setBoxAmount(2, "90000"));
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    expect(result.current.surplus).toBe(-2_000);
    expect(result.current.previewing).toBe(false);

    // 保存成功後に遅れて返った試算は無視される
    await act(async () => {
      slowPreview.resolve(Response.json(samplePlan({ surplus: 99_999 })));
      await Promise.resolve();
    });
    expect(result.current.surplus).toBe(-2_000);
  });
});
