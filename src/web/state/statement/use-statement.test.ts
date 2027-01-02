import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CompletedSettlement } from "../../../contract/settlement";
import { useStatement } from "./use-statement";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const settlement = (id: number, cycleId: number, completedAt: string): CompletedSettlement => ({
  id,
  cycleId,
  startedAt: completedAt,
  completedAt,
  payMonth: { year: 2026, month: 11 },
  input: {
    salary: 250_000,
    extraIncome: 0,
    extraIncomeMemo: null,
    costLines: [],
    balances: { main: 0, debit: 0, suica: 0, paypay: 0, cash: 0, cards: [] },
    nextVariableBudget: 0,
  },
  result: {
    netBalance: 0,
    unreflectedCostTotal: 0,
    chargedCostTotal: 0,
    previousOutflow: 0,
    expectedNetBalance: 0,
    unrecordedAmount: 0,
    fromSavingsTotal: 0,
    flowSweep: 0,
    mainRequired: 0,
    totalSweep: 0,
    debitRefill: 0,
    mainRemaining: 0,
    sweepReduction: 0,
    savingsNet: 0,
    allocation: { kind: "surplus", extraRepayment: 0, savings: 0 },
  },
  budgetLeftover: {
    boxes: [
      { budgetBoxId: 1, name: "昼ごはん", leftover: 2_200 },
      { budgetBoxId: 2, name: "それ以外", leftover: 3_500 },
    ],
    unrecorded: -1_200,
    total: 4_500,
  },
  transfers: [],
});

const stubApi = ({
  settlements = () => Response.json({ settlements: [], fromSavingsTotal: 0 }),
  statement = (cycleId: string) => Response.json({ markdown: `# サイクル ${cycleId}` }),
}: {
  readonly settlements?: () => Response;
  readonly statement?: (cycleId: string) => Response;
} = {}) => {
  const fetchMock = vi.fn<typeof fetch>((input) => {
    const url = new URL(requestUrl(input), "http://localhost");
    if (url.pathname === "/api/statement") {
      return Promise.resolve(statement(url.searchParams.get("cycleId") ?? ""));
    }
    return Promise.resolve(settlements());
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

const render = (writeClipboard = vi.fn((_text: string) => Promise.resolve())) => {
  const onNotSetUp = vi.fn(() => Promise.resolve());
  const hook = renderHook(() =>
    useStatement({
      currentCycleId: 3,
      currentCycleStartedOn: "2026-11-25",
      onNotSetUp,
      writeClipboard,
    }),
  );
  return { ...hook, onNotSetUp, writeClipboard };
};

describe("useStatement（明細出力の状態管理）", () => {
  it("今のサイクルと精算済みのサイクルを選択肢にし、今のサイクルの明細を最初に出す", async () => {
    stubApi({
      settlements: () =>
        Response.json({
          settlements: [
            settlement(2, 2, "2026-11-27T00:00:00.000Z"),
            settlement(1, 1, "2026-10-27T00:00:00.000Z"),
          ],
          fromSavingsTotal: 0,
        }),
    });
    const { result } = render();
    await waitFor(() => expect(result.current.markdown).toBe("# サイクル 3"));
    expect(result.current.options).toEqual([
      { kind: "current", cycleId: 3, startedOn: "2026-11-25" },
      {
        kind: "settled",
        cycleId: 2,
        payMonth: { year: 2026, month: 11 },
        completedAt: "2026-11-27T00:00:00.000Z",
      },
      {
        kind: "settled",
        cycleId: 1,
        payMonth: { year: 2026, month: 11 },
        completedAt: "2026-10-27T00:00:00.000Z",
      },
    ]);
    expect(result.current.selectedCycleId).toBe(3);

    act(() => result.current.select(1));
    expect(result.current.fetching).toBe(true);
    expect(result.current.markdown).toBeNull();
    await waitFor(() => expect(result.current.markdown).toBe("# サイクル 1"));
    expect(result.current.selectedCycleId).toBe(1);
  });

  it("同じサイクルを選び直しても、読み直さない", async () => {
    const fetchMock = stubApi();
    const { result } = render();
    await waitFor(() => expect(result.current.markdown).not.toBeNull());
    const count = fetchMock.mock.calls.length;
    act(() => result.current.select(3));
    expect(fetchMock.mock.calls.length).toBe(count);
  });

  it("コピーに成功したら知らせ、失敗したら手動でコピーするよう案内する", async () => {
    stubApi();
    const writeClipboard = vi
      .fn((_text: string) => Promise.resolve())
      .mockRejectedValueOnce(new Error("NotAllowedError"));
    const { result } = render(writeClipboard);
    await waitFor(() => expect(result.current.markdown).not.toBeNull());

    act(() => result.current.copy());
    await waitFor(() => expect(result.current.copyError).toMatch(/コピーできませんでした/));
    expect(result.current.copyNotice).toBeNull();

    act(() => result.current.copy());
    await waitFor(() => expect(result.current.copyNotice).toBe("明細をコピーしました。"));
    expect(result.current.copyError).toBeNull();
    expect(writeClipboard).toHaveBeenLastCalledWith("# サイクル 3");
    act(() => result.current.dismissCopyNotice());
    expect(result.current.copyNotice).toBeNull();
  });

  it("サイクルが見つからなければバナーを出し、もう一度読み込める", async () => {
    const missing = vi.fn(() => true);
    stubApi({
      statement: (cycleId) =>
        missing()
          ? Response.json({ error: { type: "NotFound", resource: "cycle" } }, { status: 404 })
          : Response.json({ markdown: `# サイクル ${cycleId}` }),
    });
    const { result } = render();
    await waitFor(() => expect(result.current.bannerError).toMatch(/見つかりません/));
    expect(result.current.markdown).toBeNull();
    expect(result.current.fetching).toBe(false);

    missing.mockReturnValue(false);
    act(() => result.current.retryStatement());
    await waitFor(() => expect(result.current.markdown).toBe("# サイクル 3"));
    expect(result.current.bannerError).toBeNull();
  });

  it("明細の取得で 500 なら回復画面にし、NotSetUp ならセットアップへ移る", async () => {
    let type = "InternalError";
    stubApi({
      statement: () =>
        Response.json({ error: { type } }, { status: type === "NotSetUp" ? 409 : 500 }),
    });
    const { result, onNotSetUp } = render();
    await waitFor(() => expect(result.current.unavailableOverlay).toMatch(/サーバーで問題/));

    type = "NotSetUp";
    act(() => result.current.reload());
    await waitFor(() => expect(onNotSetUp).toHaveBeenCalledTimes(1));
  });

  it("精算の履歴を読めなければ読み込み失敗にし、NotSetUp ならセットアップへ移る", async () => {
    const notSetUp = vi.fn(() => false);
    stubApi({
      settlements: () =>
        notSetUp()
          ? Response.json({ error: { type: "NotSetUp" } }, { status: 409 })
          : Response.json({ error: { type: "InternalError" } }, { status: 500 }),
    });
    const { result, onNotSetUp } = render();
    await waitFor(() => expect(result.current.phase).toBe("unavailable"));
    expect(result.current.loadError).toMatch(/サーバーで問題/);

    notSetUp.mockReturnValue(true);
    act(() => result.current.reload());
    await waitFor(() => expect(onNotSetUp).toHaveBeenCalledTimes(1));
  });
});
