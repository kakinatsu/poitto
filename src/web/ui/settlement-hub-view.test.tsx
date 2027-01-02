import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type SettlementHubHistoryItem, SettlementHubView } from "./settlement-hub-view";

afterEach(cleanup);

const baseProps = () => ({
  settlementTargetDate: "2026-12-28",
  settlementDue: false,
  settlementNotice: false,
  draftStep: null,
  fromSavingsTotal: 0,
  latest: null,
  history: [],
  checkingTransferId: null,
  undoing: false,
  undoConfirmOpen: false,
  bannerError: null,
  bannerReload: false,
  onNavigateTab: vi.fn(),
  onQuickRecord: vi.fn(),
  onStartOrResumeWizard: vi.fn(),
  onOpenDetail: vi.fn(),
  onToggleLatestTransfer: vi.fn(),
  onOpenUndo: vi.fn(),
  onConfirmUndo: vi.fn(),
  onCancelUndo: vi.fn(),
  onReload: vi.fn(),
});

const makeHistoryItems = (): readonly SettlementHubHistoryItem[] => [
  {
    id: 12,
    cycleId: 3,
    completedAt: "2026-12-27T15:00:00.000Z",
    payMonth: { year: 2026, month: 12 },
    unrecordedAmount: -3000,
    budgetLeftoverTotal: -2300,
    totalSweep: -15_000,
    allocationKind: "deficit",
    transfers: [
      { id: 201, kind: "savings_withdrawal", amount: 15_000, checkedAt: null },
      { id: 202, kind: "debit_refill", amount: 35_000, checkedAt: "2026-12-28T01:00:00.000Z" },
    ],
  },
  {
    id: 11,
    cycleId: 2,
    completedAt: "2026-11-27T05:00:00.000Z",
    payMonth: { year: 2026, month: 11 },
    unrecordedAmount: 2000,
    budgetLeftoverTotal: 4500,
    totalSweep: 100_000_000_000,
    allocationKind: "surplus",
    transfers: [
      {
        id: 101,
        kind: "extra_repayment",
        label: "あ".repeat(50),
        amount: 40_000,
        checkedAt: "2026-11-27T06:00:00.000Z",
      },
    ],
  },
  {
    id: 10,
    cycleId: 1,
    completedAt: "2026-10-27T05:00:00.000Z",
    payMonth: null,
    unrecordedAmount: 0,
    budgetLeftoverTotal: 0,
    totalSweep: 0,
    allocationKind: "surplus",
    transfers: [],
  },
];

