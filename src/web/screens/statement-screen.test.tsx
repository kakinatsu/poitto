import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StatementScreen } from "./statement-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const settlement = {
  id: 1,
  cycleId: 2,
  startedAt: "2026-11-27T03:00:00.000Z",
  completedAt: "2026-11-27T03:00:00.000Z",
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
};

describe("StatementScreen（明細出力の結合確認）", () => {
  it("今のサイクルの明細を出し、過去のサイクルに切り替えてコピーし、戻るで明細一覧へ移る", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input) => {
        const url = new URL(requestUrl(input), "http://localhost");
        if (url.pathname === "/api/statement") {
          const cycleId = url.searchParams.get("cycleId");
          return Promise.resolve(
            Response.json({
              markdown:
                cycleId === "2"
                  ? "# 11月分\n\n- 記録漏れ：1,000円"
                  : "# 今のサイクル\n\n- 食費 1,200円（元の金額 1,400円・ポイント 200）",
            }),
          );
        }
        return Promise.resolve(Response.json({ settlements: [settlement], fromSavingsTotal: 0 }));
      }),
    );
    const writeClipboard = vi.fn((_text: string) => Promise.resolve());
    const onNavigate = vi.fn();
    render(
      <StatementScreen
        currentCycleId={3}
        currentCycleStartedOn="2026-11-25"
        onNavigate={onNavigate}
        onNotSetUp={() => Promise.resolve()}
        writeClipboard={writeClipboard}
      />,
    );
    expect(await screen.findByText(/元の金額 1,400円・ポイント 200/)).toBeDefined();

    fireEvent.change(screen.getByLabelText("出力するサイクル"), { target: { value: "2" } });
    expect(await screen.findByText(/記録漏れ：1,000円/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "テキストをコピー" }));
    expect(await screen.findByText("明細をコピーしました。")).toBeDefined();
    expect(writeClipboard).toHaveBeenCalledWith("# 11月分\n\n- 記録漏れ：1,000円");

    fireEvent.click(screen.getByRole("button", { name: "明細" }));
    expect(onNavigate).toHaveBeenCalledWith("/records");
  });

  it("精算の履歴を読めなければ、再読み込みを促す", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => Promise.reject(new Error("offline"))),
    );
    render(
      <StatementScreen
        currentCycleId={3}
        currentCycleStartedOn="2026-11-25"
        onNavigate={() => {}}
        onNotSetUp={() => Promise.resolve()}
      />,
    );
    expect(await screen.findByText(/サーバーとやりとりできませんでした/)).toBeDefined();
    expect(screen.getByRole("button", { name: "もう一度読み込む" })).toBeDefined();
  });
});
