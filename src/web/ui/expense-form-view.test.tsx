import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExpenseFormView } from "./expense-form-view";

afterEach(cleanup);

const baseProps = {
  amountText: "",
  categories: [
    { id: 1, name: "食費" },
    { id: 2, name: "日用品" },
  ],
  categoryId: 1,
  paymentKind: "debit" as const,
  externalLabel: "Suica",
  memo: "",
  error: null,
  recorded: null,
  submitting: false,
  onAmount: vi.fn(),
  onCategory: vi.fn(),
  onPaymentKind: vi.fn(),
  onMemo: vi.fn(),
  onSubmit: vi.fn(),
};

describe("ExpenseFormView（ui のテスト例）", () => {
  it("金額の入力・カテゴリの切り替え・送信でコールバックを呼ぶ", () => {
    const onAmount = vi.fn();
    const onCategory = vi.fn();
    const onSubmit = vi.fn();

    render(
      <ExpenseFormView
        {...baseProps}
        onAmount={onAmount}
        onCategory={onCategory}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.change(screen.getByRole("textbox", { name: /金額/ }), {
      target: { value: "1200" },
    });
    expect(onAmount).toHaveBeenCalledWith("1200");

    fireEvent.click(screen.getByRole("button", { name: "日用品" }));
    expect(onCategory).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByRole("button", { name: "記録する" }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("error・recorded・submitting の props に応じて状態表示と無効化を切り替える", () => {
    render(
      <ExpenseFormView
        {...baseProps}
        error="入力エラーです"
        recorded={{ amount: 1200, categoryName: "食費" }}
        submitting={true}
      />,
    );

    expect(screen.getByRole("alert").textContent).toBe("入力エラーです");
    expect(screen.getByRole("status").textContent).toBe("1,200円（食費）を記録しました。");

    const submitButton = screen.getByRole("button", { name: "記録しています…" });
    expect(submitButton.hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("textbox", { name: /金額/ }).matches(":disabled")).toBe(true);
  });
});
