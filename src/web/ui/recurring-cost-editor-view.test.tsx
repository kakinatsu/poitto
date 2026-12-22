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
    annualAmount: 0,
    renewalMonth: 1,
    installment: null,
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
    annualAmount: 5000,
    renewalMonth: 11,
    installment: 417,
    referenceAmount: null,
  },
  {
    key: "new-1",
    id: null,
    name: "年払い新規",
    costGroup: "other" as const,
    chargeDay: 31,
    kind: "annual_reserve" as const,
    amount: 0,
    annualAmount: 12_000,
    renewalMonth: 3,
    installment: null,
    referenceAmount: null,
  },
];

const baseProps = () => ({
  mode: "settings" as const,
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
      annualAmount: 0,
      renewalMonth: 1,
      installment: null,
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
  onChangeAnnualAmountText: vi.fn(),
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
  it("50 文字項目・1 億円・引き落とし日・サーバー計算済み月割り積立額・未保存時の目安と操作ボタンを描画する", () => {
    const props = baseProps();
    render(<RecurringCostEditorView {...props} savedNotice="定期支出を保存しました" />);

    expect(screen.getByText("あ".repeat(50))).toBeDefined();
    expect(screen.getByText("毎月 100,000,000円")).toBeDefined();
    expect(screen.getByText("引き落とし日：毎月 27日")).toBeDefined();
    expect(screen.getByText("年額 5,000円（11月更新）")).toBeDefined();
    expect(screen.getByText("引き落とし日：11月15日")).toBeDefined();
    expect(screen.getByText("月割り積立 417円")).toBeDefined();
    expect(screen.getByText("月割り積立の目安：1,000円（保存時に確定）")).toBeDefined();
    expect(screen.getByText("未保存")).toBeDefined();
    expect(screen.getByRole("status").textContent).toContain("定期支出を保存しました");

    fireEvent.click(screen.getByRole("button", { name: "年払いサービスを上に移動" }));
    expect(props.onMoveUp).toHaveBeenCalledWith("existing-2");
    fireEvent.click(screen.getByRole("button", { name: "年払い新規を削除" }));
    expect(props.onArchive).toHaveBeenCalledWith("new-1");

    // アーカイブ済みの折りたたみを開いて復元
    fireEvent.click(screen.getByRole("button", { name: /アーカイブ済み/ }));
    expect(screen.getByText(/引き落とし日：毎月 10日/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "解約済みを復元" }));
    expect(props.onRestore).toHaveBeenCalledWith("existing-9");
  });

  it("保存済みの項目があるときだけ出力を開け、未保存の変更があるあいだと初回導入では出さない", () => {
    const props = { ...baseProps(), dirty: false };
    const { rerender } = render(<RecurringCostEditorView {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "出力" }));
    expect(props.onOpenExport).toHaveBeenCalledTimes(1);

    rerender(<RecurringCostEditorView {...props} activeItems={[]} />);
    expect(screen.getByRole("button", { name: "出力" })).toBeDefined();

    rerender(<RecurringCostEditorView {...props} dirty />);
    expect(screen.queryByRole("button", { name: "出力" })).toBeNull();
    expect(screen.getByText("未保存")).toBeDefined();

    rerender(<RecurringCostEditorView {...props} activeItems={[]} archivedItems={[]} />);
    expect(screen.queryByRole("button", { name: "出力" })).toBeNull();

    rerender(<RecurringCostEditorView {...props} mode="onboarding" />);
    expect(screen.queryByRole("button", { name: "出力" })).toBeNull();
  });

  it("初回導入モードではスキップと完了ボタンを出し、編集シートの年払いと引き落とし日入力を表示できる", () => {
    const props = baseProps();
    render(
      <RecurringCostEditorView
        {...props}
        mode="onboarding"
        activeItems={[]}
        archivedItems={[]}
        dirty={false}
        editor={{
          mode: "add",
          name: "年払い",
          costGroup: "subscription",
          chargeDayText: "27",
          kind: "annual_reserve",
          amountText: "",
          annualAmountText: "12000",
          renewalMonth: 6,
          referenceAmountText: "",
          originalAnnualAmount: null,
          originalInstallment: null,
          nameError: null,
          chargeDayError: null,
          amountError: null,
          annualAmountError: null,
          renewalMonthError: null,
          referenceAmountError: null,
        }}
      />,
    );

    expect(screen.getByText("導入 3 / 3")).toBeDefined();
    expect(screen.getByText("使用中の定期支出はありません")).toBeDefined();
    expect(screen.getByRole("button", { name: "登録して完了" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByRole("dialog", { name: "定期支出を追加" })).toBeDefined();
    expect(screen.getByLabelText("更新月")).toBeDefined();
    expect(screen.getByRole("textbox", { name: "引き落とし日" })).toBeDefined();
    expect(screen.getByText(/カード払いなら、カードで決済される日/)).toBeDefined();
    expect(screen.getByText("月割り積立の目安：1,000円（保存時に確定）")).toBeDefined();

    fireEvent.change(screen.getByRole("textbox", { name: "引き落とし日" }), {
      target: { value: "28" },
    });
    expect(props.onChangeChargeDayText).toHaveBeenCalledWith("28");

    fireEvent.click(screen.getByRole("button", { name: "あとで登録する" }));
    expect(props.onSkipOnboarding).toHaveBeenCalledTimes(1);
  });
});
