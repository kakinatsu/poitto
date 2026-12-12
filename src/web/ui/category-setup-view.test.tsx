import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CategorySetupView } from "./category-setup-view";

afterEach(cleanup);

const baseProps = () => ({
  rows: [
    { name: "食費", paymentKind: "debit" as const, selected: true },
    { name: "あ".repeat(50), paymentKind: "external" as const, selected: false },
  ],
  externalLabel: "とても長い外部払い手段名".padEnd(50, "あ"),
  alreadyRegisteredCount: 0,
  newName: "",
  addError: null,
  bannerError: null,
  bannerReload: false,
  submitting: false,
  onToggle: vi.fn(),
  onPaymentKind: vi.fn(),
  onNewName: vi.fn(),
  onAdd: vi.fn(),
  onSubmit: vi.fn(),
  onSkip: vi.fn(),
  onOpenCategorySettings: vi.fn(),
  onReload: vi.fn(),
});

describe("CategorySetupView（初期カテゴリ登録の表示部品）", () => {
  it("50 文字のカテゴリ名・外部払い名や再読込バナーを描画し、各操作を通知する", () => {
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
    expect(screen.getAllByRole("button", { name: props.externalLabel })).toHaveLength(2);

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
