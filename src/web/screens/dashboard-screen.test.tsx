import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardScreen } from "./dashboard-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const dashboard = {
  today: "2026-12-10",
  cycleStartedOn: "2026-11-25",
  settlementTargetDate: "2026-12-25",
  spendableRemaining: 20000,
  debitTheoreticalBalance: 20000,
  external: { label: "Suica", total: 0 },
  categoryRemaining: [],
  dailyCap: null,
  pace: { kind: "on_track" as const, daysLeft: 15, perDay: 1333 },
};

const food = {
  id: 1,
  name: "食費",
  defaultPaymentKind: "debit" as const,
  cycleLimit: null,
  countsTowardDailyCap: true,
  archived: false,
};

describe("DashboardScreen（screens のテスト例）", () => {
  it("不正な入力では API を呼ばずエラーを出し、有効な入力の登録後は完了表示を出してホームを読み直す", async () => {
    const fetchExpense = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json(
          {
            id: 1,
            occurredOn: dashboard.today,
            amount: 1200,
            categoryId: 1,
            paymentKind: "debit",
            memo: null,
            source: "web",
          },
          { status: 201 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchExpense);
    const refresh = vi.fn(async () => {});

    render(
      <DashboardScreen
        dashboard={dashboard}
        categories={[food]}
        onRecorded={refresh}
        onOpenCategorySetup={() => {}}
      />,
    );

    fireEvent.change(screen.getByRole("textbox", { name: /金額/ }), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "記録する" }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(fetchExpense).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox", { name: /金額/ }), {
      target: { value: "1200" },
    });
    fireEvent.click(screen.getByRole("button", { name: "記録する" }));
    expect((await screen.findByRole("status")).textContent).toContain("1,200円（食費）");
    expect(fetchExpense).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("カテゴリが空なら登録画面への案内を出す", () => {
    const open = vi.fn();
    render(
      <DashboardScreen
        dashboard={dashboard}
        categories={[]}
        onRecorded={async () => {}}
        onOpenCategorySetup={open}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "カテゴリを登録する" }));
    expect(open).toHaveBeenCalledOnce();
  });
});
