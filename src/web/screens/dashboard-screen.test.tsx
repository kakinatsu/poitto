import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DashboardScreen } from "./dashboard-screen";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});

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
  external: { label: "交通系", total: 0 },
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

it("記録ボタンから金額を登録し、成功後だけシートを閉じてホームを読み直す", async () => {
  const fetchExpense = vi.fn(() =>
    Promise.resolve(
      Response.json({
        id: 1,
        amount: 1200,
        categoryId: 1,
        paymentKind: "debit",
        occurredOn: dashboard.today,
        memo: null,
        source: "web",
      }),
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
  fireEvent.click(screen.getByRole("button", { name: "＋ 記録" }));
  fireEvent.change(screen.getByRole("textbox", { name: /金額/ }), { target: { value: "0" } });
  fireEvent.click(screen.getByRole("button", { name: "記録する" }));
  expect(await screen.findByRole("alert")).toBeDefined();
  expect(fetchExpense).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox", { name: /金額/ }), { target: { value: "1200" } });
  fireEvent.click(screen.getByRole("button", { name: "記録する" }));
  expect((await screen.findByRole("status")).textContent).toContain("1,200円（食費）");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(refresh).toHaveBeenCalledOnce();
});

it("カテゴリが空なら記録シートから登録画面へ案内する", () => {
  const open = vi.fn();
  render(
    <DashboardScreen
      dashboard={dashboard}
      categories={[]}
      onRecorded={async () => {}}
      onOpenCategorySetup={open}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "＋ 記録" }));
  fireEvent.click(screen.getByRole("button", { name: "カテゴリを登録する" }));
  expect(open).toHaveBeenCalledOnce();
});
