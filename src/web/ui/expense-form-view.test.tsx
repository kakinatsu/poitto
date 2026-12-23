import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExpenseFormView } from "./expense-form-view";

afterEach(cleanup);

const baseProps = {
  amountText: "",
  pointsText: "",
  categories: [
    { id: 1, name: "食費" },
    { id: 2, name: "日用品" },
  ],
  categoryId: 1,
  occurredOn: "2026-12-10",
  today: "2026-12-10",
  cycleStartedOn: "2026-11-25",
  memo: "",
  amountError: null,
  pointsError: null,
  occurredOnError: null,
  memoError: null,
  bannerError: null,
  submitting: false,
  onAmount: vi.fn(),
  onPoints: vi.fn(),
  onCategory: vi.fn(),
  onOccurredOn: vi.fn(),
  onMemo: vi.fn(),
  onOpenCategorySetup: vi.fn(),
  onSubmit: vi.fn(),
};

describe("ExpenseFormView（ui-design §6.3 クイック記録シート）", () => {
  it("支払い方法は表示せず、金額・カテゴリ・発生日・メモ・ポイントを最初から出してコールバックを呼ぶ", () => {
    const onAmount = vi.fn();
    const onPoints = vi.fn();
    const onCategory = vi.fn();
    const onOccurredOn = vi.fn();
    const onMemo = vi.fn();
    const onSubmit = vi.fn();

    render(
      <ExpenseFormView
        {...baseProps}
        onAmount={onAmount}
        onPoints={onPoints}
        onCategory={onCategory}
        onOccurredOn={onOccurredOn}
        onMemo={onMemo}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.queryByText(/支払い方法/)).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "金額" }), {
      target: { value: "1000" },
    });
    expect(onAmount).toHaveBeenCalledWith("1000");

    fireEvent.click(screen.getByRole("button", { name: "日用品" }));
    expect(onCategory).toHaveBeenCalledWith(2);

    fireEvent.change(screen.getByLabelText("発生日"), { target: { value: "2026-12-09" } });
    expect(onOccurredOn).toHaveBeenCalledWith("2026-12-09");

    fireEvent.change(screen.getByRole("textbox", { name: "メモ（任意）" }), {
      target: { value: "スーパー" },
    });
    expect(onMemo).toHaveBeenCalledWith("スーパー");

    fireEvent.change(screen.getByRole("textbox", { name: "使ったポイント（任意）" }), {
      target: { value: "200" },
    });
    expect(onPoints).toHaveBeenCalledWith("200");
    expect(screen.getByText(/金額にはポイントを引いた額を入れます/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "記録する" }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("発生日・メモ・ポイントのエラーは、それぞれの入力欄に 1 回だけ出す", () => {
    render(
      <ExpenseFormView
        {...baseProps}
        occurredOnError="日付の誤り"
        memoError="メモの誤り"
        pointsError="ポイントの誤り"
      />,
    );

    expect(screen.getAllByRole("alert").map((el) => el.textContent)).toEqual([
      "日付の誤り",
      "メモの誤り",
      "ポイントの誤り",
    ]);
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
