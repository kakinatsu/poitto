import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecurringCostEditorView } from "./recurring-cost-editor-view";

afterEach(cleanup);

const sampleActive = [
  {
    key: "existing-1",
    id: 1,
    name: "あ".repeat(50),
    costGroup: "living" as const,
    chargeDay: 27,
    kind: "fixed" as const,
    amount: 100_000_000,
    chargeAmount: 0,
    intervalMonths: 12,
    renewalYear: 2027,
    renewalMonth: 1,
    installment: null,
    nextChargeDate: null,
    referenceAmount: null,
  },
  {
    key: "existing-2",
    id: 2,
    name: "年払いサービス",
    costGroup: "subscription" as const,
    chargeDay: 15,
    kind: "annual_reserve" as const,
    amount: 0,
    chargeAmount: 5000,
    intervalMonths: 12,
    renewalYear: 2027,
    renewalMonth: 11,
    installment: 417,
    nextChargeDate: "2027-11-15",
    referenceAmount: null,
  },
  {
    key: "existing-3",
    id: 3,
    name: "水道代",
    costGroup: "living" as const,
    chargeDay: 20,
    kind: "annual_reserve" as const,
    amount: 0,
    chargeAmount: 8000,
    intervalMonths: 2,
    renewalYear: 2027,
    renewalMonth: 1,
    installment: 4000,
    nextChargeDate: "2027-01-20",
    referenceAmount: null,
  },
  {
    key: "new-1",
    id: null,
    name: "車検積立",
    costGroup: "other" as const,
    chargeDay: 31,
    kind: "annual_reserve" as const,
    amount: 0,
    chargeAmount: 96_000,
    intervalMonths: 24,
    renewalYear: 2028,
    renewalMonth: 3,
    installment: null,
    nextChargeDate: null,
    referenceAmount: null,
  },
];

const baseProps = () => ({
  mode: "settings" as const,
  todayYear: 2026,
  activeItems: sampleActive,
  archivedItems: [
    {
      key: "existing-9",
      id: 9,
      name: "解約済み",
      costGroup: "subscription" as const,
      chargeDay: 10,
      kind: "occasional" as const,
      amount: 0,
      chargeAmount: 0,
      intervalMonths: 12,
      renewalYear: 2027,
      renewalMonth: 1,
      installment: null,
      nextChargeDate: null,
      referenceAmount: null,
    },
  ],
  dirty: true,
  saving: false,
  bannerError: null,
  bannerReload: false,
  savedNotice: null,
  editor: null,
  discardConfirmOpen: false,
  onRequestBack: vi.fn(),
  onOpenExport: vi.fn(),
  onSkipOnboarding: vi.fn(),
  onReload: vi.fn(),
  onDismissSavedNotice: vi.fn(),
  onOpenAdd: vi.fn(),
  onOpenEdit: vi.fn(),
  onCloseEditor: vi.fn(),
  onChangeName: vi.fn(),
  onChangeCostGroup: vi.fn(),
  onChangeChargeDayText: vi.fn(),
  onChangeKind: vi.fn(),
  onChangeAmountText: vi.fn(),
  onChangeChargeAmountText: vi.fn(),
  onChangeIntervalPreset: vi.fn(),
  onChangeCustomIntervalText: vi.fn(),
  onChangeRenewalYear: vi.fn(),
  onChangeRenewalMonth: vi.fn(),
  onChangeReferenceAmountText: vi.fn(),
  onApplyEditor: vi.fn(),
  onMoveUp: vi.fn(),
  onMoveDown: vi.fn(),
  onArchive: vi.fn(),
  onRestore: vi.fn(),
  onSave: vi.fn(),
  onConfirmDiscard: vi.fn(),
  onCancelDiscard: vi.fn(),
});

