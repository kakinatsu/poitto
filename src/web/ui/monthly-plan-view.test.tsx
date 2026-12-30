import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MonthlyPlanView } from "./monthly-plan-view";

afterEach(cleanup);

const baseProps = () => ({
  salaryText: "250000",
  salaryError: null,
  boxItems: [
    {
      id: 1,
      kind: "weekday" as const,
      name: "昼ごはん",
      amountText: "600",
      amountError: null,
      cycleAmount: 12_000,
    },
    {
      id: 2,
      kind: "period" as const,
      name: "それ以外",
      amountText: "38000",
      amountError: null,
      cycleAmount: 38_000,
    },
  ],
  recurringCosts: {
    total: 150_000,
    includedCount: 8,
    unestimatedVariables: [{ id: 3, name: "ガス代" }],
    occasional: [{ id: 4, name: "水道代", referenceAmount: 8_000 }],
  },
  period: { start: "2027-01-28", end: "2027-02-27", weekdays: 20 },
  previousActual: {
    startedOn: "2026-11-28",
    completedOn: "2026-12-28",
    salary: 248_000,
    recurringCostTotal: 151_200,
    variableTotal: 47_200,
  },
  surplus: 50_000,
  previewing: false,
  previewError: null,
  dirty: false,
  saving: false,
  hasInputError: false,
  bannerError: null,
  bannerReload: false,
  savedNotice: null,
  discardConfirmOpen: false,
  onRequestBack: vi.fn(),
  onOpenRecurringCosts: vi.fn(),
  onOpenBudgetBoxes: vi.fn(),
  onReload: vi.fn(),
  onRetryPreview: vi.fn(),
  onDismissSavedNotice: vi.fn(),
  onChangeSalary: vi.fn(),
  onChangeBoxAmount: vi.fn(),
  onSave: vi.fn(),
  onConfirmDiscard: vi.fn(),
  onCancelDiscard: vi.fn(),
});

describe("MonthlyPlanView（1か月の計画の表示部品）", () => {
  it("余る額・内訳・目安額なし・不定期・前回実績を描画し、定期支出と枠の名前への入口を持つ", () => {
    const props = baseProps();
    render(<MonthlyPlanView {...props} />);

    expect(screen.getByText("予算どおりなら余る額")).toBeDefined();
    expect(screen.getByText("50,000円")).toBeDefined();
    expect(screen.getByText("8 件")).toBeDefined();
    expect(screen.getByText("150,000円")).toBeDefined();
    expect(screen.getByText("目安額なし：ガス代")).toBeDefined();
    expect(screen.getByText("不定期（発生した月だけ）：水道代 8,000円")).toBeDefined();
    expect(screen.getByText("× 平日 20日 ＝ 12,000円")).toBeDefined();
    expect(screen.getByText("前回の実績 248,000円")).toBeDefined();
    expect(screen.getByText("前回の実績 151,200円")).toBeDefined();
    expect(screen.getByText("昼ごはん＋それ以外の前回の実績")).toBeDefined();
    expect(screen.getByText("47,200円")).toBeDefined();
    expect(screen.getByText("前回の実績は 11/28〜12/28 の精算")).toBeDefined();
    expect(screen.getByText("予算の変更は次回の精算から")).toBeDefined();
    expect(screen.getByText("平日は 1/28〜2/27 で数えています")).toBeDefined();

    // 余る額の帯は main の外（上端固定領域）に置かれている
    const main = screen.getByRole("main");
    const surplusBar = screen.getByTestId("plan-surplus-bar");
    expect(main.contains(surplusBar)).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /定期支出/ }));
    expect(props.onOpenRecurringCosts).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /枠の名前を変える/ }));
    expect(props.onOpenBudgetBoxes).toHaveBeenCalledTimes(1);
  });

  it("マイナスは絶対値を超過の色で示し、null は「—」と再計算ボタンを出せる。実績なしなら実績行を出さない", () => {
    const props = baseProps();
    const { rerender } = render(
      <MonthlyPlanView {...props} surplus={-2_000} previousActual={null} />,
    );

    expect(screen.getByText("予算どおりだと足りない額")).toBeDefined();
    const deficit = screen.getByText("2,000円");
    expect(deficit.className).toContain("text-danger");
    expect(screen.queryByText(/前回の実績/)).toBeNull();

    rerender(
      <MonthlyPlanView
        {...props}
        surplus={null}
        previewError="通信できませんでした"
        previousActual={null}
      />,
    );
    expect(screen.getByText("—")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "再計算" }));
    expect(props.onRetryPreview).toHaveBeenCalledTimes(1);
  });
});
