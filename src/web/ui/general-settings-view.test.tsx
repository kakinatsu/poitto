import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GeneralSettingsView } from "./general-settings-view";

afterEach(cleanup);

const baseProps = () => ({
  activeCategories: [
    { id: 1, name: "食費" },
    { id: 2, name: "あ".repeat(50) },
  ],
  paydayText: "25",
  reminderOffsetDaysText: "3",
  defaultSalaryText: "250000",
  shortcutDefaultCategoryId: 1,
  sweepRuleKind: "savings_only" as const,
  sweepLabel: "",
  sweepFixedAmountText: "",
  sweepRatioText: "",
  dirty: false,
  saving: false,
  bannerError: null,
  bannerReload: false,
  savedNotice: null,
  discardConfirmOpen: false,
  paydayError: null,
  reminderOffsetDaysError: null,
  defaultSalaryError: null,
  sweepLabelError: null,
  sweepFixedAmountError: null,
  sweepRatioError: null,
  onRequestBack: vi.fn(),
  onReload: vi.fn(),
  onDismissSavedNotice: vi.fn(),
  onChangePayday: vi.fn(),
  onChangeOffsetDays: vi.fn(),
  onChangeDefaultSalary: vi.fn(),
  onChangeShortcutDefaultCategoryId: vi.fn(),
  onChangeSweepRuleKind: vi.fn(),
  onChangeSweepLabel: vi.fn(),
  onChangeSweepFixedAmount: vi.fn(),
  onChangeSweepRatio: vi.fn(),
  onSave: vi.fn(),
  onConfirmDiscard: vi.fn(),
  onCancelDiscard: vi.fn(),
});

describe("GeneralSettingsView（基本設定・配分ルールの表示部品）", () => {
  it("給料日・ショートカット・配分ルールの各モードを描画し、旧項目を出さない", () => {
    const props = baseProps();
    const { rerender } = render(<GeneralSettingsView {...props} />);

    expect(screen.queryByLabelText("変動費の月枠")).toBeNull();
    expect(screen.queryByLabelText("1 日キャップ上限額（任意）")).toBeNull();
    expect(screen.queryByLabelText("外部払いの表示名")).toBeNull();
    expect(screen.getByText(/総スイープ額の全額を貯金口座へ/)).toBeDefined();
    expect(screen.getByRole("option", { name: "あ".repeat(50) })).toBeDefined();
    expect(screen.getByRole("button", { name: "保存する" }).hasAttribute("disabled")).toBe(true);

    rerender(
      <GeneralSettingsView
        {...props}
        dirty={true}
        sweepRuleKind="fixed"
        sweepLabel="奨学金"
        sweepFixedAmountText="20000"
      />,
    );
    expect(screen.getByRole("textbox", { name: "追加返済先の名称" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "追加返済の固定額" })).toBeDefined();

    rerender(
      <GeneralSettingsView
        {...props}
        dirty={true}
        sweepRuleKind="ratio"
        sweepLabel="借入返済"
        sweepRatioText="30"
      />,
    );
    expect(screen.getByRole("textbox", { name: "追加返済の比率" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));
    expect(props.onSave).toHaveBeenCalledTimes(1);
  });
});
