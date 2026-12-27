import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettlementWizardView } from "./settlement-wizard-view";

afterEach(cleanup);

type WizardProps = Parameters<typeof SettlementWizardView>[0];

const readyPreview: NonNullable<WizardProps["step4"]["previewReady"]> = {
  netBalance: 118_000,
  unreflectedCostTotal: 0,
  expectedNetBalance: 120_000,
  unrecordedAmount: 2000,
  totalSweep: 45_000,
  sweepReduction: 0,
  mainRemaining: 30_000,
  mainRequired: 70_000,
  allocation: { kind: "surplus", extraRepayment: 0, savings: 45_000 },
  transfers: [
    { kind: "debit_refill", amount: 35_000 },
    { kind: "savings", amount: 45_000 },
  ],
};

const baseWizardProps = (): WizardProps => ({
  activeStep: 1,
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
        key: "rc-1",
        kind: "variable",
        recurringCostId: 1,
        costGroup: "living",
        chargeDay: 27,
        name: "電気代",
        amountText: "",
        previousAmount: 6200,
      },
      {
        key: "rc-2",
        kind: "occasional",
        recurringCostId: 2,
        costGroup: "living",
        chargeDay: 10,
        name: "水道代",
        enabled: false,
        amountText: "",
        hintPossible: true,
      },
      {
        key: "rc-3",
        kind: "fixed_or_annual",
        ruleKind: "annual_reserve",
        recurringCostId: 3,
        costGroup: "subscription",
        chargeDay: 31,
        name: "年払いクラウド",
        entryMode: "master",
        amountText: "1000",
        masterAmount: 1000,
        renewalReminder: true,
      },
    ],
    rowErrors: {},
    unconfirmedCount: 1,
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
    onAdhocNameChange: vi.fn(),
    onAdhocAmountChange: vi.fn(),
    onAddAdhoc: vi.fn(),
    onRemoveAdhoc: vi.fn(),
  },
  step3: {
    recentCharges: [],
    onChargeUnreflectedChange: () => undefined,
    places: { main: "", debit: "", suica: "", paypay: "", cash: "" },
    placeErrors: {},
    cards: [
      {
        cardId: 7,
        name: "メインカード",
        savedTotal: null,
        billedText: "",
        pendingText: "",
        billedError: null,
        pendingError: null,
      },
      {
        cardId: 8,
        name: "カ".repeat(50),
        savedTotal: 12_000,
        billedText: "",
        pendingText: "",
        billedError: null,
        pendingError: "未確定の欄のエラー",
      },
    ],
    stale: false,
    cardsChanged: false,
    onPlaceChange: vi.fn(),
    onCardChange: vi.fn(),
  },
  step4: {
    blockingItems: [],
    previewReady: readyPreview,
    sweepRule: { kind: "savings_only" },
    canComplete: true,
  },
  step5: null,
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
  it("集中シェル（ボトムバーなし）で Step 1 / 5 を描画し、臨時収入に返金・立替の入金を案内する", () => {
    const props = baseWizardProps();
    render(<SettlementWizardView {...props} />);

    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByRole("heading", { name: "収入の確認" })).toBeDefined();
    expect(screen.getByText("Step 1 / 5")).toBeDefined();
    expect(screen.getByText("基本設定の目安を入れています。実際の額に直せます。")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /臨時収入を追加する/ }));
    expect(screen.getByText("返金や立替分の入金もここに入れます。")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "中断" }));
    expect(props.onInterrupt).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Step 3" }));
    expect(props.onSelectStep).toHaveBeenCalledWith(3);
  });

  it("Step 2 で各行に引き落とし日を出し、臨時固定費に「支払い済みのもの」と添える", () => {
    render(<SettlementWizardView {...baseWizardProps()} activeStep={2} />);

    expect(screen.getByText("未確定の項目：あと 1 件")).toBeDefined();
    expect(screen.getByText("27日")).toBeDefined();
    expect(screen.getByText(/^10日・今月なし/)).toBeDefined();
    expect(screen.getByText("今月請求の可能性あり")).toBeDefined();
    expect(screen.getByText("更新月リマインド：年払いクラウド")).toBeDefined();
    expect(
      screen.getByText(
        "単発の固定支出（冠婚葬祭など）。今回の期間中に支払い済みのものを入れます。",
      ),
    ).toBeDefined();
    expect(screen.getByText("確定後の見込みは Step 4 で表示されます。")).toBeDefined();
  });

  it("Step 3 は振替の前に写す案内を常に出し、開閉式補足・stale・cardsChanged・カード欄を出す", () => {
    const props = baseWizardProps();
    const { rerender } = render(<SettlementWizardView {...props} activeStep={3} />);

    expect(screen.getByRole("heading", { name: "残高を写す" })).toBeDefined();
    expect(screen.getByText("振替の前に写してください")).toBeDefined();
    expect(screen.getByText("後に写すと、振替額が記録漏れに見えます。")).toBeDefined();
    expect(screen.queryByText(/今の残高を写し直してください/)).toBeNull();
    expect(screen.queryByText(/カードの欄を確かめてください/)).toBeNull();
    expect(screen.getByText("銀行アプリなどの残高を写します（空欄は 0 円）。")).toBeDefined();

    // 「今の残高」の開閉式補足
    const staleBalanceBtn = screen.getByRole("button", { name: "少し前の残高を写すとき" });
    expect(staleBalanceBtn.getAttribute("aria-expanded")).toBe("false");
    const staleBalancePanelId = staleBalanceBtn.getAttribute("aria-controls");
    expect(staleBalancePanelId).toBeTruthy();
    expect(screen.queryByText(/メンテナンス中などで少し前の残高でも/)).toBeNull();
    fireEvent.click(staleBalanceBtn);
    expect(staleBalanceBtn.getAttribute("aria-expanded")).toBe("true");
    const staleBalancePanel = document.getElementById(staleBalancePanelId ?? "");
    if (staleBalancePanel === null) {
      throw new Error("staleBalancePanel not found");
    }
    expect(
      within(staleBalancePanel).getByText("メンテナンス中などで少し前の残高でも構いません。"),
    ).toBeDefined();
    expect(
      within(staleBalancePanel).getByText("使っていない場所は空欄（0 円）のままで構いません。"),
    ).toBeDefined();
    fireEvent.click(staleBalanceBtn);
    expect(staleBalanceBtn.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText(/メンテナンス中などで少し前の残高でも/)).toBeNull();

    for (const label of ["メイン口座", "デビット口座", "Suica", "PayPay", "現金"]) {
      expect(screen.getByLabelText(label)).toBeDefined();
    }
    // カードごとに 2 つの欄を出し、足し算はさせない
    const mainCard = within(screen.getByRole("group", { name: "メインカード" }));
    const savedCard = within(screen.getByRole("group", { name: "カ".repeat(50) }));
    expect(
      screen.getByText("写した残高からまだ引かれていない額を入れます（足し算は自動）。"),
    ).toBeDefined();

    // 「カードの未払い」の開閉式補足
    const cardRolloverBtn = screen.getByRole("button", {
      name: "次回請求額が翌月分に変わったとき",
    });
    expect(cardRolloverBtn.getAttribute("aria-expanded")).toBe("false");
    const cardRolloverPanelId = cardRolloverBtn.getAttribute("aria-controls");
    expect(cardRolloverPanelId).toBeTruthy();
    expect(screen.queryByText(/翌月分に変わっていたら/)).toBeNull();
    fireEvent.click(cardRolloverBtn);
    expect(cardRolloverBtn.getAttribute("aria-expanded")).toBe("true");
    const cardRolloverPanel = document.getElementById(cardRolloverPanelId ?? "");
    if (cardRolloverPanel === null) {
      throw new Error("cardRolloverPanel not found");
    }
    expect(
      within(cardRolloverPanel).getByText(
        "引かれる前に「次回請求額」が翌月分に変わっていたら、今月分も足して入れます。",
      ),
    ).toBeDefined();
    expect(within(cardRolloverPanel).getByText(/アプリが足します/)).toBeDefined();
    fireEvent.click(cardRolloverBtn);
    expect(cardRolloverBtn.getAttribute("aria-expanded")).toBe("false");

    expect(mainCard.queryByText(/前に写した合計/)).toBeNull();
    expect(mainCard.getByLabelText("次回請求額").getAttribute("placeholder")).toBe("0");
    // 前に写した合計しか分からないカードは、合計を文で見せ、欄には「0」を見せない
    expect(
      savedCard.getByText("前に写した合計：12,000円（同じなら空欄。直すときは両方入力）"),
    ).toBeDefined();
    expect(savedCard.getByLabelText("次回請求額").getAttribute("placeholder")).toBeNull();
    expect(savedCard.getByRole("alert").textContent).toBe("未確定の欄のエラー");
    // 計算結果はこのステップでは出さない
    expect(screen.queryByText(/＝ 記録漏れ/)).toBeNull();

    fireEvent.change(screen.getByLabelText("Suica"), { target: { value: "2500" } });
    expect(props.step3.onPlaceChange).toHaveBeenCalledWith("suica", "2500");
    fireEvent.change(mainCard.getByLabelText("次回請求額"), { target: { value: "30000" } });
    expect(props.step3.onCardChange).toHaveBeenCalledWith(7, "billed", "30000");
    fireEvent.change(mainCard.getByLabelText("未確定の利用額"), { target: { value: "15000" } });
    expect(props.step3.onCardChange).toHaveBeenCalledWith(7, "pending", "15000");

    rerender(
      <SettlementWizardView
        {...props}
        activeStep={3}
        step3={{
          ...props.step3,
          stale: true,
          cardsChanged: true,
          cards: [],
          placeErrors: { main: "0 円以上 1 億円以下の整数で入れてください（例：120,000）。" },
        }}
      />,
    );
    expect(screen.getByText(/今の残高を写し直してください/)).toBeDefined();
    expect(screen.getByText(/カードの欄を確かめてください/)).toBeDefined();
    expect(screen.getByText("使っているカードはありません。")).toBeDefined();
    expect(screen.getByText(/例：120,000/)).toBeDefined();
  });

  it("Step 3 で、引き落とし日を過ぎたばかりの定期支出を、日付と額を付けて選ばせる。無ければ欄を出さない", () => {
    const onChange = vi.fn();
    const baseProps = baseWizardProps();
    const step3 = { ...baseProps.step3, onChargeUnreflectedChange: onChange };
    const { rerender } = render(
      <SettlementWizardView {...baseProps} activeStep={3} step3={step3} />,
    );
    expect(screen.queryByText("まだ引かれていない定期支出")).toBeNull();
    rerender(
      <SettlementWizardView
        {...baseProps}
        activeStep={3}
        step3={{
          ...step3,
          recentCharges: [
            {
              recurringCostId: 1,
              name: "奨学金",
              chargedOn: "2026-12-27",
              amount: 10_000,
              unreflected: true,
            },
            {
              recurringCostId: 2,
              name: "電気代",
              chargedOn: "2026-12-28",
              amount: null,
              unreflected: false,
            },
          ],
        }}
      />,
    );
    expect(
      screen.getByText("写した残高からまだ引かれていないものをオンにします（引き算は自動）。"),
    ).toBeDefined();
    const holidayBtn = screen.getByRole("button", { name: "土日祝やカード払いのとき" });
    expect(holidayBtn.getAttribute("aria-expanded")).toBe("false");
    const holidayPanelId = holidayBtn.getAttribute("aria-controls");
    expect(holidayPanelId).toBeTruthy();
    expect(screen.queryByText(/引き落とし日が土日祝なら/)).toBeNull();
    fireEvent.click(holidayBtn);
    expect(holidayBtn.getAttribute("aria-expanded")).toBe("true");
    const holidayPanel = document.getElementById(holidayPanelId ?? "");
    if (holidayPanel === null) {
      throw new Error("holidayPanel not found");
    }
    expect(
      within(holidayPanel).getByText(
        "引き落とし日が土日祝なら、次の平日に引かれることがあります。",
      ),
    ).toBeDefined();
    expect(
      within(holidayPanel).getByText(
        "カード払いの項目は、カードのアプリにまだ出ていなければオンにします。",
      ),
    ).toBeDefined();

    expect(screen.getByText("引き落とし日 12月27日(日)・10,000円")).toBeTruthy();
    expect(screen.getByText("引き落とし日 12月28日(月)・金額は未確定")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "奨学金" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("switch", { name: "電気代" }));
    expect(onChange).toHaveBeenCalledWith(2, true);
  });

  it("Step 4 の見込みで、記録漏れの式・メイン口座に残す額・振替リストを出し、確定ボタンを押せる", () => {
    const props = baseWizardProps();
    render(<SettlementWizardView {...props} activeStep={4} />);

    expect(screen.getByRole("heading", { name: "見込みの確認" })).toBeDefined();
    expect(
      screen.getByText("見込み +120,000円 − 写した正味残高 +118,000円 ＝ 記録漏れ +2,000円"),
    ).toBeDefined();
    expect(screen.getByText("記録しなかった支出として、今月の変動費に入れます。")).toBeDefined();
    expect(screen.queryByText(/記録の重複・返金/)).toBeNull();
    expect(screen.getByText("+45,000円")).toBeDefined();
    expect(screen.queryByText(/減らしました/)).toBeNull();
    expect(screen.queryByText(/まだ引かれていない定期支出/)).toBeNull();
    expect(screen.getByText("+30,000円")).toBeDefined();
    expect(screen.getByText("70,000円")).toBeDefined();
    expect(screen.getByText("メイン口座 → デビット口座")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "精算を確定する" }));
    expect(props.onNext).toHaveBeenCalledOnce();
  });

  it("Step 4 で、マイナスの記録漏れ・減らした額・赤字補填を描画する", () => {
    const props = baseWizardProps();
    render(
      <SettlementWizardView
        {...props}
        activeStep={4}
        step4={{
          ...props.step4,
          previewReady: {
            ...readyPreview,
            expectedNetBalance: 100_000,
            netBalance: 103_000,
            unreflectedCostTotal: 10_000,
            unrecordedAmount: -3000,
            totalSweep: -15_000,
            sweepReduction: 12_000,
            mainRemaining: -1_000,
            allocation: { kind: "deficit", shortfall: 15_000 },
            transfers: [],
          },
        }}
      />,
    );

    expect(screen.getByText(/＝ 記録漏れ -3,000円/)).toBeDefined();
    expect(screen.getByText("まだ引かれていない定期支出：− 10,000円")).toBeDefined();
    expect(
      screen.getByText("記録の重複・返金・臨時収入の入れ忘れなどの可能性があります。"),
    ).toBeDefined();
    expect(screen.getByText("赤字補填")).toBeDefined();
    expect(screen.getByText(/来月枠は削らず貯金口座から補填します/)).toBeDefined();
    expect(
      screen.getByText(
        "カード未払い・未引き落とし分をメイン口座に残すため、12,000円 減らしました。",
      ),
    ).toBeDefined();
    expect(screen.getByText("-1,000円")).toBeDefined();
    expect(screen.getByText("振替が必要な項目はありません（すべて 0 円です）。")).toBeDefined();
  });

  it("Step 4 の確定できない理由は、各ステップへのジャンプと再読み込みを出し、確定ボタンを無効にする", () => {
    const props = baseWizardProps();
    render(
      <SettlementWizardView
        {...props}
        activeStep={4}
        step4={{
          blockingItems: [
            { message: "今月の給料が未入力です（Step 1）。", targetStep: 1 },
            { message: "残高とカードの未払いが未入力です（Step 3）。", targetStep: 3 },
            { message: "別の操作で精算状態が変わりました。", targetStep: null },
          ],
          previewReady: null,
          sweepRule: { kind: "savings_only" },
          canComplete: false,
        }}
      />,
    );

    expect(screen.getByText("まだ精算を確定できません")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Step 3 へ" }));
    expect(props.onSelectStep).toHaveBeenCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));
    expect(props.onReload).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "精算を確定する" }).hasAttribute("disabled")).toBe(
      true,
    );
  });

  it("Step 5 でまとめ（記録漏れ・総スイープ額・来月の枠・メイン口座に残る額）とチェックリストを描画する", () => {
    const props = baseWizardProps();
    const onToggleTransfer = vi.fn();
    const onOpenUndo = vi.fn();
    render(
      <SettlementWizardView
        {...props}
        activeStep={5}
        step5={{
          unrecordedAmount: 2000,
          totalSweep: 45_000,
          nextVariableBudget: 50_000,
          mainRemaining: 30_000,
          allocation: { kind: "surplus", extraRepayment: 0, savings: 45_000 },
          transfers: [
            { id: 101, kind: "debit_refill", amount: 35_000, checkedAt: null },
            { id: 102, kind: "savings", amount: 45_000, checkedAt: "2026-12-25T09:00:00.000Z" },
          ],
          checkingTransferId: null,
          onToggleTransfer,
          onOpenUndo,
        }}
      />,
    );

    expect(screen.getByText("Step 5 / 5")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Step 1" })).toBeNull();
    expect(screen.getByText("今月の精算を確定しました")).toBeDefined();
    expect(screen.getByText("+2,000円")).toBeDefined();
    expect(screen.getByText("50,000円")).toBeDefined();
    expect(screen.getByText("+30,000円")).toBeDefined();
    expect(screen.getByText("1 / 2 件完了")).toBeDefined();
    expect(
      screen.getByText(
        "チェックは自動保存されます。チェックした分は、次回精算の「前回の外への振替」に使います。",
      ),
    ).toBeDefined();
    expect(
      screen.getByText("次のサイクルに支出を記録する前なら、下書きへ戻せます。"),
    ).toBeDefined();

    fireEvent.click(screen.getByRole("checkbox", { name: /メイン口座 → デビット口座/ }));
    expect(onToggleTransfer).toHaveBeenCalledWith(101, true);
    fireEvent.click(screen.getByRole("button", { name: "直近の精算を取り消す" }));
    expect(onOpenUndo).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "精算一覧へ" }));
    expect(props.onInterrupt).toHaveBeenCalledOnce();
  });

  it("記録漏れだけの確認ダイアログに、額と原因の候補を出す", () => {
    const props = baseWizardProps();
    render(
      <SettlementWizardView
        {...props}
        activeStep={4}
        completeConfirm={{
          lowVariableWarnings: [],
          samePayPeriod: false,
          unrecordedAmount: 8000,
          chargeTodayNames: [],
        }}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "記録漏れが +8,000円 あります" });
    for (const cause of [
      "支出の記録のし忘れ",
      "臨時収入の入れ忘れ",
      "引き落としのずれ（「残高を写す」でオンにできます）",
      "カード明細の反映遅れ",
    ]) {
      expect(within(dialog).getByText(`原因の候補：${cause}`)).toBeDefined();
    }
    fireEvent.click(within(dialog).getByRole("button", { name: "戻って直す" }));
    expect(props.onCancelCompleteDialog).toHaveBeenCalledOnce();
    fireEvent.click(within(dialog).getByRole("button", { name: "このまま確定する" }));
    expect(props.onConfirmCompleteDialog).toHaveBeenCalledOnce();
  });

  it("確認の理由が 3 つ同時のダイアログは、すべての理由を一覧にする", () => {
    render(
      <SettlementWizardView
        {...baseWizardProps()}
        activeStep={4}
        completeConfirm={{
          lowVariableWarnings: [{ recurringCostId: 1, name: "電気代", amount: 0, previous: 6200 }],
          samePayPeriod: true,
          unrecordedAmount: -1500,
          chargeTodayNames: [],
        }}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "確定の前に確かめてください" });
    expect(within(dialog).getByText("電気代：今回 0円（前回 6,200円）")).toBeDefined();
    expect(
      within(dialog).getByText("前回の精算から給料日を迎えていません（同じ給料期間の再精算）"),
    ).toBeDefined();
    expect(within(dialog).getByText("記録漏れ：-1,500円")).toBeDefined();
  });

  it("定期支出の引き落とし日当日のダイアログに、反映を確かめる案内と項目名を出す（Issue #122）", () => {
    const props = baseWizardProps();
    const { rerender } = render(
      <SettlementWizardView
        {...props}
        activeStep={4}
        completeConfirm={{
          lowVariableWarnings: [],
          samePayPeriod: false,
          unrecordedAmount: null,
          chargeTodayNames: ["年払いクラウド", "車検"],
        }}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "今日は定期支出の引き落とし日です" });
    expect(
      within(dialog).getByText(
        "今日の引き落としは済んだものとして計算します。残高に未反映なら「残高を写す」で「まだ引かれていない」をオンにしてください。",
      ),
    ).toBeDefined();
    expect(within(dialog).getByText("今日が引き落とし日：年払いクラウド")).toBeDefined();
    expect(within(dialog).getByText("今日が引き落とし日：車検")).toBeDefined();

    rerender(
      <SettlementWizardView
        {...props}
        activeStep={4}
        completeConfirm={{
          lowVariableWarnings: [],
          samePayPeriod: false,
          unrecordedAmount: 8000,
          chargeTodayNames: ["年払いクラウド"],
        }}
      />,
    );
    const both = screen.getByRole("dialog", { name: "確定の前に確かめてください" });
    expect(within(both).getByText("記録漏れ：+8,000円")).toBeDefined();
    expect(
      within(both).getByText(
        "今日の引き落としは済んだものとして計算します。残高に未反映なら「残高を写す」で「まだ引かれていない」をオンにしてください。",
      ),
    ).toBeDefined();
    expect(within(both).getByText("今日が引き落とし日：年払いクラウド")).toBeDefined();
  });

  it("開始時・取り消し・破棄の確認ダイアログを扱う", () => {
    const props = baseWizardProps();
    render(<SettlementWizardView {...props} startConfirmOpen={true} />);
    fireEvent.click(screen.getByRole("button", { name: "理解して精算を続ける" }));
    expect(props.onConfirmStartSamePayPeriod).toHaveBeenCalledOnce();
    cleanup();

    render(<SettlementWizardView {...props} undoConfirmOpen={true} />);
    fireEvent.click(screen.getByRole("button", { name: "取り消して下書きへ戻す" }));
    expect(props.onConfirmUndo).toHaveBeenCalledOnce();
    cleanup();

    render(<SettlementWizardView {...props} discardConfirmOpen={true} />);
    fireEvent.click(screen.getByRole("button", { name: "破棄して移動する" }));
    expect(props.onConfirmDiscard).toHaveBeenCalledOnce();
  });
});
