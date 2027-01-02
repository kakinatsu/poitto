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
  fromSavingsTotal: 0,
  savingsNet: 45_000,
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
    fireEvent.click(screen.getByRole("button", { name: /臨時収入を追加する/ }));
    expect(screen.getByText(/返金や立替分の入金も/)).toBeDefined();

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
    expect(screen.getByText("今月引き落とし：年払いクラウド")).toBeDefined();
    expect(screen.getByText(/今回の期間中に支払い済みのものを入れます/)).toBeDefined();
    expect(screen.getByText("確定後の見込みは Step 4 で表示されます。")).toBeDefined();
  });

  it("Step 3 は最上部 1 行警告・条件別の警告位置・カードごとの欄（再開時の折りたたみ含む）を扱う", () => {
    const props = baseWizardProps();
    const { rerender } = render(<SettlementWizardView {...props} activeStep={3} />);

    expect(screen.getByRole("heading", { name: "残高を写す" })).toBeDefined();
    expect(screen.getByText("振替をする前に写す（後だと記録漏れに見えます）")).toBeDefined();
    expect(screen.queryByText(/今の残高とカードの未払いを確かめ直してください/)).toBeNull();
    expect(screen.queryByText(/カードが変更されました/)).toBeNull();
    expect(screen.queryByText(/カードが追加・アーカイブされました/)).toBeNull();
    for (const label of ["メイン口座", "デビット口座", "Suica", "PayPay", "現金"]) {
      expect(screen.getByLabelText(label)).toBeDefined();
    }
    // 新規のカードは 2 つの欄を展開して出し、再開時の文言は出さない
    const mainCard = within(screen.getByRole("group", { name: "メインカード" }));
    expect(mainCard.queryByText(/この下書きで写した合計/)).toBeNull();
    expect(mainCard.getByLabelText("次回請求額").getAttribute("placeholder")).toBe("0");
    expect(mainCard.getByLabelText("未確定の利用額").getAttribute("placeholder")).toBe("0");
    // エラーがある再開カードは最初から展開されてエラーが見える
    const savedErrorCard = within(screen.getByRole("group", { name: "カ".repeat(50) }));
    expect(
      savedErrorCard.getByText(/この下書きで写した合計 12,000円・直すときは 2 欄とも入力/),
    ).toBeDefined();
    expect(savedErrorCard.getByLabelText("次回請求額").getAttribute("placeholder")).toBeNull();
    expect(savedErrorCard.getByRole("alert").textContent).toBe("未確定の欄のエラー");
    expect(savedErrorCard.queryByRole("button", { name: "やめる" })).toBeNull();
    // 計算結果はこのステップでは出さない
    expect(screen.queryByText(/＝ 記録漏れ/)).toBeNull();

    fireEvent.change(screen.getByLabelText("Suica"), { target: { value: "2500" } });
    expect(props.step3.onPlaceChange).toHaveBeenCalledWith("suica", "2500");
    fireEvent.change(mainCard.getByLabelText("次回請求額"), { target: { value: "30000" } });
    expect(props.step3.onCardChange).toHaveBeenCalledWith(7, "billed", "30000");
    fireEvent.change(mainCard.getByLabelText("未確定の利用額"), { target: { value: "15000" } });
    expect(props.step3.onCardChange).toHaveBeenCalledWith(7, "pending", "15000");

    // stale 時は「今の残高」内に残高・カードの確認警告が出る（カード 0 枚時はカード欄に stale 警告は出さない）。
    // cardsChanged は最上部と「カードの未払い」内の両方に出る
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
    const balancesSection = screen.getByRole("heading", { name: "今の残高" }).closest("section");
    const cardsSection = screen.getByRole("heading", { name: "カードの未払い" }).closest("section");
    expect(balancesSection).not.toBeNull();
    expect(cardsSection).not.toBeNull();
    if (balancesSection !== null) {
      expect(
        within(balancesSection).getByText(/今の残高とカードの未払いを確かめ直してください/),
      ).toBeDefined();
    }
    expect(
      screen.getByText("カードが変更されました。下の「カードの未払い」を確かめてください。"),
    ).toBeDefined();
    if (cardsSection !== null) {
      expect(within(cardsSection).queryByText(/カードの未払いも確かめ直してください/)).toBeNull();
      expect(
        within(cardsSection).getByText(
          "カードが追加・アーカイブされました。下の欄を確かめてください。",
        ),
      ).toBeDefined();
    }
    expect(screen.getByText("使っているカードはありません。")).toBeDefined();
    expect(screen.getByText(/例：120,000/)).toBeDefined();
  });

  it("Step 3 の下書き再開カードは 1 行に折りたたみ、「入れ直す」⇔「やめる」で開閉できる", () => {
    const baseProps = baseWizardProps();
    render(
      <SettlementWizardView
        {...baseProps}
        activeStep={3}
        step3={{
          ...baseProps.step3,
          cards: [
            {
              cardId: 9,
              name: "楽天カード",
              savedTotal: 50_500,
              billedText: "",
              pendingText: "",
              billedError: null,
              pendingError: null,
            },
          ],
        }}
      />,
    );

    const card = within(screen.getByRole("group", { name: "楽天カード" }));
    expect(card.getByText("この下書きで写した合計 50,500円（変更なければそのまま）")).toBeDefined();
    expect(card.queryByLabelText("次回請求額")).toBeNull();

    fireEvent.click(card.getByRole("button", { name: "入れ直す" }));
    expect(card.getByLabelText("次回請求額").getAttribute("placeholder")).toBeNull();
    expect(card.getByLabelText("未確定の利用額")).toBeDefined();
    expect(
      card.getByText("この下書きで写した合計 50,500円・直すときは 2 欄とも入力（なければ 0）"),
    ).toBeDefined();

    fireEvent.click(card.getByRole("button", { name: "やめる" }));
    expect(card.queryByLabelText("次回請求額")).toBeNull();
    expect(card.getByText("この下書きで写した合計 50,500円（変更なければそのまま）")).toBeDefined();
  });

  it("Step 3 の stale 時は、savedTotal があるカードも最初から展開して「やめる」を出さず、両欄で確かめ直しを案内する", () => {
    const baseProps = baseWizardProps();
    render(
      <SettlementWizardView
        {...baseProps}
        activeStep={3}
        step3={{
          ...baseProps.step3,
          stale: true,
          cards: [
            {
              cardId: 9,
              name: "楽天カード",
              savedTotal: 50_500,
              billedText: "",
              pendingText: "",
              billedError: null,
              pendingError: null,
            },
          ],
        }}
      />,
    );

    const balancesSection = screen.getByRole("heading", { name: "今の残高" }).closest("section");
    const cardsSection = screen.getByRole("heading", { name: "カードの未払い" }).closest("section");
    expect(balancesSection).not.toBeNull();
    expect(cardsSection).not.toBeNull();
    if (balancesSection !== null) {
      expect(
        within(balancesSection).getByText(
          "残高を写したあとに支出が変更されました。今の残高とカードの未払いを確かめ直してください。",
        ),
      ).toBeDefined();
    }
    if (cardsSection !== null) {
      expect(
        within(cardsSection).getByText(
          "残高を写したあとに支出が変更されました。カードの未払いも確かめ直してください。",
        ),
      ).toBeDefined();
    }

    const card = within(screen.getByRole("group", { name: "楽天カード" }));
    expect(card.getByLabelText("次回請求額").getAttribute("placeholder")).toBeNull();
    expect(card.getByLabelText("未確定の利用額")).toBeDefined();
    expect(card.queryByRole("button", { name: "入れ直す" })).toBeNull();
    expect(card.queryByRole("button", { name: "やめる" })).toBeNull();
    expect(
      card.getByText("この下書きで写した合計 50,500円・直すときは 2 欄とも入力（なければ 0）"),
    ).toBeDefined();
  });

  it("Step 3 で各欄の「？」ボタンから該当欄だけのシートを開き、Escape と閉じるボタンで閉じられる", () => {
    const baseProps = baseWizardProps();
    render(
      <SettlementWizardView
        {...baseProps}
        activeStep={3}
        step3={{
          ...baseProps.step3,
          recentCharges: [
            {
              recurringCostId: 1,
              name: "奨学金",
              chargedOn: "2026-12-27",
              amount: 10_000,
              unreflected: true,
            },
          ],
        }}
      />,
    );

    // 今の残高
    fireEvent.click(screen.getByRole("button", { name: "今の残高の写し方を見る" }));
    const balDialog = screen.getByRole("dialog", { name: "今の残高の写し方" });
    expect(balDialog.getAttribute("aria-modal")).toBe("true");
    expect(within(balDialog).getByText("少し前の残高をそのまま写して構いません。")).toBeDefined();
    expect(within(balDialog).queryByText(/次回請求額/)).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    // まだ引かれていない定期支出（カード払い注意は画面上に出すためシートに含めない）
    fireEvent.click(screen.getByRole("button", { name: "まだ引かれていない定期支出の説明を見る" }));
    const chargeDialog = screen.getByRole("dialog", { name: "まだ引かれていない定期支出" });
    expect(within(chargeDialog).getByText(/引き算しなくて大丈夫/)).toBeDefined();
    expect(within(chargeDialog).queryByText(/カード払い/)).toBeNull();
    const closeButtons = within(chargeDialog).getAllByRole("button", { name: "閉じる" });
    const headerClose = closeButtons[0];
    expect(headerClose).toBeDefined();
    if (headerClose !== undefined) fireEvent.click(headerClose);
    expect(screen.queryByRole("dialog")).toBeNull();

    // カードの未払い
    fireEvent.click(screen.getByRole("button", { name: "カードの未払いの写し方を見る" }));
    const cardDialog = screen.getByRole("dialog", { name: "カードの未払いの写し方" });
    expect(
      within(cardDialog).getByText("写した残高から、まだ引かれていない額を入れます。"),
    ).toBeDefined();
    expect(within(cardDialog).getByText(/2 欄の足し算はアプリがします/)).toBeDefined();
    expect(within(cardDialog).getByText(/翌月分に変わっていたら/)).toBeDefined();
    expect(
      within(cardDialog).getByText(/例：今月分 30,000円（未引落）＋ 翌月分 20,000円/),
    ).toBeDefined();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Step 3 で、引き落とし日を過ぎたばかりの定期支出を、曜日付き日付・カード払い 1 行注意・金額付きで選ばせる。無ければ欄を出さない", () => {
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
    expect(screen.getByText("カード払いは、カードアプリに未反映ならオンにします。")).toBeDefined();
    expect(screen.getByText("12月27日(日) 引き落とし・10,000円")).toBeTruthy();
    expect(screen.getByText("12月28日(月) 引き落とし・金額は未確定")).toBeTruthy();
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
    expect(screen.getByText("今月の変動費に入れます。")).toBeDefined();
    expect(screen.queryByText(/記録の重複・返金/)).toBeNull();
    expect(screen.getByText("+45,000円")).toBeDefined();
    expect(screen.queryByText(/減らしました/)).toBeNull();
    expect(screen.queryByText(/まだ引かれていない定期支出/)).toBeNull();
    expect(screen.getByText("+30,000円")).toBeDefined();
    expect(screen.getByText("70,000円")).toBeDefined();
    expect(screen.getByText("うち未払いなどに充てる額")).toBeDefined();
    expect(screen.getByText("メイン口座 → デビット口座")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "精算を確定する" }));
    expect(props.onNext).toHaveBeenCalledOnce();
  });

  it("Step 4 で、マイナスの記録漏れ・正味残高から引いた額・減らした額・赤字補填を描画する", () => {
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
    expect(
      screen.getByText("正味残高から引いた、まだ引かれていない定期支出：10,000円"),
    ).toBeDefined();
    expect(
      screen.getByText("記録の重複・返金・臨時収入の入れ忘れなどの可能性があります。"),
    ).toBeDefined();
    expect(screen.getByText("赤字補填")).toBeDefined();
    expect(screen.getByText(/来月枠は削らず貯金口座から補填します/)).toBeDefined();
    expect(
      screen.getByText(/カード未払い・未反映の定期支出を残すため、12,000円 減らしました/),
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
          budgetLeftover: {
            boxes: [
              { budgetBoxId: 1, name: "昼ごはん", leftover: 2_200 },
              { budgetBoxId: 2, name: "それ以外", leftover: 3_500 },
            ],
            unrecorded: -1_200,
            total: 4_500,
          },
          unrecordedAmount: 2000,
          totalSweep: 45_000,
          nextVariableBudget: 50_000,
          mainRemaining: 30_000,
          fromSavingsTotal: 0,
          savingsNet: 45_000,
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
    expect(screen.getByText("予算の余り").nextElementSibling?.textContent).toBe("+4,500円");
    expect(screen.getByText("50,000円")).toBeDefined();
    expect(screen.getByText("+30,000円")).toBeDefined();
    expect(screen.queryByText("貯金から出した額")).toBeNull();
    expect(screen.getByText("1 / 2 件完了")).toBeDefined();
    expect(screen.getByText(/銀行アプリと行き来しても消えません/)).toBeDefined();
    expect(screen.getByText(/次回の精算で「前回の外への振替」として使います/)).toBeDefined();

    fireEvent.click(screen.getByRole("checkbox", { name: /メイン口座 → デビット口座/ }));
    expect(onToggleTransfer).toHaveBeenCalledWith(101, true);
    fireEvent.click(screen.getByRole("button", { name: "直近の精算を取り消す" }));
    expect(onOpenUndo).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "精算一覧へ" }));
    expect(props.onInterrupt).toHaveBeenCalledOnce();
  });

  it("Step 4 と Step 5 で貯金から出した額の内訳と「貯金から」「赤字補填」バッジを出し分ける", () => {
    const props = baseWizardProps();
    const { rerender } = render(
      <SettlementWizardView
        {...props}
        activeStep={4}
        step4={{
          ...props.step4,
          previewReady: {
            ...readyPreview,
            totalSweep: 60_000,
            fromSavingsTotal: 100_000,
            savingsNet: -60_000,
            allocation: { kind: "surplus", extraRepayment: 20_000, savings: 40_000 },
            transfers: [{ kind: "savings_withdrawal", amount: 60_000 }],
          },
        }}
      />,
    );

    expect(screen.getByText("貯金へ回す額").nextElementSibling?.textContent).toBe("40,000円");
    expect(screen.getByText("貯金から出した額").nextElementSibling?.textContent).toBe("100,000円");
    expect(screen.getByText("差し引き").nextElementSibling?.textContent).toBe("-60,000円");
    expect(screen.getByText("貯金から")).toBeDefined();
    expect(screen.queryByText("赤字補填")).toBeNull();

    // Step 4 赤字と重なる場合（例 4）
    rerender(
      <SettlementWizardView
        {...props}
        activeStep={4}
        step4={{
          ...props.step4,
          previewReady: {
            ...readyPreview,
            totalSweep: -10_000,
            fromSavingsTotal: 100_000,
            savingsNet: -110_000,
            allocation: { kind: "deficit", shortfall: 10_000 },
            transfers: [{ kind: "savings_withdrawal", amount: 110_000 }],
          },
        }}
      />,
    );

    expect(screen.getAllByText("赤字補填").length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText("貯金から出した額").nextElementSibling?.textContent).toBe("100,000円");
    expect(screen.getByText("差し引き").nextElementSibling?.textContent).toBe("-110,000円");
    expect(screen.queryByText("貯金から")).toBeNull();

    // Step 5 確定直後（余剰＋貯金から戻す）
    rerender(
      <SettlementWizardView
        {...props}
        activeStep={5}
        step5={{
          budgetLeftover: {
            boxes: [
              { budgetBoxId: 1, name: "昼ごはん", leftover: 2_200 },
              { budgetBoxId: 2, name: "それ以外", leftover: 3_500 },
            ],
            unrecorded: -1_200,
            total: 4_500,
          },
          unrecordedAmount: 0,
          totalSweep: 60_000,
          nextVariableBudget: 50_000,
          mainRemaining: 145_000,
          fromSavingsTotal: 100_000,
          savingsNet: -60_000,
          allocation: { kind: "surplus", extraRepayment: 20_000, savings: 40_000 },
          transfers: [{ id: 201, kind: "savings_withdrawal", amount: 60_000, checkedAt: null }],
          checkingTransferId: null,
          onToggleTransfer: vi.fn(),
          onOpenUndo: vi.fn(),
        }}
      />,
    );

    expect(screen.getByText("貯金へ回す額").nextElementSibling?.textContent).toBe("40,000円");
    expect(screen.getByText("貯金から出した額").nextElementSibling?.textContent).toBe("100,000円");
    expect(screen.getByText("差し引き").nextElementSibling?.textContent).toBe("-60,000円");
    expect(screen.getByText("貯金から")).toBeDefined();
    expect(screen.queryByText("赤字補填")).toBeNull();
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
      "土日などでずれた引き落とし（「残高を写す」で「まだ引かれていない」をオンにできます）",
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
        /「戻って直す」で閉じ、Step 3「残高を写す」に戻って「まだ引かれていない」をオンにしてください/,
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
        /「戻って直す」で閉じ、Step 3「残高を写す」に戻って「まだ引かれていない」をオンにしてください/,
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
