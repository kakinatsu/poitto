import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CompletionError } from "../../../contract/error";
import type { CompletedSettlement } from "../../../contract/settlement";
import type { SettlementDraftResponse } from "../../../contract/settlement-draft";
import { useSettlementWizard } from "./use-settlement-wizard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const readyResult = {
  netBalance: 118_000,
  unreflectedCostTotal: 0,
  chargedCostTotal: 70_000,
  previousOutflow: 0,
  expectedNetBalance: 120_000,
  unrecordedAmount: 2000,
  fromSavingsTotal: 0,
  flowSweep: 50_000,
  mainRequired: 70_000,
  totalSweep: 60_000,
  debitRefill: 32_000,
  mainRemaining: 30_000,
  sweepReduction: 0,
  savingsNet: 42_000,
  allocation: { kind: "surplus" as const, extraRepayment: 18_000, savings: 42_000 },
  transfers: [
    { kind: "debit_refill" as const, amount: 32_000 },
    { kind: "extra_repayment" as const, label: "返済先", amount: 18_000 },
    { kind: "savings" as const, amount: 42_000 },
  ],
};

const readyPreview = (needsUnrecordedConfirmation: boolean) => ({
  kind: "ready" as const,
  result: readyResult,
  needsUnrecordedConfirmation,
  chargesToday: [],
});

const baseDraft = (overrides?: Partial<SettlementDraftResponse>): SettlementDraftResponse => ({
  cycleId: 1,
  currentStep: 1,
  isFirstSettlement: false,
  samePayPeriod: false,
  step1: { salary: null, defaultSalary: 250_000, extraIncome: 0, extraIncomeMemo: null },
  step2: {
    lines: [
      {
        state: "confirmed",
        source: {
          kind: "recurring_cost",
          recurringCostId: 1,
          ruleKind: "fixed",
          chargeDay: 25,
          costGroup: "living",
        },
        name: "家賃",
        amount: 70_000,
        edited: false,
      },
      {
        state: "unconfirmed",
        source: {
          kind: "recurring_cost",
          recurringCostId: 2,
          ruleKind: "variable",
          chargeDay: 27,
          costGroup: "living",
        },
        name: "電気代",
      },
    ],
    previousActuals: [{ recurringCostId: 2, amount: 6000 }],
    occasionalHints: [],
    renewalReminders: [],
  },
  step3: {
    balances: null,
    stale: false,
    cardsChanged: false,
    activeCards: [
      { id: 7, name: "メインカード" },
      { id: 8, name: "サブカード" },
    ],
    recentCharges: [],
  },
  nextVariableBudget: 50_000,
  sweepRule: { kind: "ratio", label: "返済先", ratioBp: 3000 },
  preview: {
    kind: "not_ready",
    errors: [
      { type: "SalaryMissing" },
      { type: "CostLineUnconfirmed", name: "電気代" },
      { type: "BalancesMissing" },
    ],
  },
  ...overrides,
});

/** Step 3 まで保存済みで、見込みが出ている下書き */
const readyDraft = (
  needsUnrecordedConfirmation: boolean,
  overrides?: Partial<SettlementDraftResponse>,
): SettlementDraftResponse =>
  baseDraft({
    currentStep: 4,
    step1: { salary: 250_000, defaultSalary: 250_000, extraIncome: 0, extraIncomeMemo: null },
    step3: {
      balances: {
        main: 100_000,
        debit: 18_000,
        suica: 0,
        paypay: 0,
        cash: 0,
        cards: [
          { cardId: 7, name: "メインカード", unpaid: 0 },
          { cardId: 8, name: "サブカード", unpaid: 0 },
        ],
      },
      stale: false,
      cardsChanged: false,
      activeCards: [
        { id: 7, name: "メインカード" },
        { id: 8, name: "サブカード" },
      ],
      recentCharges: [],
    },
    preview: readyPreview(needsUnrecordedConfirmation),
    ...overrides,
  });

