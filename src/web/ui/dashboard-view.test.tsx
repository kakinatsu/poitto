import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardView } from "./dashboard-view";

afterEach(cleanup);

const baseProps = {
  cycleStartedOn: "2026-11-25",
  settlementTargetDate: "2026-12-28",
  spendableRemaining: 42_000,
  pace: { kind: "on_track" as const, daysLeft: 18, perDay: 2333 },
  debitBalance: 45_000,
  external: { label: "Suica", total: 3000 },
  categoryLimits: [{ id: 1, name: "食費", limit: 30_000, remaining: 18_000, over: false }],
  dailyCap: { amount: 1500, todayRemaining: 800, weekRemaining: 5000 },
  recorded: null,
  onDismissRecorded: vi.fn(),
  onNavigateTab: vi.fn(),
  onOpenQuickRecord: vi.fn(),
  onOpenSettlement: vi.fn(),
  quickRecordSheet: null,
};

describe("DashboardView（ui-design §6.2 ホーム 3 層）", () => {
  it("3 層（実質あと使える額・1 日上限と個別枠・デビット理論残高と外部利用累計）を描画する", () => {
    render(<DashboardView {...baseProps} />);

    expect(screen.getByRole("heading", { name: "ホーム" })).toBeDefined();
    expect(screen.getByText("11/25〜")).toBeDefined();
    expect(screen.getByText("42,000円")).toBeDefined();
    expect(screen.getByText("12/28（あと 18 日）")).toBeDefined();
    expect(screen.getByText("2,333円")).toBeDefined();
    expect(screen.getByText("1 日上限 1,500円")).toBeDefined();
    expect(screen.getByText("800円")).toBeDefined();
    expect(screen.getByText("5,000円")).toBeDefined();
    expect(screen.getByText("食費")).toBeDefined();
    expect(
      screen.getByRole("progressbar", { name: "食費の枠の消化割合" }).getAttribute("value"),
    ).toBe("40");
    expect(screen.getByText("45,000円")).toBeDefined();
    expect(screen.getByText("Suica 利用累計")).toBeDefined();
    expect(screen.getByText("3,000円")).toBeDefined();
  });

  it("settlement_due 時に警告バナー・精算へボタン・ボトムナビ通知を表示する", () => {
    const onOpenSettlement = vi.fn();
    render(
      <DashboardView
        {...baseProps}
        pace={{ kind: "settlement_due", perDay: 1200 }}
        onOpenSettlement={onOpenSettlement}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain("精算時期です（目安 12/28）");
    expect(screen.getByText("本日使える目安")).toBeDefined();
    expect(screen.getByRole("button", { name: /^精算（確認が必要）/ })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "精算へ →" }));
    expect(onOpenSettlement).toHaveBeenCalledOnce();
  });

  it("負数・枠超過・50 文字カテゴリ名・1 億円で適切なバッジとマイナス表示を出す", () => {
    const longName = "あ".repeat(50);
    render(
      <DashboardView
        {...baseProps}
        spendableRemaining={-100_000_000}
        debitBalance={-5000}
        dailyCap={{ amount: 1000, todayRemaining: -200, weekRemaining: -1000 }}
        categoryLimits={[{ id: 1, name: longName, limit: 10_000, remaining: -1500, over: true }]}
      />,
    );

    expect(screen.getByText("予算超過")).toBeDefined();
    expect(screen.getByText("-100,000,000円")).toBeDefined();
    expect(screen.getByText("枠超過")).toBeDefined();
    expect(screen.getByText("マイナス")).toBeDefined();
    expect(screen.getAllByText("上限超過")).toHaveLength(2);
    expect(screen.getByText(longName)).toBeDefined();
    expect(screen.getByRole("progressbar").getAttribute("value")).toBe("100");
  });

  it("1 日上限と個別枠が両方空なら第 2 層を省略し、記録完了トーストを表示する", () => {
    const onDismiss = vi.fn();
    render(
      <DashboardView
        {...baseProps}
        dailyCap={null}
        categoryLimits={[]}
        recorded={{ amount: 1200, categoryName: "食費" }}
        onDismissRecorded={onDismiss}
      />,
    );

    expect(screen.queryByText("今日の残り")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("1,200円（食費）を記録しました");

    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
