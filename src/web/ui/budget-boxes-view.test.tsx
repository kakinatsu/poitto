import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BudgetBoxesView } from "./budget-boxes-view";

afterEach(cleanup);

const baseProps = () => ({
  items: [
    {
      id: 1,
      kind: "weekday" as const,
      originalName: "あ".repeat(50),
      name: "あ".repeat(50),
      amountText: "600",
      nameError: null,
      amountError: null,
    },
    {
      id: 2,
      kind: "period" as const,
      originalName: "それ以外",
      name: "それ以外",
      amountText: "100000000",
      nameError: null,
      amountError: null,
    },
  ],
  dirty: true,
  saving: false,
  bannerError: null,
  bannerReload: false,
  savedNotice: null,
  discardConfirmOpen: false,
  onRequestBack: vi.fn(),
  onReload: vi.fn(),
  onDismissSavedNotice: vi.fn(),
  onChangeName: vi.fn(),
  onChangeAmountText: vi.fn(),
  onSave: vi.fn(),
  onConfirmDiscard: vi.fn(),
  onCancelDiscard: vi.fn(),
});

describe("BudgetBoxesView（予算の枠の表示部品）", () => {
  it("平日型・期間型のラベル分け、50 文字名、次回精算適用の注記を描画し、追加・削除ボタンを持たない", () => {
    const props = baseProps();
    render(<BudgetBoxesView {...props} savedNotice="予算の枠を保存しました" />);

    expect(screen.getByRole("heading", { name: "あ".repeat(50) })).toBeDefined();
    expect(screen.getByText("平日型")).toBeDefined();
    expect(screen.getByText("期間型")).toBeDefined();
    expect(screen.getByLabelText("1 日の目安額")).toBeDefined();
    expect(screen.getByLabelText("1 サイクルあたりの額")).toBeDefined();
    expect(screen.getByText(/額の変更は、次回の精算から適用されます/)).toBeDefined();
    expect(screen.queryByRole("button", { name: /追加/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /削除/ })).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("予算の枠を保存しました");

    fireEvent.change(screen.getByLabelText("1 日の目安額"), { target: { value: "800" } });
    expect(props.onChangeAmountText).toHaveBeenCalledWith(1, "800");

    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    expect(props.onSave).toHaveBeenCalledTimes(1);
  });

  it("再読み込みバナーと未保存確認ダイアログ、空状態を描画できる", () => {
    const props = baseProps();
    render(
      <BudgetBoxesView
        {...props}
        items={[]}
        bannerError="予算の枠が古くなっています。ページを再読み込みしてください。"
        bannerReload={true}
        discardConfirmOpen={true}
      />,
    );

    expect(screen.getByText("予算の枠がありません")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(props.onReload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog", { name: "未保存の変更があります" })).toBeDefined();
  });
});