const completedSample: CompletedSettlement = {
  id: 10,
  cycleId: 1,
  startedAt: "2026-11-25T00:00:00.000Z",
  completedAt: "2026-12-25T08:00:00.000Z",
  payMonth: { year: 2026, month: 12 },
  input: {
    salary: 250_000,
    extraIncome: 0,
    extraIncomeMemo: null,
    costLines: [
      {
        source: {
          kind: "recurring_cost",
          recurringCostId: 1,
          ruleKind: "fixed",
          chargeDay: 25,
          costGroup: "living",
        },
        name: "家賃",
        amount: 70_000,
      },
    ],
    balances: { main: 100_000, debit: 18_000, suica: 0, paypay: 0, cash: 0, cards: [] },
    nextVariableBudget: 50_000,
  },
  result: {
    netBalance: 118_000,
    unreflectedCostTotal: 0,
    chargedCostTotal: 70_000,
    previousOutflow: 0,
    expectedNetBalance: 120_000,
    unrecordedAmount: 2000,
    fromSavingsTotal: 0,
    flowSweep: 50_000,
    mainRequired: 70_000,
    totalSweep: 60_000,
    debitRefill: 32_000,
    mainRemaining: 30_000,
    sweepReduction: 0,
    savingsNet: 42_000,
    allocation: { kind: "surplus", extraRepayment: 18_000, savings: 42_000 },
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
    { id: 101, kind: "debit_refill", amount: 32_000, checkedAt: null },
    { id: 102, kind: "extra_repayment", label: "返済先", amount: 18_000, checkedAt: null },
    { id: 103, kind: "savings", amount: 42_000, checkedAt: null },
  ],
};

const notReady = (errors: readonly CompletionError[]) =>
  Response.json({ error: { type: "SettlementNotReady", errors } }, { status: 409 });

const bodiesOf = (fetchMock: ReturnType<typeof vi.fn<typeof fetch>>, suffix: string): unknown[] =>
  fetchMock.mock.calls
    .filter(([req]) => requestUrl(req).endsWith(suffix))
    .map(([, init]) => JSON.parse(String(init?.body)));

