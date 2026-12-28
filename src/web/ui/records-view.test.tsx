import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordDay } from "./records-view";

afterEach(cleanup);

describe("RecordDay（ui-design §6.4 明細行の表示部品）", () => {
  it("カテゴリ名・SC バッジ・メモ・金額・ポイントを表示し、0 ポイント時は隠してタップを通知する", () => {
    const onFirst = vi.fn();
    const onSecond = vi.fn();
    render(
      <RecordDay
        date="2026-12-10"
        rows={[
          {
            id: 1,
            amount: 1_000,
            pointsUsed: 200,
            memo: "コーヒー豆",
            label: "食費",
            shortcut: false,
            fromSavings: false,
            onClick: onFirst,
          },
          {
            id: 2,
            amount: 0,
            pointsUsed: 1_200,
            memo: null,
            label: "日用品",
            shortcut: true,
            fromSavings: false,
            onClick: onSecond,
          },
          {
            id: 3,
            amount: 100_000_000,
            pointsUsed: 0,
            memo: "あ".repeat(200),
            label: "い".repeat(50),
            shortcut: false,
            fromSavings: true,
            onClick: vi.fn(),
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "12月10日(木)" })).toBeDefined();
    expect(screen.getByText("1,000円")).toBeDefined();
    expect(screen.getByText("ポイント 200")).toBeDefined();
    expect(screen.getByText("コーヒー豆")).toBeDefined();

    expect(screen.getByText("0円")).toBeDefined();
    expect(screen.getByText("ポイント 1,200")).toBeDefined();
    expect(screen.getByText("SC")).toBeDefined();
    expect(screen.getAllByText("貯金から")).toHaveLength(1);

    expect(screen.getByText("100,000,000円")).toBeDefined();
    expect(screen.getByText("い".repeat(50))).toBeDefined();
    expect(screen.getByText("あ".repeat(200))).toBeDefined();
    expect(screen.queryByText("ポイント 0")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /食費/ }));
    expect(onFirst).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: /日用品/ }));
    expect(onSecond).toHaveBeenCalledOnce();
  });
});
