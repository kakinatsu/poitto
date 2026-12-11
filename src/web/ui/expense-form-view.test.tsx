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
  occurredOn: "2026-12-10",
  today: "2026-12-10",
  cycleStartedOn: "2026-11-25",
  memo: "",
  amountError: null,
  occurredOnError: null,
  memoError: null,
  bannerError: null,
  submitting: false,
  onAmount: vi.fn(),
  onCategory: vi.fn(),
  onPaymentKind: vi.fn(),
  onOccurredOn: vi.fn(),
  onMemo: vi.fn(),
  onOpenCategorySetup: vi.fn(),
  onSubmit: vi.fn(),
};

describe("ExpenseFormView（ui-design §6.3 クイック記録シート）", () => {
  it("金額・カテゴリ・送信と、1 行折りたたみ詳細の展開・編集でコールバックを呼ぶ", () => {
    const onAmount = vi.fn();
    const onCategory = vi.fn();
    const onPaymentKind = vi.fn();
    const onOccurredOn = vi.fn();
    const onMemo = vi.fn();
    const onSubmit = vi.fn();

    render(
      <ExpenseFormView
        {...baseProps}
        onAmount={onAmount}
        onCategory={onCategory}
        onPaymentKind={onPaymentKind}
        onOccurredOn={onOccurredOn}
        onMemo={onMemo}
        onSubmit={onSubmit}
      />,
    );

    const summaryButton = screen.getByRole("button", { name: /デビット ・ 今日 ・ メモなし/ });
    expect(summaryButton.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByLabelText("発生日")).toBeNull();

    fireEvent.change(screen.getByRole("textbox", { name: "金額" }), {
      target: { value: "1200" },
    });
    expect(onAmount).toHaveBeenCalledWith("1200");

    fireEvent.click(screen.getByRole("button", { name: "日用品" }));
    expect(onCategory).toHaveBeenCalledWith(2);

    fireEvent.click(summaryButton);
    expect(summaryButton.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Suica" }));
    expect(onPaymentKind).toHaveBeenCalledWith("external");

    fireEvent.change(screen.getByLabelText("発生日"), { target: { value: "2026-12-09" } });
    expect(onOccurredOn).toHaveBeenCalledWith("2026-12-09");

    fireEvent.change(screen.getByRole("textbox", { name: "メモ（任意）" }), {
      target: { value: "スーパー" },
    });
    expect(onMemo).toHaveBeenCalledWith("スーパー");

    fireEvent.click(screen.getByRole("button", { name: "記録する" }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("途中補充タブでは準備中案内を表示し、「支出に戻る」で戻れる", () => {
    render(<ExpenseFormView {...baseProps} />);

    fireEvent.click(screen.getByRole("button", { name: "途中補充" }));
    expect(screen.getByText("途中補充の記録は準備中です")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "支出に戻る" }));
    expect(screen.getByRole("textbox", { name: "金額" })).toBeDefined();
  });

  it("カテゴリ 0 件時は先にカテゴリを登録するボタンのみ出す", () => {
    const onOpenCategorySetup = vi.fn();
    render(
      <ExpenseFormView
        {...baseProps}
        categories={[]}
        categoryId={null}
        onOpenCategorySetup={onOpenCategorySetup}
      />,
    );

    expect(screen.queryByRole("textbox", { name: "金額" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "先にカテゴリを登録する" }));
    expect(onOpenCategorySetup).toHaveBeenCalledOnce();
  });

  it("amountError・bannerError・submitting に応じて表示と無効化を切り替える", () => {
    render(
      <ExpenseFormView
        {...baseProps}
        amountError="1 円以上を入れてください"
        bannerError="保存に失敗しました"
        submitting={true}
      />,
    );

    const alerts = screen.getAllByRole("alert");
    expect(alerts.map((el) => el.textContent).join(" ")).toContain("1 円以上を入れてください");
    expect(alerts.map((el) => el.textContent).join(" ")).toContain("保存に失敗しました");
    expect(screen.getByRole("button", { name: "記録しています…" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByRole("textbox", { name: "金額" }).hasAttribute("disabled")).toBe(true);
  });
});
