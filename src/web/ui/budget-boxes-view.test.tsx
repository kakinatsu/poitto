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
      nameError: null,
    },
    {
      id: 2,
      kind: "period" as const,
      originalName: "それ以外",
      name: "それ以外",
      nameError: null,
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
  onSave: vi.fn(),
  onConfirmDiscard: vi.fn(),
  onCancelDiscard: vi.fn(),
});

describe("BudgetBoxesView（予算の枠の表示部品）", () => {
  it("平日型・期間型の名前のみ編集でき、金額入力欄や追加・削除ボタンを持たず、計画へ戻れる", () => {
    const props = baseProps();
    render(<BudgetBoxesView {...props} savedNotice="予算の枠を保存しました" />);

    expect(screen.getByRole("heading", { name: "あ".repeat(50) })).toBeDefined();
    expect(screen.getByText("平日型")).toBeDefined();
    expect(screen.getByText("期間型")).toBeDefined();
    expect(screen.queryByLabelText("1 日の目安額")).toBeNull();
    expect(screen.queryByLabelText("1 サイクルあたりの額")).toBeNull();
    expect(screen.getByText(/枠の額は「1か月の計画」画面で変えられます/)).toBeDefined();
    expect(screen.queryByRole("button", { name: /追加/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /削除/ })).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("予算の枠を保存しました");

    const nameInputs = screen.getAllByRole("textbox", { name: "枠の名前" });
    const first = nameInputs[0];
    if (first === undefined) {
      throw new Error("first name input not found");
    }
    fireEvent.change(first, { target: { value: "ランチ" } });
    expect(props.onChangeName).toHaveBeenCalledWith(1, "ランチ");

    fireEvent.click(screen.getByRole("button", { name: "計画" }));
    expect(props.onRequestBack).toHaveBeenCalledTimes(1);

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
