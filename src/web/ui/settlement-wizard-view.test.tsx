import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettlementWizardView } from "./settlement-wizard-view";

afterEach(cleanup);

const baseWizardProps = () => ({
  activeStep: 1 as const,
  busy: false,
  bannerError: null,
  bannerReload: false,
  allowExitWithoutSave: false,
  statusNotice: null,
  startConfirmOpen: false,
  completeConfirm: null,
  undoConfirmOpen: false,
  discardConfirmOpen: false,
  step1: {
    salaryText: "250000",
    salaryWasUnset: true,
    extraIncomeText: "",
    extraIncomeMemo: "",
    salaryError: null,
    extraIncomeError: null,
    extraIncomeMemoError: null,
    onSalaryChange: vi.fn(),
    onExtraIncomeChange: vi.fn(),
    onExtraIncomeMemoChange: vi.fn(),
  },
  step2: {
    rows: [
      {
        key: "pre_start",
        kind: "pre_start" as const,
        name: "使い始める前の利用分",
        amountText: "",
      },
      {
        key: "rc-1",
        kind: "variable" as const,
        recurringCostId: 1,
        costGroup: "living" as const,
        name: "電気代",
        amountText: "",
        previousAmount: 6200,
      },
      {
        key: "rc-2",
        kind: "occasional" as const,
        recurringCostId: 2,
        costGroup: "living" as const,
        name: "水道代",
        enabled: false,
        amountText: "",
        hintPossible: true,
      },
      {
        key: "rc-3",
        kind: "fixed_or_annual" as const,
        ruleKind: "annual_reserve" as const,
        recurringCostId: 3,
        costGroup: "subscription" as const,
        name: "年払いクラウド",
        entryMode: "master" as const,
        amountText: "1000",
        masterAmount: 1000,
        renewalReminder: true,
      },
    ],
    rowErrors: {},
    unconfirmedCount: 2,
    renewalReminders: ["年払いクラウド"],
    newAdhocName: "",
    newAdhocAmountText: "",
    adhocNameError: null,
    adhocAmountError: null,
    adhocSubmitError: null,
    onAmountChange: vi.fn(),
    onFillVariablePrevious: vi.fn(),
    onResetMaster: vi.fn(),
    onToggleOccasional: vi.fn(),
    onSetPreStartZero: vi.fn(),
    onAdhocNameChange: vi.fn(),
    onAdhocAmountChange: vi.fn(),
    onAddAdhoc: vi.fn(),
    onRemoveAdhoc: vi.fn(),
  },
  step3: {
    debitOpeningBalance: 50_000,
    topUpTotal: 5000,
    debitRecordedTotal: 40_000,
    debitTheoreticalBalance: 15_000,
    actualBalanceStale: false,
    debitActualText: "",
    debitActualError: null,
    onDebitActualChange: vi.fn(),
  },
  step4: {
    externalLabel: "Suica",
    recordedTotal: 8000,
    byCategory: [{ categoryId: 1, name: "交通費", total: 8000 }],
    confirmedActual: null,
    confirmedStale: false,
    externalActualText: "8000",
    externalActualError: null,
    onConfirmRecorded: vi.fn(),
    onExternalActualChange: vi.fn(),
    onConfirmEdited: vi.fn(),
  },
  step5: {
    blockingItems: [],
    previewReady: {
      debitSpent: 35_000,
      unrecordedAmount: 0,
      mainSurplus: 40_000,
      variableSurplus: 5000,
      totalSweep: 45_000,
      debitRefill: 35_000,
      allocation: { kind: "surplus" as const, extraRepayment: 0, savings: 45_000 },
      transfers: [
        { kind: "debit_refill" as const, amount: 35_000 },
        { kind: "savings" as const, amount: 45_000 },
      ],
    },
    nextVariableBudget: 50_000,
    sweepRule: { kind: "savings_only" as const },
    canComplete: true,
  },
  step6: null,
  onSelectStep: vi.fn(),
  onNext: vi.fn(),
  onInterrupt: vi.fn(),
  onReload: vi.fn(),
  onExitWithoutSave: vi.fn(),
  onDismissStatusNotice: vi.fn(),
  onConfirmStartSamePayPeriod: vi.fn(),
  onCancelStartSamePayPeriod: vi.fn(),
  onConfirmCompleteDialog: vi.fn(),
  onCancelCompleteDialog: vi.fn(),
  onConfirmUndo: vi.fn(),
  onCancelUndo: vi.fn(),
  onConfirmDiscard: vi.fn(),
  onCancelDiscard: vi.fn(),
});