describe("RecurringCostEditorView（定期支出マスタ・初回案内の表示部品）", () => {
  it("50 文字項目・1 億円・まとめ払い積立（年払い・2 か月ごと・未保存）と操作ボタンを描画する", () => {
    const props = baseProps();
    render(<RecurringCostEditorView {...props} savedNotice="定期支出を保存しました" />);

    expect(screen.getByText("あ".repeat(50))).toBeDefined();
    expect(screen.getByText("毎月 100,000,000円")).toBeDefined();
    expect(screen.getByText("引き落とし日：毎月 27日")).toBeDefined();
    expect(screen.getByText("年額 5,000円")).toBeDefined();
    expect(screen.getByText("次の引き落とし日：2027年11月15日")).toBeDefined();
    expect(screen.getByText("月割り積立 417円")).toBeDefined();
    expect(screen.getByText("2か月ごと 8,000円")).toBeDefined();
    expect(screen.getByText("次の引き落とし日：2027年1月20日")).toBeDefined();
    expect(screen.getByText("月割り積立 4,000円")).toBeDefined();
    expect(screen.getByText("24か月ごと 96,000円")).toBeDefined();
    expect(screen.getByText("引き落とし日：2028年3月31日（保存時に確定）")).toBeDefined();
    expect(screen.getByText("月割り積立の目安：4,000円（保存時に確定）")).toBeDefined();
    expect(screen.getByText("未保存")).toBeDefined();
    expect(screen.getByRole("status").textContent).toContain("定期支出を保存しました");

    fireEvent.click(screen.getByRole("button", { name: "年払いサービスを上に移動" }));
    expect(props.onMoveUp).toHaveBeenCalledWith("existing-2");
    fireEvent.click(screen.getByRole("button", { name: "車検積立を削除" }));
    expect(props.onArchive).toHaveBeenCalledWith("new-1");

    // アーカイブ済みの折りたたみを開いて復元
    fireEvent.click(screen.getByRole("button", { name: /アーカイブ済み/ }));
    expect(screen.getByText(/引き落とし日：毎月 10日/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "解約済みを復元" }));
    expect(props.onRestore).toHaveBeenCalledWith("existing-9");
  });

  it("使用中の項目があるときだけ出力を開け、未保存の変更があるあいだと初回導入では出さない", () => {
    const props = { ...baseProps(), dirty: false };
    const { rerender } = render(<RecurringCostEditorView {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "出力" }));
    expect(props.onOpenExport).toHaveBeenCalledTimes(1);

    rerender(<RecurringCostEditorView {...props} activeItems={[]} />);
    expect(screen.queryByRole("button", { name: "出力" })).toBeNull();

    rerender(<RecurringCostEditorView {...props} dirty />);
    expect(screen.queryByRole("button", { name: "出力" })).toBeNull();
    expect(screen.getByText("未保存")).toBeDefined();

    rerender(<RecurringCostEditorView {...props} mode="onboarding" />);
    expect(screen.queryByRole("button", { name: "出力" })).toBeNull();
  });

  it("編集シートで間隔の選択・任意入力に応じて月割り積立の目安が更新され、引き落とし年月と日を入力できる", () => {
    const props = baseProps();
    const editorBase = {
      mode: "add" as const,
      name: "まとめ払い",
      costGroup: "subscription" as const,
      chargeDayText: "27",
      kind: "annual_reserve" as const,
      amountText: "",
      chargeAmountText: "12000",
      intervalPreset: 12 as const,
      customIntervalText: "",
      renewalYear: 2027,
      renewalMonth: 6,
      referenceAmountText: "",
      originalChargeAmount: null,
      originalIntervalMonths: null,
      originalInstallment: null,
      nameError: null,
      chargeDayError: null,
      amountError: null,
      chargeAmountError: null,
      intervalMonthsError: null,
      renewalYearError: null,
      renewalMonthError: null,
      referenceAmountError: null,
    };

    const { rerender } = render(
      <RecurringCostEditorView
        {...props}
        mode="onboarding"
        activeItems={[]}
        archivedItems={[]}
        dirty={false}
        editor={editorBase}
      />,
    );

    expect(screen.getByText("導入 3 / 3")).toBeDefined();
    expect(screen.getByText("使用中の定期支出はありません")).toBeDefined();
    expect(screen.getByRole("button", { name: "登録して完了" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByRole("dialog", { name: "定期支出を追加" })).toBeDefined();
    expect(screen.getByLabelText("1回の額")).toBeDefined();
    expect(screen.getByLabelText("次の引き落とし年")).toBeDefined();
    expect(screen.getByLabelText("次の引き落とし月")).toBeDefined();
    expect(screen.getByRole("textbox", { name: "引き落とし日" })).toBeDefined();
    expect(screen.getByText(/カード払いなら、カードで決済される日/)).toBeDefined();
    expect(screen.getByText("月割り積立の目安：1,000円（保存時に確定）")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "2か月ごと" }));
    expect(props.onChangeIntervalPreset).toHaveBeenCalledWith(2);

    rerender(
      <RecurringCostEditorView
        {...props}
        mode="onboarding"
        activeItems={[]}
        archivedItems={[]}
        dirty={false}
        editor={{ ...editorBase, intervalPreset: 2 }}
      />,
    );
    expect(screen.getByText("月割り積立の目安：6,000円（保存時に確定）")).toBeDefined();

    rerender(
      <RecurringCostEditorView
        {...props}
        mode="onboarding"
        activeItems={[]}
        archivedItems={[]}
        dirty={false}
        editor={{ ...editorBase, intervalPreset: "custom", customIntervalText: "5" }}
      />,
    );
    expect(screen.getByRole("textbox", { name: "間隔（か月）" })).toBeDefined();
    expect(screen.getByText("月割り積立の目安：2,400円（保存時に確定）")).toBeDefined();

    fireEvent.change(screen.getByRole("textbox", { name: "間隔（か月）" }), {
      target: { value: "7" },
    });
    expect(props.onChangeCustomIntervalText).toHaveBeenCalledWith("7");

    fireEvent.change(screen.getByLabelText("次の引き落とし年"), { target: { value: "2028" } });
    expect(props.onChangeRenewalYear).toHaveBeenCalledWith(2028);

    fireEvent.change(screen.getByLabelText("次の引き落とし月"), { target: { value: "3" } });
    expect(props.onChangeRenewalMonth).toHaveBeenCalledWith(3);

    fireEvent.change(screen.getByRole("textbox", { name: "引き落とし日" }), {
      target: { value: "28" },
    });
    expect(props.onChangeChargeDayText).toHaveBeenCalledWith("28");

    fireEvent.click(screen.getByRole("button", { name: "あとで登録する" }));
    expect(props.onSkipOnboarding).toHaveBeenCalledTimes(1);
  });
});