describe("useSettlementWizard（状態フックと API 連携）", () => {
  it("開始時の同意を保持し、Step 1〜3 を保存して、記録漏れの確認のあと確定・振替チェック・取り消しまで進む", async () => {
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settlement/draft") && init?.method === "POST") {
        return Promise.resolve(Response.json(baseDraft({ samePayPeriod: true })));
      }
      if (url.endsWith("/api/settlement/draft/steps/1")) {
        return Promise.resolve(Response.json(baseDraft({ currentStep: 2, samePayPeriod: true })));
      }
      if (url.endsWith("/api/settlement/draft/steps/2")) {
        return Promise.resolve(Response.json(baseDraft({ currentStep: 3, samePayPeriod: true })));
      }
      if (url.endsWith("/api/settlement/draft/steps/3")) {
        return Promise.resolve(Response.json(readyDraft(true, { samePayPeriod: true })));
      }
      if (url.endsWith("/api/settlement/draft/complete")) {
        return Promise.resolve(Response.json(completedSample));
      }
      if (url.endsWith("/api/settlements/10/transfers/101")) {
        return Promise.resolve(
          Response.json({
            id: 101,
            kind: "debit_refill",
            amount: 32_000,
            checkedAt: "2026-12-25T09:00:00.000Z",
          }),
        );
      }
      if (url.endsWith("/api/settlements/latest/undo")) {
        return Promise.resolve(Response.json(readyDraft(false)));
      }
      return Promise.resolve(Response.json({ error: { type: "InternalError" } }, { status: 500 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onAppStateChanged = vi.fn(async () => {});
    const { result } = renderHook(() => useSettlementWizard(onAppStateChanged, vi.fn()));
    await waitFor(() => expect(result.current.phase).toBe("draft"));

    // 開始時の確認（給料日を迎えていない）
    expect(result.current.startConfirmOpen).toBe(true);
    act(() => result.current.confirmStartSamePayPeriod());
    expect(result.current.step1?.salaryText).toBe("250000");

    await act(() => result.current.nextStep());
    expect(result.current.activeStep).toBe(2);

    // Step 2：前月の額をワンタップで入れる
    act(() => result.current.fillStep2VariablePrevious("rc-2", 6000));
    await act(() => result.current.nextStep());
    expect(result.current.activeStep).toBe(3);

    // Step 3：応答のカードの順に欄が並ぶ。空欄は 0 円として送る
    expect(result.current.step3?.cards.map((card) => card.name)).toEqual([
      "メインカード",
      "サブカード",
    ]);
    act(() => result.current.setBalanceText("main", "100,000"));
    act(() => result.current.setBalanceText("debit", "18000"));
    act(() => result.current.setCardAmountText(8, "billed", "10,000円"));
    act(() => result.current.setCardAmountText(8, "pending", "2,000"));
    await act(() => result.current.nextStep());
    expect(result.current.activeStep).toBe(4);
    expect(bodiesOf(fetchMock, "/steps/3")).toEqual([
      {
        main: 100_000,
        debit: 18_000,
        suica: 0,
        paypay: 0,
        cash: 0,
        cards: [
          { cardId: 7, unpaid: 0 },
          { cardId: 8, unpaid: 12_000 },
        ],
        unreflectedCostIds: [],
      },
    ]);

    // Step 4：記録漏れの確認が要るので、送る前にダイアログを出す
    await act(() => result.current.nextStep());
    expect(result.current.completeConfirm).toEqual({
      lowVariableWarnings: [],
      samePayPeriod: false,
      unrecordedAmount: 2000,
      chargeTodayNames: [],
    });
    expect(bodiesOf(fetchMock, "/complete")).toEqual([]);

    await act(async () => {
      result.current.confirmCompleteDialog();
    });
    await waitFor(() => expect(result.current.phase).toBe("completed"));
    expect(result.current.activeStep).toBe(5);
    expect(bodiesOf(fetchMock, "/complete")).toEqual([
      { acknowledged: { lowVariable: false, samePayPeriod: true, unrecorded: true } },
    ]);
    expect(onAppStateChanged).toHaveBeenCalledOnce();

    // Step 5：振替チェック
    await act(() => result.current.toggleTransfer(101, true));
    expect(result.current.completed?.transfers[0]?.checkedAt).toBe("2026-12-25T09:00:00.000Z");

    // Step 5：取り消すと下書きの Step 4 に戻り、同意は引き継がない
    act(() => result.current.openUndoDialog());
    await act(() => result.current.confirmUndo());
    expect(result.current.phase).toBe("draft");
    expect(result.current.activeStep).toBe(4);
    expect(result.current.acknowledged).toEqual({
      lowVariable: false,
      samePayPeriod: false,
      unrecorded: false,
    });
    expect(result.current.statusNotice).toContain("直近の精算を取り消して下書きに戻しました");
  });

  it("開始時の確認で「やめる」を選ぶと /settlements へ戻る", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => Promise.resolve(Response.json(baseDraft({ samePayPeriod: true })))),
    );
    const onNavigate = vi.fn();
    const { result } = renderHook(() => useSettlementWizard(async () => {}, onNavigate));
    await waitFor(() => expect(result.current.startConfirmOpen).toBe(true));

    act(() => result.current.cancelStartSamePayPeriod());
    expect(onNavigate).toHaveBeenCalledWith("/settlements");
  });

  it("見込みが記録漏れの確認を求めないときは、ダイアログを出さずに確定を送る", async () => {
    const fetchMock = vi.fn<typeof fetch>((input) =>
      Promise.resolve(
        requestUrl(input).endsWith("/complete")
          ? Response.json(completedSample)
          : Response.json(readyDraft(false)),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSettlementWizard(async () => {}, vi.fn()));
    await waitFor(() => expect(result.current.activeStep).toBe(4));

    await act(() => result.current.nextStep());
    expect(result.current.completeConfirm).toBeNull();
    expect(result.current.phase).toBe("completed");
    expect(bodiesOf(fetchMock, "/complete")).toEqual([
      { acknowledged: { lowVariable: false, samePayPeriod: false, unrecorded: false } },
    ]);
  });

  it("Step 3 で「まだ引かれていない」とした定期支出の ID を送る", async () => {
    const charge = (recurringCostId: number, unreflected: boolean) => ({
      recurringCostId,
      name: `定期${recurringCostId}`,
      chargedOn: "2026-12-27",
      amount: 10_000,
      unreflected,
    });
    const draft = readyDraft(false);
    const withCharges = {
      ...draft,
      currentStep: 3,
      step3: {
        ...draft.step3,
        recentCharges: [charge(1, true), charge(2, false), charge(3, false)],
      },
    };
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(withCharges)));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSettlementWizard(async () => {}, vi.fn()));
    await waitFor(() => expect(result.current.activeStep).toBe(3));

    act(() => result.current.setChargeUnreflected(1, false));
    act(() => result.current.setChargeUnreflected(3, true));
    expect(result.current.step3?.recentCharges.map((c) => c.unreflected)).toEqual([
      false,
      false,
      true,
    ]);
    await act(() => result.current.nextStep());
    expect(bodiesOf(fetchMock, "/steps/3")).toMatchObject([{ unreflectedCostIds: [3] }]);
  });

  it("今日が定期支出の引き落とし日なら、記録漏れの確認と同じダイアログで確かめさせ、同意は記録漏れだけ送る（Issue #122）", async () => {
    const annualDraft = (needsUnrecordedConfirmation: boolean) =>
      readyDraft(needsUnrecordedConfirmation, {
        preview: {
          ...readyPreview(needsUnrecordedConfirmation),
          chargesToday: [{ recurringCostId: 3, name: "年払いクラウド" }],
        },
      });
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url = requestUrl(input);
      if (url.endsWith("/complete")) {
        return Promise.resolve(notReady([{ type: "SamePayPeriodNotAcknowledged" }]));
      }
      return Promise.resolve(Response.json(annualDraft(true)));
    });
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSettlementWizard(async () => {}, vi.fn()));
    await waitFor(() => expect(result.current.activeStep).toBe(4));

    await act(() => result.current.nextStep());
    expect(result.current.completeConfirm).toEqual({
      lowVariableWarnings: [],
      samePayPeriod: false,
      unrecordedAmount: 2000,
      chargeTodayNames: ["年払いクラウド"],
    });
    await act(async () => {
      result.current.confirmCompleteDialog();
    });
    await waitFor(() => expect(result.current.completeConfirm?.samePayPeriod).toBe(true));
    // サーバーには引き落とし日当日の同意を送らない（契約に無い）
    expect(bodiesOf(fetchMock, "/complete")).toEqual([
      { acknowledged: { lowVariable: false, samePayPeriod: false, unrecorded: true } },
    ]);
    // サーバーから来た確認には、引き落とし日当日の確認を重ねて出さない
    expect(result.current.completeConfirm?.chargeTodayNames).toEqual([]);

    // いったん確かめたら、もう一度押しても引き落とし日当日は聞かない。Step 1〜3 を編集したら聞き直す
    act(() => result.current.cancelCompleteDialog());
    await act(() => result.current.nextStep());
    expect(bodiesOf(fetchMock, "/complete")).toHaveLength(2);
    act(() => result.current.cancelCompleteDialog());
    await act(() => result.current.goToStep(3));
    act(() => result.current.setBalanceText("cash", "1"));
    act(() => result.current.setBalanceText("cash", "0"));
    await act(() => result.current.goToStep(4));
    await act(() => result.current.nextStep());
    expect(result.current.completeConfirm?.chargeTodayNames).toEqual(["年払いクラウド"]);
  });

  it("SettlementNotReady の修正が要る理由は、確認の理由より優先して、各ステップへの一括リストにする", async () => {
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      if (requestUrl(input).endsWith("/complete")) {
        return Promise.resolve(
          notReady([
            { type: "SalaryMissing" },
            { type: "CostLineUnconfirmed", name: "電気代" },
            { type: "CostTotalOutOfRange" },
            { type: "BalancesMissing" },
            { type: "BalancesStale" },
            { type: "BalancesCardsChanged" },
            { type: "VariableBudgetOutOfRange" },
            { type: "CycleMismatch" },
            { type: "SamePayPeriodNotAcknowledged" },
            { type: "UnrecordedNotAcknowledged", unrecordedAmount: 2000 },
          ]),
        );
      }
      return Promise.resolve(
        Response.json(readyDraft(false, init?.method === "GET" ? { currentStep: 4 } : {})),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSettlementWizard(async () => {}, vi.fn()));
    await waitFor(() => expect(result.current.activeStep).toBe(4));

    await act(() => result.current.nextStep());
    expect(result.current.completeConfirm).toBeNull();
    expect(result.current.blockingErrors.map((item) => item.targetStep)).toEqual([
      1,
      2,
      2,
      3,
      3,
      3,
      null,
      null,
    ]);
    // 一括リストのときは、最新の下書きを読み直す
    expect(
      fetchMock.mock.calls.filter(
        ([req, init]) =>
          requestUrl(req).endsWith("/api/settlement/draft") && init?.method === "GET",
      ),
    ).toHaveLength(1);
  });

  it("下書きの見込みが not_ready なら、確定を送らずに理由の一覧を出す", async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json(
          baseDraft({
            currentStep: 4,
            preview: { kind: "not_ready", errors: [{ type: "BalancesStale" }] },
          }),
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSettlementWizard(async () => {}, vi.fn()));
    await waitFor(() => expect(result.current.activeStep).toBe(4));

    expect(result.current.blockingErrors).toEqual([
      {
        message: "残高の入力後に支出が変更されました。入れ直してください（Step 3）。",
        targetStep: 3,
      },
    ]);
    await act(() => result.current.nextStep());
    expect(bodiesOf(fetchMock, "/complete")).toEqual([]);
  });

  it("確認の理由が 3 つ同時に返ったら 1 つのダイアログでまとめて同意させ、すべての同意を付けて送り直す", async () => {
    let completeCount = 0;
    const fetchMock = vi.fn<typeof fetch>((input) => {
      if (requestUrl(input).endsWith("/complete")) {
        completeCount += 1;
        return Promise.resolve(
          completeCount <= 2
            ? notReady([
                {
                  type: "LowVariableNotAcknowledged",
                  warnings: [{ recurringCostId: 2, name: "電気代", amount: 0, previous: 6000 }],
                },
                { type: "SamePayPeriodNotAcknowledged" },
                { type: "UnrecordedNotAcknowledged", unrecordedAmount: -1500 },
              ])
            : Response.json(completedSample),
        );
      }
      return Promise.resolve(Response.json(readyDraft(false)));
    });
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSettlementWizard(async () => {}, vi.fn()));
    await waitFor(() => expect(result.current.activeStep).toBe(4));

    await act(() => result.current.nextStep());
    expect(result.current.completeConfirm).toEqual({
      lowVariableWarnings: [{ recurringCostId: 2, name: "電気代", amount: 0, previous: 6000 }],
      samePayPeriod: true,
      unrecordedAmount: -1500,
      chargeTodayNames: [],
    });

    // 「戻って直す」なら送らない
    act(() => result.current.cancelCompleteDialog());
    expect(result.current.completeConfirm).toBeNull();
    expect(completeCount).toBe(1);

    // もう一度押すと同じ理由が返り、同意すると 3 つの同意を付けて送り直す
    await act(() => result.current.nextStep());
    expect(result.current.completeConfirm?.samePayPeriod).toBe(true);
    await act(async () => {
      result.current.confirmCompleteDialog();
    });
    await waitFor(() => expect(result.current.phase).toBe("completed"));
    expect(bodiesOf(fetchMock, "/complete")).toEqual([
      { acknowledged: { lowVariable: false, samePayPeriod: false, unrecorded: false } },
      { acknowledged: { lowVariable: false, samePayPeriod: false, unrecorded: false } },
      { acknowledged: { lowVariable: true, samePayPeriod: true, unrecorded: true } },
    ]);
  });

  it("Step 1〜3 を編集すると記録漏れの同意を、毎月変動を編集すると低い変動費の同意も取り消す。開始時の同意は残す", async () => {
    let completeCount = 0;
    const fetchMock = vi.fn<typeof fetch>((input) => {
      if (requestUrl(input).endsWith("/complete")) {
        completeCount += 1;
        return Promise.resolve(
          notReady([
            {
              type: "LowVariableNotAcknowledged",
              warnings: [{ recurringCostId: 2, name: "電気代", amount: 0, previous: 6000 }],
            },
            { type: "UnrecordedNotAcknowledged", unrecordedAmount: 2000 },
          ]),
        );
      }
      return Promise.resolve(Response.json(readyDraft(false, { samePayPeriod: true })));
    });
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSettlementWizard(async () => {}, vi.fn()));
    await waitFor(() => expect(result.current.startConfirmOpen).toBe(true));
    act(() => result.current.confirmStartSamePayPeriod());

    await act(() => result.current.nextStep());
    await act(async () => {
      result.current.confirmCompleteDialog();
    });
    await waitFor(() => expect(completeCount).toBe(2));
    expect(result.current.acknowledged).toEqual({
      lowVariable: true,
      samePayPeriod: true,
      unrecorded: true,
    });

    // Step 1 の編集：記録漏れの同意だけ戻す
    act(() => result.current.dismissStatusNotice());
    await act(() => result.current.goToStep(1));
    act(() => result.current.setSalaryText("260000"));
    expect(result.current.acknowledged).toEqual({
      lowVariable: true,
      samePayPeriod: true,
      unrecorded: false,
    });

    // Step 2 の毎月変動の編集：低い変動費の同意も戻す
    await act(() => result.current.goToStep(2));
    act(() => result.current.setStep2Amount("rc-2", "5000"));
    expect(result.current.acknowledged).toEqual({
      lowVariable: false,
      samePayPeriod: true,
      unrecorded: false,
    });
  });

  it("Step 2 は未確定の項目があると「次へ」で止まり、空欄の項目名を案内する", async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json(baseDraft({ currentStep: 2 }))),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useSettlementWizard(async () => {}, vi.fn()));
    await waitFor(() => expect(result.current.activeStep).toBe(2));

    expect(result.current.unconfirmedStep2Count).toBe(1);
    await act(() => result.current.nextStep());
    expect(result.current.activeStep).toBe(2);
    expect(result.current.bannerError).toBe(
      "未確定の項目があります：電気代。金額を入れてください（なければ 0 円）。",
    );
    expect(bodiesOf(fetchMock, "/steps/2")).toEqual([]);
  });

  it("Step 3 の範囲外の残高は欄ごとにエラーにし、移動・中断では破棄の確認を出す", async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json(baseDraft({ currentStep: 3 }))),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onNavigate = vi.fn();
    const { result } = renderHook(() => useSettlementWizard(async () => {}, onNavigate));
    await waitFor(() => expect(result.current.activeStep).toBe(3));

    act(() => result.current.setBalanceText("suica", "100,000,001"));
    act(() => result.current.setCardAmountText(7, "billed", "-5"));
    await act(() => result.current.nextStep());
    expect(result.current.activeStep).toBe(3);
    expect(result.current.step3?.placeErrors).toEqual({
      suica: "0 円以上 1 億円以下の整数で入れてください（例：120,000）。",
    });
    expect(result.current.step3?.cards.map((card) => card.billedError !== null)).toEqual([
      true,
      false,
    ]);
    expect(bodiesOf(fetchMock, "/steps/3")).toEqual([]);

    // 欄を直すと、その欄のエラーは消える
    act(() => result.current.setBalanceText("suica", "0"));
    expect(result.current.step3?.placeErrors).toEqual({});

    // カードの欄が範囲外のまま移動しようとすると、破棄の確認
    await act(() => result.current.goToStep(1));
    expect(result.current.discardConfirmOpen).toBe(true);
    act(() => result.current.cancelDiscard());
    expect(result.current.activeStep).toBe(3);

    await act(() => result.current.interrupt());
    expect(result.current.discardConfirmOpen).toBe(true);
    act(() => result.current.confirmDiscard());
    expect(onNavigate).toHaveBeenCalledWith("/settlements");
    // 最後に保存した内容（未入力）に戻る
    expect(result.current.step3?.cards[0]?.billedText).toBe("");
  });

  it("保存済みの残高を欄に戻し、中断は変更を保存してから戻る。保存の失敗では「保存せず中断する」を出す", async () => {
    // 2 回目の保存から失敗させる
    let saveCount = 0;
    const fetchMock = vi.fn<typeof fetch>((input) => {
      if (requestUrl(input).endsWith("/steps/3")) {
        saveCount += 1;
        return Promise.resolve(
          saveCount >= 2
            ? Response.json({ error: { type: "CardSetChanged" } }, { status: 409 })
            : Response.json(readyDraft(false)),
        );
      }
      return Promise.resolve(Response.json(readyDraft(false, { currentStep: 3 })));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onNavigate = vi.fn();
    const { result } = renderHook(() => useSettlementWizard(async () => {}, onNavigate));
    await waitFor(() => expect(result.current.activeStep).toBe(3));

    expect(result.current.step3?.places).toEqual({
      main: "100000",
      debit: "18000",
      suica: "0",
      paypay: "0",
      cash: "0",
    });

    act(() => result.current.setBalanceText("cash", "3000"));
    await act(() => result.current.interrupt());
    expect(onNavigate).toHaveBeenCalledWith("/settlements");
    expect(bodiesOf(fetchMock, "/steps/3")).toHaveLength(1);

    onNavigate.mockClear();
    act(() => result.current.setBalanceText("cash", "4000"));
    await act(() => result.current.interrupt());
    expect(onNavigate).not.toHaveBeenCalled();
    expect(result.current.bannerError).not.toBeNull();
    expect(result.current.allowExitWithoutSave).toBe(true);
  });

  it("カードの 2 つの額は、保存して Step 3 に戻っても残る。画面を開き直すと合計だけになり、触らなければ同じ合計を送る", async () => {
    const saved = readyDraft(false, { currentStep: 3 });
    const { balances } = saved.step3;
    const withCard: SettlementDraftResponse = {
      ...saved,
      step3: {
        ...saved.step3,
        balances:
          balances === null
            ? null
            : {
                ...balances,
                cards: [
                  { cardId: 7, name: "メインカード", unpaid: 40_000 },
                  { cardId: 8, name: "サブカード", unpaid: 0 },
                ],
              },
      },
    };
    let isSaved = false;
    const fetchMock = vi.fn<typeof fetch>((input) => {
      isSaved = isSaved || requestUrl(input).endsWith("/steps/3");
      return Promise.resolve(Response.json(isSaved ? withCard : baseDraft({ currentStep: 3 })));
    });
    vi.stubGlobal("fetch", fetchMock);
    const first = renderHook(() => useSettlementWizard(async () => {}, vi.fn()));
    await waitFor(() => expect(first.result.current.activeStep).toBe(3));

    act(() => first.result.current.setCardAmountText(7, "billed", "30,000"));
    act(() => first.result.current.setCardAmountText(7, "pending", "10,000"));
    await act(() => first.result.current.nextStep());
    await act(() => first.result.current.goToStep(3));
    expect(first.result.current.step3?.cards[0]).toMatchObject({
      savedTotal: null,
      billedText: "30000",
      pendingText: "10000",
    });
    first.unmount();

    const reopened = renderHook(() => useSettlementWizard(async () => {}, vi.fn()));
    await waitFor(() => expect(reopened.result.current.activeStep).toBe(3));
    expect(reopened.result.current.step3?.cards[0]).toMatchObject({
      savedTotal: 40_000,
      billedText: "",
      pendingText: "",
    });
    await act(() => reopened.result.current.nextStep());
    expect(bodiesOf(fetchMock, "/steps/3")).toMatchObject([
      {
        cards: [
          { cardId: 7, unpaid: 40_000 },
          { cardId: 8, unpaid: 0 },
        ],
      },
      {
        cards: [
          { cardId: 7, unpaid: 40_000 },
          { cardId: 8, unpaid: 0 },
        ],
      },
    ]);
  });

  it("取り消しの NextCycleNotEmpty はバナーで案内し、NotSetUp は /setup へ移る", async () => {
    let undoError = "NextCycleNotEmpty";
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url = requestUrl(input);
      if (url.endsWith("/complete")) {
        return Promise.resolve(Response.json(completedSample));
      }
      if (url.endsWith("/undo")) {
        return Promise.resolve(Response.json({ error: { type: undoError } }, { status: 409 }));
      }
      return Promise.resolve(Response.json(readyDraft(false)));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onNavigate = vi.fn();
    const { result } = renderHook(() => useSettlementWizard(async () => {}, onNavigate));
    await waitFor(() => expect(result.current.activeStep).toBe(4));
    await act(() => result.current.nextStep());
    expect(result.current.activeStep).toBe(5);

    act(() => result.current.openUndoDialog());
    await act(() => result.current.confirmUndo());
    expect(result.current.undoConfirmOpen).toBe(false);
    expect(result.current.phase).toBe("completed");
    expect(result.current.bannerError).toContain(
      "次のサイクルにすでに支出があるため取り消せません",
    );

    undoError = "NotSetUp";
    act(() => result.current.openUndoDialog());
    await act(() => result.current.confirmUndo());
    expect(onNavigate).toHaveBeenCalledWith("/setup", true);
  });
});