describe("SettlementWizardView（ui-design §6.6 精算ウィザード UI）", () => {
  it("集中シェル（ボトムバーなし）で Step 1 の給料と臨時収入折りたたみ・中断を描画する", () => {
    const props = baseWizardProps();
    render(<SettlementWizardView {...props} />);

    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByRole("heading", { name: "収入の確認" })).toBeDefined();
    expect(screen.getByText("Step 1 / 6")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "中断" }));
    expect(props.onInterrupt).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: /臨時収入を追加する/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "臨時収入" }), {
      target: { value: "5000" },
    });
    expect(props.step1.onExtraIncomeChange).toHaveBeenCalledWith("5000");
  });

  it("Step 2 で未確定件数・pre_start・毎月変動・不定期ヒント・定額折りたたみと更新月リマインドを描画する", () => {
    const props = baseWizardProps();
    render(<SettlementWizardView {...props} activeStep={2} />);

    expect(screen.getByText("未確定の項目：あと 2 件")).toBeDefined();
    expect(screen.getByText("更新月リマインド：年払いクラウド")).toBeDefined();
    expect(screen.getByText("今月請求の可能性あり")).toBeDefined();

    // 定額・年払いは既定で折りたたまれている
    expect(screen.queryByText("今月が更新月")).toBeNull();

    // 「なし（0円）」「前月 6,200円 を入力」「定額展開」「手動変更とリセット」が動く
    fireEvent.click(screen.getByRole("button", { name: "なし（0円）" }));
    expect(props.step2.onSetPreStartZero).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "前月 6,200円 を入力" }));
    expect(props.step2.onFillVariablePrevious).toHaveBeenCalledWith("rc-1", 6200);

    fireEvent.click(screen.getByRole("button", { name: /毎月定額・年払い積立/ }));
    expect(screen.getByText("今月が更新月")).toBeDefined();

    // 手動変更済み行の「マスタ額に戻す」と臨時固定費の追加・削除
    cleanup();
    const withManualAndAdhoc = baseWizardProps();
    render(
      <SettlementWizardView
        {...withManualAndAdhoc}
        activeStep={2}
        step2={{
          ...withManualAndAdhoc.step2,
          rows: [
            {
              key: "rc-10",
              kind: "fixed_or_annual",
              ruleKind: "fixed",
              recurringCostId: 10,
              costGroup: "living",
              name: "家賃",
              entryMode: "manual",
              amountText: "72000",
              masterAmount: 70_000,
              renewalReminder: false,
            },
            {
              key: "adhoc-0",
              kind: "adhoc",
              name: "掃除代",
              amountText: "3000",
            },
          ],
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /毎月定額・年払い積立/ }));
    expect(screen.getByText("手動変更")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "マスタ額に戻す" }));
    expect(withManualAndAdhoc.step2.onResetMaster).toHaveBeenCalledWith("rc-10");

    fireEvent.click(screen.getByRole("button", { name: "掃除代を削除" }));
    expect(withManualAndAdhoc.step2.onRemoveAdhoc).toHaveBeenCalledWith("adhoc-0");

    fireEvent.click(screen.getByRole("button", { name: "臨時固定費を追加" }));
    expect(withManualAndAdhoc.step2.onAddAdhoc).toHaveBeenCalledOnce();
  });

  it("Step 3 の stale 警告・マイナス理論残高と、Step 4 の 50 文字カテゴリ・1 兆円修正欄を描画する", () => {
    const longCat = "あ".repeat(50);
    const props = baseWizardProps();
    render(
      <SettlementWizardView
        {...props}
        activeStep={3}
        step3={{
          ...props.step3,
          debitTheoreticalBalance: -3000,
          actualBalanceStale: true,
        }}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain("入れ直してください");
    expect(screen.getByText("マイナス")).toBeDefined();
    expect(screen.getByText("-3,000円")).toBeDefined();
    expect(screen.getByText(/Step 5 の見込み確認で確認できます/)).toBeDefined();

    cleanup();
    render(
      <SettlementWizardView
        {...props}
        activeStep={4}
        step4={{
          ...props.step4,
          confirmedStale: true,
          recordedTotal: 1_000_000_000_000,
          byCategory: [{ categoryId: 1, name: longCat, total: 1_000_000_000_000 }],
        }}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain("確認し直してください");
    expect(screen.getByText(longCat)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "この金額（1,000,000,000,000円）で確定" }));
    expect(props.step4.onConfirmRecorded).toHaveBeenCalledOnce();
  });

  it("Step 5 で確定不可一括リストとジャンプ、赤字月・余剰回収・0 件振替を描画する", () => {
    const props = baseWizardProps();
    render(
      <SettlementWizardView
        {...props}
        activeStep={5}
        step5={{
          ...props.step5,
          blockingItems: [
            { message: "今月の給料が未入力です（Step 1）。", targetStep: 1 },
            { message: "状態が変わりました。", targetStep: null },
          ],
          previewReady: null,
          canComplete: false,
        }}
      />,
    );

    expect(screen.getByText("まだ精算を確定できません")).toBeDefined();
    expect(screen.getByRole("button", { name: "精算を確定する" }).hasAttribute("disabled")).toBe(
      true,
    );

    fireEvent.click(screen.getByRole("button", { name: "Step 1 へ" }));
    expect(props.onSelectStep).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(props.onReload).toHaveBeenCalledOnce();

    cleanup();
    render(
      <SettlementWizardView
        {...props}
        activeStep={5}
        step5={{
          ...props.step5,
          blockingItems: [],
          previewReady: {
            debitSpent: 10_000,
            unrecordedAmount: -500,
            mainSurplus: -20_000,
            variableSurplus: 5000,
            totalSweep: -15_000,
            debitRefill: -10_000,
            allocation: { kind: "deficit", shortfall: 15_000 },
            transfers: [
              { kind: "debit_return", amount: 10_000 },
              { kind: "savings_withdrawal", amount: 15_000 },
            ],
          },
        }}
      />,
    );

    expect(screen.getAllByText("赤字補填").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("-15,000円")).toBeDefined();
    expect(screen.getByText(/来月枠は削らず貯金口座から補填します/)).toBeDefined();
    expect(screen.getByText("調整分")).toBeDefined();
    expect(screen.getAllByText("余剰回収").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("デビット口座 → メイン口座")).toBeDefined();
    expect(screen.getByText("貯金口座 → メイン口座")).toBeDefined();

    cleanup();
    render(
      <SettlementWizardView
        {...props}
        activeStep={5}
        step5={{
          ...props.step5,
          blockingItems: [],
          previewReady: {
            debitSpent: 0,
            unrecordedAmount: 0,
            mainSurplus: 0,
            variableSurplus: 0,
            totalSweep: 0,
            debitRefill: 0,
            allocation: { kind: "surplus", extraRepayment: 0, savings: 0 },
            transfers: [],
          },
        }}
      />,
    );
    expect(screen.getByText("振替が必要な項目はありません（すべて 0 円です）。")).toBeDefined();
  });

  it("Step 6 でチェックリスト操作と確認ダイアログ（開始時・確定時・取消時）を扱う", () => {
    const onToggleTransfer = vi.fn();
    const onOpenUndo = vi.fn();
    const props = baseWizardProps();

    render(
      <SettlementWizardView
        {...props}
        activeStep={6}
        step6={{
          totalSweep: 60_000,
          debitRefill: 32_000,
          nextVariableBudget: 50_000,
          allocation: { kind: "surplus", extraRepayment: 18_000, savings: 42_000 },
          transfers: [
            { id: 1, kind: "debit_refill", amount: 32_000, checkedAt: "2026-12-25T09:00:00.000Z" },
            { id: 2, kind: "extra_repayment", label: "返済先", amount: 18_000, checkedAt: null },
            { id: 3, kind: "savings", amount: 42_000, checkedAt: null },
          ],
          checkingTransferId: null,
          onToggleTransfer,
          onOpenUndo,
        }}
      />,
    );

    expect(screen.getByText("今月の精算を確定しました")).toBeDefined();
    expect(screen.getByText("1 / 3 件完了")).toBeDefined();
    expect(screen.getByText(/銀行アプリと往復しても保持されます/)).toBeDefined();

    fireEvent.click(screen.getByRole("checkbox", { name: /メイン口座 → 返済先/ }));
    expect(onToggleTransfer).toHaveBeenCalledWith(2, true);

    fireEvent.click(screen.getByRole("button", { name: "直近の精算を取り消す" }));
    expect(onOpenUndo).toHaveBeenCalledOnce();

    // 確認ダイアログ（低い変動費＋同一給料期間）
    cleanup();
    render(
      <SettlementWizardView
        {...props}
        activeStep={5}
        completeConfirm={{
          lowVariableWarnings: [{ recurringCostId: 1, name: "電気代", amount: 0, previous: 6200 }],
          samePayPeriod: true,
        }}
      />,
    );

    expect(screen.getByRole("dialog", { name: /変動費の金額・同一給料期間/ })).toBeDefined();
    expect(screen.getByText("電気代：今回 0円（前回 6,200円）")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "確認して精算を確定する" }));
    expect(props.onConfirmCompleteDialog).toHaveBeenCalledOnce();
  });
});
