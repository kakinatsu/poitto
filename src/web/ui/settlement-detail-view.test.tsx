import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettlementDetailView, type SettlementDetailViewData } from "./settlement-detail-view";

afterEach(cleanup);

const makeDetail = (overrides?: Partial<SettlementDetailViewData>): SettlementDetailViewData => ({
  id: 15,
  cycleId: 4,
  completedAt: "2026-12-27T15:00:00.000Z",
  input: {
    salary: 250_000,
    extraIncome: 10_000,
    extraIncomeMemo: "メ".repeat(200),
    costLines: [
      {
        source: {
          kind: "recurring_cost",
          recurringCostId: 1,
          ruleKind: "fixed",
          costGroup: "living",
        },
        name: "家賃",
        amount: 70_000,
      },
      {
        source: {
          kind: "recurring_cost",
          recurringCostId: 2,
          ruleKind: "annual_reserve",
          costGroup: "subscription",
        },
        name: "あ".repeat(50),
        amount: 500,
      },
      {
        source: {
          kind: "recurring_cost",
          recurringCostId: 3,
          ruleKind: "variable",
          costGroup: "debt_minimum",
        },
        name: "返済",
        amount: 12_000,
      },
      {
        source: {
          kind: "recurring_cost",
          recurringCostId: 4,
          ruleKind: "occasional",
          costGroup: "other",
        },
        name: "臨時維持費",
        amount: 0,
      },
      {
        source: { kind: "adhoc" },
        name: "冠婚葬祭",
        amount: 30_000,
      },
      {
        source: { kind: "pre_start" },
        name: "使い始める前の利用分",
        amount: 5000,
      },
    ],
    debitActualBalance: 40_000,
    externalRecordedTotal: 8000,
    externalActual: 1_000_000_000_000,
    nextVariableBudget: 30_000,
  },
  result: {
    debitSpent: 10_000,
    unrecordedAmount: -500,
    mainSurplus: -20_000,
    variableSurplus: 5000,
    totalSweep: -15_000,
    debitRefill: -10_000,
    allocation: { kind: "deficit", shortfall: 15_000 },
  },
  transfers: [
    { id: 301, kind: "debit_return", amount: 10_000, checkedAt: null },
    {
      id: 302,
      kind: "savings_withdrawal",
      amount: 15_000,
      checkedAt: "2026-12-28T00:00:00.000Z",
    },
  ],
  ...overrides,
});

describe("SettlementDetailView（ui-design §6.7 精算詳細 UI）", () => {
  it("スナップショット全項目・計算結果・赤字補填・余剰回収・振替チェックを描画し、取り消しボタンを置かない", () => {
    const onToggleTransfer = vi.fn();
    const onBack = vi.fn();
    const onReload = vi.fn();

    render(
      <SettlementDetailView
        settlement={makeDetail()}
        externalLabel="Suica"
        checkingTransferId={null}
        bannerError="対象が見つかりません。"
        bannerReload={true}
        onToggleTransfer={onToggleTransfer}
        onBack={onBack}
        onReload={onReload}
      />,
    );

    // 集中シェルでボトムバーなし、かつ個別 ID 画面には取り消しボタンを置かない
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("button", { name: /取り消/ })).toBeNull();

    expect(screen.getByRole("heading", { name: "2026年12月28日(月) 確定の精算" })).toBeDefined();
    expect(screen.getByText("2026年12月28日(月) 確定")).toBeDefined();
    expect(screen.getByText("-15,000円")).toBeDefined();
    expect(screen.getByText(/来月枠は削らず貯金口座から補填しました/)).toBeDefined();

    // 計算結果・バッジ
    expect(screen.getByText("調整分")).toBeDefined();
    expect(screen.getAllByText("余剰回収").length).toBeGreaterThanOrEqual(2);

    // 入力スナップショット（200文字メモ・50文字項目名・1兆円外部払い修正）
    expect(screen.getByText("メ".repeat(200))).toBeDefined();
    expect(screen.getByText("あ".repeat(50))).toBeDefined();
    expect(screen.getByText("修正あり")).toBeDefined();
    expect(screen.getByText("1,000,000,000,000円")).toBeDefined();
    expect(screen.getByText("8,000円")).toBeDefined();
    expect(screen.getByText("6 件")).toBeDefined();
    expect(screen.getByText("毎月定額")).toBeDefined();
    expect(screen.getByText("年払い積立")).toBeDefined();
    expect(screen.getByText("毎月変動")).toBeDefined();
    expect(screen.getByText("不定期")).toBeDefined();
    expect(screen.getByText("臨時固定費")).toBeDefined();

    // 振替チェック・戻る・再読み込み
    expect(screen.getByText("1 / 2 件完了")).toBeDefined();
    fireEvent.click(screen.getByRole("checkbox", { name: /デビット口座 → メイン口座/ }));
    expect(onToggleTransfer).toHaveBeenCalledWith(301, true);

    fireEvent.click(screen.getByRole("button", { name: "精算" }));
    expect(onBack).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(onReload).toHaveBeenCalledOnce();
  });

  it("余剰配分と定期支出 0 件の空状態を描画する", () => {
    render(
      <SettlementDetailView
        settlement={makeDetail({
          input: {
            salary: 250_000,
            extraIncome: 0,
            extraIncomeMemo: null,
            costLines: [],
            debitActualBalance: 20_000,
            externalRecordedTotal: 8000,
            externalActual: 8000,
            nextVariableBudget: 50_000,
          },
          result: {
            debitSpent: 30_000,
            unrecordedAmount: 0,
            mainSurplus: 50_000,
            variableSurplus: 12_000,
            totalSweep: 62_000,
            debitRefill: 30_000,
            allocation: { kind: "surplus", extraRepayment: 18_600, savings: 43_400 },
          },
          transfers: [
            { id: 401, kind: "debit_refill", amount: 30_000, checkedAt: null },
            {
              id: 402,
              kind: "extra_repayment",
              label: "奨学金",
              amount: 18_600,
              checkedAt: null,
            },
            { id: 403, kind: "savings", amount: 43_400, checkedAt: null },
          ],
        })}
        externalLabel="Suica"
        checkingTransferId={null}
        bannerError={null}
        bannerReload={false}
        onToggleTransfer={vi.fn()}
        onBack={vi.fn()}
        onReload={vi.fn()}
      />,
    );

    expect(screen.getByText("余剰配分")).toBeDefined();
    expect(screen.getByText("追加返済（奨学金）")).toBeDefined();
    expect(screen.getAllByText("18,600円").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("43,400円").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("修正あり")).toBeNull();
    expect(screen.getByText("確定した定期支出・臨時固定費はありません。")).toBeDefined();
  });
});