describe("SettlementHubView（ui-design §6.7 精算ハブ＆履歴一覧 UI）", () => {
  it("下書きなし・履歴 0 件の空状態と通常シェルのナビゲーションを描画する", () => {
    const props = baseProps();
    render(<SettlementHubView {...props} />);

    expect(screen.getByRole("navigation", { name: "メインナビゲーション" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "精算" })).toBeDefined();
    expect(screen.getByText(/精算目安は 12\/28 です/)).toBeDefined();
    expect(screen.getByText("完了した精算はまだありません")).toBeDefined();
    expect(screen.queryByText("貯金から出した額（累計）")).toBeNull();
    expect(screen.queryByText("最新の振替チェックリスト")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "今月の精算をはじめる" }));
    expect(props.onStartOrResumeWizard).toHaveBeenCalledOnce();
  });

  it("貯金から出した額（累計）は 1 円以上のときだけ出し、余剰時の savings_withdrawal は「貯金から」バッジにする", () => {
    const props = baseProps();
    const surplusWithdrawal: SettlementHubHistoryItem = {
      id: 20,
      cycleId: 4,
      completedAt: "2026-12-27T15:00:00.000Z",
      payMonth: { year: 2026, month: 12 },
      unrecordedAmount: 0,
      budgetLeftoverTotal: 800,
      totalSweep: 60_000,
      allocationKind: "surplus",
      transfers: [{ id: 301, kind: "savings_withdrawal", amount: 60_000, checkedAt: null }],
    };
    render(
      <SettlementHubView
        {...props}
        fromSavingsTotal={110_000}
        latest={surplusWithdrawal}
        history={[surplusWithdrawal]}
      />,
    );
    expect(screen.getByText("貯金から出した額（累計）").nextElementSibling?.textContent).toBe(
      "110,000円",
    );
    expect(screen.getByText("貯金から")).toBeDefined();
    expect(screen.queryByText("赤字補填")).toBeNull();
  });

  it("下書きあり・精算時期バッジ・最新チェックリスト・履歴一覧・エラーバナーを描画し操作できる", () => {
    const history = makeHistoryItems();
    const props = baseProps();
    render(
      <SettlementHubView
        {...props}
        settlementDue={true}
        settlementNotice={true}
        draftStep={4}
        latest={history[0] ?? null}
        history={history}
        bannerError="別の更新と重なりました。"
        bannerReload={true}
      />,
    );

    expect(screen.getByText("下書きあり")).toBeDefined();
    expect(screen.getByText("精算時期")).toBeDefined();
    expect(screen.getByText("（確認が必要）")).toBeDefined();
    expect(screen.getByRole("button", { name: "下書きから再開する（Step 4 / 5）" })).toBeDefined();

    // エラーバナーと再読み込み
    expect(screen.getByRole("alert").textContent).toContain("別の更新と重なりました。");
    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(props.onReload).toHaveBeenCalledOnce();

    // 最新チェックリスト（未完了 1 件）と操作
    expect(screen.getByText("未完了 1 件")).toBeDefined();
    fireEvent.click(screen.getByRole("checkbox", { name: /貯金口座 → メイン口座/ }));
    expect(props.onToggleLatestTransfer).toHaveBeenCalledWith(12, 201, true);

    fireEvent.click(screen.getByRole("button", { name: "詳細を見る" }));
    expect(props.onOpenDetail).toHaveBeenCalledWith(12);

    // 履歴一覧（赤字・50文字返済先の余剰・収支ゼロ・振替0件・JST 日付）
    expect(screen.getByText("3 件")).toBeDefined();
    expect(screen.getByText("最新")).toBeDefined();
    expect(screen.getAllByText("赤字補填").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("余剰配分")).toBeDefined();
    expect(screen.getByText("収支ゼロ")).toBeDefined();
    expect(screen.getByText("振替 1/2")).toBeDefined();
    expect(screen.getByText("振替完了 1/1")).toBeDefined();
    expect(screen.getByText("振替なし")).toBeDefined();
    // 見出しは給料月と確定日（#105 補足）。給料月が無い精算は確定日だけで示す
    expect(screen.getAllByText("2026年12月分（12月28日確定）").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("2026年10月27日確定の精算")).toBeDefined();
    expect(screen.getAllByText("記録漏れ -3,000円").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("記録漏れ +2,000円")).toBeDefined();
    expect(screen.getByText("+100,000,000,000円")).toBeDefined();
    // 予算の余り：合計だけを、超過・余り・0 円で出し分ける
    expect(screen.getByText("-2,300円").parentElement?.textContent).toBe("予算の超過 -2,300円");
    expect(screen.getByText("+4,500円").parentElement?.textContent).toBe("予算の余り +4,500円");
    expect(screen.getByText("0円", { selector: "strong" }).parentElement?.textContent).toBe(
      "予算の余り 0円",
    );

    fireEvent.click(screen.getByRole("button", { name: /2026年11月分（11月27日確定）/ }));
    expect(props.onOpenDetail).toHaveBeenCalledWith(11);

    fireEvent.click(screen.getByRole("button", { name: "直近の精算を取り消す" }));
    expect(props.onOpenUndo).toHaveBeenCalledOnce();
  });

  it("直近精算取り消しダイアログの確認・中止と処理中のボタン無効化を描画する", () => {
    const history = makeHistoryItems();
    const props = baseProps();
    const { rerender } = render(
      <SettlementHubView
        {...props}
        latest={history[0] ?? null}
        history={history}
        undoConfirmOpen={true}
      />,
    );

    expect(screen.getByRole("dialog", { name: "直近の精算を取り消しますか？" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(props.onCancelUndo).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "取り消して下書きへ戻す" }));
    expect(props.onConfirmUndo).toHaveBeenCalledOnce();

    rerender(
      <SettlementHubView
        {...props}
        latest={history[0] ?? null}
        history={history}
        undoConfirmOpen={true}
        undoing={true}
      />,
    );
    expect(screen.getByRole("button", { name: "取り消しています…" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(
      screen.getByRole("button", { name: "今月の精算をはじめる" }).hasAttribute("disabled"),
    ).toBe(true);
  });
});
