import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CategorySetupView } from "./category-setup-view";

afterEach(cleanup);

const longBoxName = "とても長い予算の枠の名前".padEnd(50, "あ");

const baseProps = () => ({
  rows: [
    { name: "食費", budgetBoxId: 2, selected: true },
    { name: "あ".repeat(50), budgetBoxId: 1, selected: false },
  ],
  budgetBoxes: [
    { id: 1, name: "昼ごはん" },
    { id: 2, name: longBoxName },
  ],
  alreadyRegisteredCount: 0,
  newName: "",
  addError: null,
  bannerError: null,
  bannerReload: false,
  submitting: false,
  onToggle: vi.fn(),
  onBudgetBox: vi.fn(),
  onNewName: vi.fn(),
  onAdd: vi.fn(),
  onSubmit: vi.fn(),
  onSkip: vi.fn(),
  onOpenCategorySettings: vi.fn(),
  onReload: vi.fn(),
});

describe("CategorySetupView（初期カテゴリ登録の表示部品）", () => {
  it("50 文字のカテゴリ名・枠名や再読込バナーを描画し、各操作を通知する", () => {
    const props = baseProps();
    render(
      <CategorySetupView
        {...props}
        addError="名前が不正です"
        bannerError="一覧が古くなっています"
        bannerReload={true}
      />,
    );

    expect(screen.getByRole("heading", { name: "支出のカテゴリを選んでください" })).toBeDefined();
    expect(screen.getByText("導入 2 / 3")).toBeDefined();
    expect(screen.getByText("あ".repeat(50))).toBeDefined();
    const lunchButtons = screen.getAllByRole("button", { name: "昼ごはん" });
    expect(lunchButtons).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: longBoxName })).toHaveLength(2);

    if (lunchButtons[0] !== undefined) {
      fireEvent.click(lunchButtons[0]);
    }
    expect(props.onBudgetBox).toHaveBeenCalledWith(0, 1);

    fireEvent.click(screen.getByRole("button", { name: "最新の状態を読み込む" }));
    expect(props.onReload).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "あとで登録する" }));
    expect(props.onSkip).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "登録して次へ" }));
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
  });

  it("すでにカテゴリが登録済みのときは案内とカテゴリ管理への導線を出す", () => {
    const props = baseProps();
    render(<CategorySetupView {...props} alreadyRegisteredCount={3} />);

    expect(screen.getByText(/現在 3 件のカテゴリが登録されています/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "定期支出の登録へ進む" }));
    expect(props.onSkip).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "カテゴリ管理を開く" }));
    expect(props.onOpenCategorySettings).toHaveBeenCalledTimes(1);
  });
});
