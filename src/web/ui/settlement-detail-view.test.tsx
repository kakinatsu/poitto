import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettlementDetailView, type SettlementDetailViewData } from "./settlement-detail-view";

afterEach(cleanup);

const makeDetail = (overrides?: Partial<SettlementDetailViewData>): SettlementDetailViewData => ({
  id: 15,
  completedAt: "2026-12-27T15:00:00.000Z",
  payMonth: { year: 2026, month: 12 },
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
      { source: { kind: "adhoc" }, name: "冠婚葬祭", amount: 30_000 },
    ],
    balances: {
      main: 123_000,
      debit: 18_000,
      suica: 2_500,
      paypay: 0,
      cash: 4_000,
      cards: [
        { cardId: 1, name: "メインカード", unpaid: 45_000 },
        { cardId: 2, name: "カ".repeat(50), unpaid: 100_000_000 },
      ],
    },
    nextVariableBudget: 30_000,
  },
  result: {
    netBalance: -45_000,
    unreflectedCostTotal: 10_000,
    expectedNetBalance: -44_500,
    unrecordedAmount: -500,
    totalSweep: -15_000,
    mainRequired: 60_000,
    mainRemaining: -3_000,
    fromSavingsTotal: 0,
    savingsNet: -15_000,
    allocation: { kind: "deficit", shortfall: 15_000 },
  },
  budgetLeftover: {
    boxes: [
      { budgetBoxId: 1, name: "昼ごはん", leftover: 2_200 },
      { budgetBoxId: 2, name: "それ以外", leftover: 3_500 },
    ],
    unrecorded: -1_200,
    total: 4_500,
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
  it("給料月の見出し・計算結果・写した残高一式・振替チェックを描画し、取り消しボタンを置かない", () => {
    const onToggleTransfer = vi.fn();
    const onBack = vi.fn();
    const onReload = vi.fn();

    render(
      <SettlementDetailView
        settlement={makeDetail()}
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

    expect(screen.getByRole("heading", { name: "2026年12月分（12月28日確定）" })).toBeDefined();
    expect(screen.getAllByText("-15,000円").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/来月枠は削らず貯金口座から補填しました/)).toBeDefined();
    expect(screen.queryByText("貯金から出した額")).toBeNull();
    expect(screen.queryByText("差し引き")).toBeNull();

    expect(screen.getByText("予算の余り").nextElementSibling?.textContent).toBe("+4,500円");

    // 計算結果（API の値をそのまま出す）
    expect(screen.getByText("-45,000円")).toBeDefined();
    expect(screen.getByText("-44,500円")).toBeDefined();
    expect(screen.getByText("-500円")).toBeDefined();
    expect(screen.getByText("マイナス")).toBeDefined();
    expect(screen.getByText("60,000円")).toBeDefined();
    expect(screen.getByText("-3,000円")).toBeDefined();

    // 写した残高一式（5 つの場所とカード。50 文字のカード名と 1 億円）
    expect(screen.getByText("123,000円")).toBeDefined();
    expect(screen.getByText("18,000円")).toBeDefined();
    expect(screen.getByText("2,500円")).toBeDefined();
    expect(screen.getByText("4,000円")).toBeDefined();
    expect(screen.getByText("メインカードの未払い")).toBeDefined();
    expect(screen.getByText(`${"カ".repeat(50)}の未払い`)).toBeDefined();
    expect(screen.getByText("100,000,000円")).toBeDefined();
    expect(screen.getByText("まだ引かれていない定期支出")).toBeDefined();

    // 入力（200 文字メモ・50 文字項目名）と定期支出の行
    expect(screen.getByText("メ".repeat(200))).toBeDefined();
    expect(screen.getByText("あ".repeat(50))).toBeDefined();
    expect(screen.getByText("5 件")).toBeDefined();
    expect(screen.getByText("毎月定額")).toBeDefined();
    expect(screen.getByText("まとめ払い積立")).toBeDefined();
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

  it("余剰配分・給料月なし・定期支出 0 件・カード 0 枚を描画する", () => {
    render(
      <SettlementDetailView
        settlement={makeDetail({
          payMonth: null,
          input: {
            salary: 250_000,
            extraIncome: 0,
            extraIncomeMemo: null,
            costLines: [],
            balances: { main: 0, debit: 0, suica: 0, paypay: 0, cash: 0, cards: [] },
            nextVariableBudget: 50_000,
          },
          result: {
            netBalance: 0,
            unreflectedCostTotal: 0,
            expectedNetBalance: 0,
            unrecordedAmount: 0,
            totalSweep: 62_000,
            mainRequired: 0,
            mainRemaining: 0,
            fromSavingsTotal: 0,
            savingsNet: 43_400,
            allocation: { kind: "surplus", extraRepayment: 18_600, savings: 43_400 },
          },
          budgetLeftover: {
            boxes: [
              { budgetBoxId: 1, name: "昼ごはん", leftover: 2_200 },
              { budgetBoxId: 2, name: "それ以外", leftover: 3_500 },
            ],
            unrecorded: -1_200,
            total: 4_500,
          },
          transfers: [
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
        checkingTransferId={null}
        bannerError={null}
        bannerReload={false}
        onToggleTransfer={vi.fn()}
        onBack={vi.fn()}
        onReload={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "2026年12月28日確定の精算" })).toBeDefined();
    expect(screen.getByText("余剰配分")).toBeDefined();
    expect(screen.getByText("追加返済（奨学金）")).toBeDefined();
    expect(screen.getAllByText("18,600円").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("43,400円").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("貯金から出した額")).toBeNull();
    expect(screen.queryByText("マイナス")).toBeNull();
    expect(screen.queryByText(/の未払い/)).toBeNull();
    expect(screen.getByText("確定した定期支出・臨時固定費はありません。")).toBeDefined();
  });

  it("貯金から出した額がある余剰では内訳と「貯金から」バッジを出し、赤字では「赤字補填」バッジと内訳を出す", () => {
    const { rerender } = render(
      <SettlementDetailView
        settlement={makeDetail({
          result: {
            netBalance: 0,
            unreflectedCostTotal: 0,
            expectedNetBalance: 0,
            unrecordedAmount: 0,
            totalSweep: 60_000,
            mainRequired: 145_000,
            mainRemaining: 145_000,
            fromSavingsTotal: 100_000,
            savingsNet: -60_000,
            allocation: { kind: "surplus", extraRepayment: 20_000, savings: 40_000 },
          },
          budgetLeftover: {
            boxes: [
              { budgetBoxId: 1, name: "昼ごはん", leftover: 2_200 },
              { budgetBoxId: 2, name: "それ以外", leftover: 3_500 },
            ],
            unrecorded: -1_200,
            total: 4_500,
          },
          transfers: [
            { id: 501, kind: "extra_repayment", label: "返済先", amount: 20_000, checkedAt: null },
            { id: 502, kind: "savings_withdrawal", amount: 60_000, checkedAt: null },
          ],
        })}
        checkingTransferId={null}
        bannerError={null}
        bannerReload={false}
        onToggleTransfer={vi.fn()}
        onBack={vi.fn()}
        onReload={vi.fn()}
      />,
    );

    expect(screen.getByText("貯金へ回す額").nextElementSibling?.textContent).toBe("40,000円");
    expect(screen.getByText("貯金から出した額").nextElementSibling?.textContent).toBe("100,000円");
    expect(screen.getByText("差し引き").nextElementSibling?.textContent).toBe("-60,000円");
    expect(screen.getByText("貯金から")).toBeDefined();
    expect(screen.queryByText("赤字補填")).toBeNull();

    // 赤字と重なる場合（例 4）
    rerender(
      <SettlementDetailView
        settlement={makeDetail({
          result: {
            netBalance: 0,
            unreflectedCostTotal: 0,
            expectedNetBalance: 0,
            unrecordedAmount: 0,
            totalSweep: -10_000,
            mainRequired: 145_000,
            mainRemaining: 145_000,
            fromSavingsTotal: 100_000,
            savingsNet: -110_000,
            allocation: { kind: "deficit", shortfall: 10_000 },
          },
          budgetLeftover: {
            boxes: [
              { budgetBoxId: 1, name: "昼ごはん", leftover: 2_200 },
              { budgetBoxId: 2, name: "それ以外", leftover: 3_500 },
            ],
            unrecorded: -1_200,
            total: 4_500,
          },
          transfers: [{ id: 601, kind: "savings_withdrawal", amount: 110_000, checkedAt: null }],
        })}
        checkingTransferId={null}
        bannerError={null}
        bannerReload={false}
        onToggleTransfer={vi.fn()}
        onBack={vi.fn()}
        onReload={vi.fn()}
      />,
    );

    expect(screen.getAllByText("赤字補填").length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText("貯金から出した額").nextElementSibling?.textContent).toBe("100,000円");
    expect(screen.getByText("差し引き").nextElementSibling?.textContent).toBe("-110,000円");
    expect(screen.queryByText("貯金から")).toBeNull();
  });
});
