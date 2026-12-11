import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TOTAL_AMOUNT_LIMIT } from "../../../contract/amount";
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
  debitSpent: 32_000,
  unrecordedAmount: 2000,
  mainSurplus: 50_000,
  variableSurplus: 10_000,
  totalSweep: 60_000,
  debitRefill: 32_000,
  allocation: { kind: "surplus" as const, extraRepayment: 18_000, savings: 42_000 },
  transfers: [
    { kind: "debit_refill" as const, amount: 32_000 },
    { kind: "extra_repayment" as const, label: "返済先", amount: 18_000 },
    { kind: "savings" as const, amount: 42_000 },
  ],
};

const baseDraft = (overrides?: Partial<SettlementDraftResponse>): SettlementDraftResponse => ({
  cycleId: 1,
  currentStep: 1,
  isFirstSettlement: false,
  samePayPeriod: false,
  step1: {
    salary: null,
    defaultSalary: 250_000,
    extraIncome: 0,
    extraIncomeMemo: null,
  },
  step2: {
    lines: [
      {
        state: "confirmed",
        source: {
          kind: "recurring_cost",
          recurringCostId: 1,
          ruleKind: "fixed",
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
    debitOpeningBalance: 50_000,
    topUpTotal: 0,
    debitRecordedTotal: 30_000,
    debitTheoreticalBalance: 20_000,
    actualBalance: null,
  },
  step4: {
    recordedTotal: 8000,
    byCategory: [{ categoryId: 1, total: 8000 }],
    confirmed: null,
  },
  nextVariableBudget: 50_000,
  sweepRule: { kind: "ratio", label: "返済先", ratioBp: 3000 },
  preview: {
    kind: "not_ready",
    errors: [
      { type: "SalaryMissing" },
      { type: "CostLineUnconfirmed", name: "電気代" },
      { type: "DebitBalanceMissing" },
      { type: "ExternalMissing" },
    ],
  },
  ...overrides,
});

const completedSample: CompletedSettlement = {
  id: 10,
  cycleId: 1,
  completedAt: "2026-12-25T08:00:00.000Z",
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
          costGroup: "living",
        },
        name: "家賃",
        amount: 70_000,
      },
      {
        source: {
          kind: "recurring_cost",
          recurringCostId: 2,
          ruleKind: "variable",
          costGroup: "living",
        },
        name: "電気代",
        amount: 5000,
      },
    ],
    debitActualBalance: 18_000,
    external: { recordedTotal: 8000, actual: 8000 },
    nextVariableBudget: 50_000,
  },
  result: {
    debitSpent: 32_000,
    unrecordedAmount: 2000,
    mainSurplus: 50_000,
    variableSurplus: 10_000,
    totalSweep: 60_000,
    debitRefill: 32_000,
    allocation: { kind: "surplus", extraRepayment: 18_000, savings: 42_000 },
  },
  transfers: [
    { id: 101, kind: "debit_refill", amount: 32_000, checkedAt: null },
    { id: 102, kind: "extra_repayment", label: "返済先", amount: 18_000, checkedAt: null },
    { id: 103, kind: "savings", amount: 42_000, checkedAt: null },
  ],
};

describe("useSettlementWizard（状態フックと API 連携）", () => {
  it("samePayPeriod=true の開始確認を保持し、Step 1〜4 保存から確定・振替チェック・取消まで進める", async () => {
    const draftAfterStart = baseDraft({ samePayPeriod: true });
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settlement/draft") && init?.method === "POST") {
        return Promise.resolve(Response.json(draftAfterStart));
      }
      if (url.endsWith("/api/settlement/draft/steps/1") && init?.method === "PUT") {
        return Promise.resolve(Response.json(baseDraft({ currentStep: 2, samePayPeriod: true })));
      }
      if (url.endsWith("/api/settlement/draft/steps/2") && init?.method === "PUT") {
        return Promise.resolve(Response.json(baseDraft({ currentStep: 3, samePayPeriod: true })));
      }
      if (url.endsWith("/api/settlement/draft/steps/3") && init?.method === "PUT") {
        return Promise.resolve(Response.json(baseDraft({ currentStep: 4, samePayPeriod: true })));
      }
      if (url.endsWith("/api/settlement/draft/steps/4") && init?.method === "PUT") {
        return Promise.resolve(
          Response.json(
            baseDraft({
              currentStep: 5,
              samePayPeriod: true,
              preview: { kind: "ready", result: readyResult },
            }),
          ),
        );
      }
      if (url.endsWith("/api/settlement/draft/complete") && init?.method === "POST") {
        return Promise.resolve(Response.json(completedSample));
      }
      if (url.endsWith("/api/settlements/10/transfers/101") && init?.method === "PATCH") {
        return Promise.resolve(
          Response.json({
            id: 101,
            kind: "debit_refill",
            amount: 32_000,
            checkedAt: "2026-12-25T09:00:00.000Z",
          }),
        );
      }
      if (url.endsWith("/api/settlements/latest/undo") && init?.method === "POST") {
        return Promise.resolve(
          Response.json(
            baseDraft({
              currentStep: 5,
              samePayPeriod: true,
              preview: { kind: "ready", result: readyResult },
            }),
          ),
        );
      }
      return Promise.resolve(Response.json({ error: { type: "InternalError" } }, { status: 500 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onAppStateChanged = vi.fn(async () => {});
    const onNavigate = vi.fn();

    const { result } = renderHook(() => useSettlementWizard(onAppStateChanged, onNavigate));
    await waitFor(() => expect(result.current.phase).toBe("draft"));

    expect(result.current.startConfirmOpen).toBe(true);
    expect(result.current.step1?.salaryText).toBe("250000");

    act(() => result.current.confirmStartSamePayPeriod());
    expect(result.current.startConfirmOpen).toBe(false);

    // Step 1 保存
    await act(async () => {
      await result.current.nextStep();
    });
    expect(result.current.activeStep).toBe(2);

    // Step 2：毎月変動を埋めて保存
    act(() => result.current.fillStep2VariablePrevious("rc-2", 6000));
    await act(async () => {
      await result.current.nextStep();
    });
    expect(result.current.activeStep).toBe(3);

    // Step 3：実残高を保存
    act(() => result.current.setDebitActualText("18000"));
    await act(async () => {
      await result.current.nextStep();
    });
    expect(result.current.activeStep).toBe(4);

    // Step 4：日次合計で確定
    await act(async () => {
      await result.current.confirmRecordedExternal();
    });
    expect(result.current.activeStep).toBe(5);

    // Step 5：確定時に startConfirm で得た samePayPeriod: true が送られる
    await act(async () => {
      await result.current.nextStep();
    });
    expect(result.current.phase).toBe("completed");
    expect(result.current.activeStep).toBe(6);
    expect(onAppStateChanged).toHaveBeenCalledOnce();

    const completeCall = fetchMock.mock.calls.find(([req]) =>
      requestUrl(req).endsWith("/api/settlement/draft/complete"),
    );
    expect(completeCall?.[1]?.body).toBe(
      JSON.stringify({ acknowledged: { lowVariable: false, samePayPeriod: true } }),
    );

    // Step 6：振替チェック
    await act(async () => {
      await result.current.toggleTransfer(101, true);
    });
    expect(result.current.completed?.transfers[0]?.checkedAt).toBe("2026-12-25T09:00:00.000Z");

    // Step 6：取り消しで Step 5 下書きへ戻る
    act(() => result.current.openUndoDialog());
    expect(result.current.undoConfirmOpen).toBe(true);
    await act(async () => {
      await result.current.confirmUndo();
    });
    expect(result.current.phase).toBe("draft");
    expect(result.current.activeStep).toBe(5);
    expect(result.current.statusNotice).toContain("直近の精算を取り消して下書きに戻しました");
    expect(onAppStateChanged).toHaveBeenCalledTimes(2);
  });

  it("samePayPeriod の開始確認で「やめる」を選ぶと /settlements へ遷移する", async () => {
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

  it("Step 4 は 1 億円超〜1 兆円以下を許可し、409 ExternalTotalChanged で再読込と警告表示を行う", async () => {
    let draftReads = 0;
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settlement/draft") && init?.method === "POST") {
        return Promise.resolve(Response.json(baseDraft({ currentStep: 4 })));
      }
      if (url.endsWith("/api/settlement/draft/steps/4") && init?.method === "PUT") {
        if (String(init.body).includes('"recordedTotal":8000')) {
          return Promise.resolve(
            Response.json(
              { error: { type: "ExternalTotalChanged", latest: 12_500 } },
              { status: 409 },
            ),
          );
        }
        return Promise.resolve(
          Response.json(
            baseDraft({
              currentStep: 5,
              step4: {
                recordedTotal: 12_500,
                byCategory: [{ categoryId: 1, total: 12_500 }],
                confirmed: { recordedTotal: 12_500, actual: 200_000_000, stale: false },
              },
              preview: { kind: "ready", result: readyResult },
            }),
          ),
        );
      }
      if (url.endsWith("/api/settlement/draft")) {
        draftReads += 1;
        return Promise.resolve(
          Response.json(
            baseDraft({
              currentStep: 4,
              step4: {
                recordedTotal: 12_500,
                byCategory: [{ categoryId: 1, total: 12_500 }],
                confirmed: null,
              },
            }),
          ),
        );
      }
      return Promise.resolve(Response.json({}, { status: 404 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useSettlementWizard(
        async () => {},
        () => {},
      ),
    );
    await waitFor(() => expect(result.current.activeStep).toBe(4));

    // 1 兆円超は拒む
    act(() => result.current.setExternalActualText(String(TOTAL_AMOUNT_LIMIT + 1)));
    await act(async () => {
      await result.current.confirmEditedExternal();
    });
    expect(result.current.step4?.externalActualError).toContain("1 兆円以下");

    // 2 億円（1 億円超）は受け付けて送信し、409 なら最新下書きを読み直す
    act(() => result.current.setExternalActualText("200000000"));
    await act(async () => {
      await result.current.confirmEditedExternal();
    });
    expect(draftReads).toBe(1);
    expect(result.current.bannerError).toContain("12,500円");
    expect(result.current.step4?.recordedTotal).toBe(12_500);

    // 新しい recordedTotal (12,500) と修正値 200,000,000 で再確定できる
    act(() => result.current.setExternalActualText("200000000"));
    await act(async () => {
      await result.current.confirmEditedExternal();
    });
    expect(result.current.activeStep).toBe(5);
  });

  it("確定時の SettlementNotReady で修正理由が優先され、確認理由のみなら両同意を保持して再送し、Step 2 の変動編集で lowVariable を戻す", async () => {
    let completeCount = 0;
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settlement/draft") && init?.method === "POST") {
        return Promise.resolve(
          Response.json(
            baseDraft({
              currentStep: 5,
              preview: { kind: "ready", result: readyResult },
            }),
          ),
        );
      }
      if (url.endsWith("/api/settlement/draft") && (!init?.method || init.method === "GET")) {
        return Promise.resolve(
          Response.json(
            baseDraft({
              currentStep: 5,
              step3: {
                debitOpeningBalance: 50_000,
                topUpTotal: 0,
                debitRecordedTotal: 30_000,
                debitTheoreticalBalance: 20_000,
                actualBalance: { value: 18_000, stale: true },
              },
              preview: { kind: "not_ready", errors: [{ type: "DebitBalanceStale" }] },
            }),
          ),
        );
      }
      if (url.endsWith("/api/settlement/draft/steps/2") && init?.method === "PUT") {
        return Promise.resolve(
          Response.json(
            baseDraft({
              currentStep: 5,
              preview: { kind: "ready", result: readyResult },
            }),
          ),
        );
      }
      if (url.endsWith("/api/settlement/draft/complete") && init?.method === "POST") {
        completeCount += 1;
        if (completeCount === 1) {
          // 修正理由（DebitBalanceStale）と確認理由（LowVariableNotAcknowledged）が混在
          return Promise.resolve(
            Response.json(
              {
                error: {
                  type: "SettlementNotReady",
                  errors: [
                    { type: "DebitBalanceStale" },
                    {
                      type: "LowVariableNotAcknowledged",
                      warnings: [{ recurringCostId: 2, name: "電気代", amount: 0, previous: 6000 }],
                    },
                  ],
                },
              },
              { status: 409 },
            ),
          );
        }
        if (completeCount === 2) {
          // 確認理由のみ両方同時に返る
          return Promise.resolve(
            Response.json(
              {
                error: {
                  type: "SettlementNotReady",
                  errors: [
                    {
                      type: "LowVariableNotAcknowledged",
                      warnings: [{ recurringCostId: 2, name: "電気代", amount: 0, previous: 6000 }],
                    },
                    { type: "SamePayPeriodNotAcknowledged" },
                  ],
                },
              },
              { status: 409 },
            ),
          );
        }
        if (completeCount === 3) {
          // 再送時に { lowVariable: true, samePayPeriod: true } が届き、別パターン確認で 409 になる想定
          return Promise.resolve(
            Response.json(
              {
                error: {
                  type: "SettlementNotReady",
                  errors: [
                    {
                      type: "LowVariableNotAcknowledged",
                      warnings: [
                        { recurringCostId: 2, name: "電気代", amount: 100, previous: 6000 },
                      ],
                    },
                  ],
                },
              },
              { status: 409 },
            ),
          );
        }
        return Promise.resolve(Response.json(completedSample));
      }
      return Promise.resolve(Response.json({}, { status: 404 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useSettlementWizard(
        async () => {},
        () => {},
      ),
    );
    await waitFor(() => expect(result.current.activeStep).toBe(5));

    // 1 回目：修正理由優先 → blockingErrors がセットされ確認ダイアログは開かない
    await act(async () => {
      await result.current.nextStep();
    });
    expect(result.current.completeConfirm).toBeNull();
    expect(result.current.blockingErrors).toEqual([
      {
        message:
          "実残高の入力後にデビット支出または途中補充が変更されました。入れ直してください（Step 3）。",
        targetStep: 3,
      },
    ]);

    // 2 回目：確認理由のみ → 確認ダイアログが開く
    await act(async () => {
      await result.current.nextStep();
    });
    expect(result.current.completeConfirm).toEqual({
      lowVariableWarnings: [{ recurringCostId: 2, name: "電気代", amount: 0, previous: 6000 }],
      samePayPeriod: true,
    });

    // 同意して再送 → 3 回目の呼び出しで { lowVariable: true, samePayPeriod: true } が送られる
    await act(async () => {
      result.current.confirmCompleteDialog();
    });
    await waitFor(() => expect(completeCount).toBe(3));
    const thirdCall = fetchMock.mock.calls.filter(([req]) =>
      requestUrl(req).endsWith("/api/settlement/draft/complete"),
    )[2];
    expect(thirdCall?.[1]?.body).toBe(
      JSON.stringify({ acknowledged: { lowVariable: true, samePayPeriod: true } }),
    );
    expect(result.current.completeConfirm).not.toBeNull();

    // 確認ダイアログをキャンセルし、Step 2 に戻って毎月変動を編集すると lowVariable が false に戻り samePayPeriod は保持される
    act(() => result.current.cancelCompleteDialog());
    await act(async () => {
      await result.current.goToStep(2);
    });
    act(() => result.current.setStep2Amount("rc-2", "100"));
    await act(async () => {
      await result.current.nextStep();
    });
    await act(async () => {
      await result.current.goToStep(5);
    });
    await act(async () => {
      await result.current.nextStep();
    });
    const fourthCall = fetchMock.mock.calls.filter(([req]) =>
      requestUrl(req).endsWith("/api/settlement/draft/complete"),
    )[3];
    expect(fourthCall?.[1]?.body).toBe(
      JSON.stringify({ acknowledged: { lowVariable: false, samePayPeriod: true } }),
    );
    expect(result.current.phase).toBe("completed");
  });

  it("保存できない入力のままステップ移動・中断すると、破棄の確認を出してから移動する", async () => {
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settlement/draft") && init?.method === "POST") {
        return Promise.resolve(Response.json(baseDraft({ currentStep: 1 })));
      }
      return Promise.resolve(Response.json({}, { status: 404 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onNavigate = vi.fn();

    const { result } = renderHook(() => useSettlementWizard(async () => {}, onNavigate));
    await waitFor(() => expect(result.current.phase).toBe("draft"));

    // 1 億円を超える給料のまま Step 3 へ移ろうとすると、黙って捨てずに確認を出す
    act(() => result.current.setSalaryText("200000000"));
    await act(async () => {
      await result.current.goToStep(3);
    });
    expect(result.current.discardConfirmOpen).toBe(true);
    expect(result.current.activeStep).toBe(1);

    // 「入力に戻る」なら入力を残したまま留まる
    act(() => result.current.cancelDiscard());
    expect(result.current.discardConfirmOpen).toBe(false);
    expect(result.current.activeStep).toBe(1);
    expect(result.current.step1?.salaryText).toBe("200000000");

    // 「破棄して移動する」なら保存済みの内容に戻して移動する
    await act(async () => {
      await result.current.goToStep(3);
    });
    act(() => result.current.confirmDiscard());
    expect(result.current.discardConfirmOpen).toBe(false);
    expect(result.current.activeStep).toBe(3);
    expect(result.current.step1?.salaryText).toBe("250000");

    // 中断も同じく、確認を経てから /settlements へ戻る
    act(() => result.current.setDebitActualText("200000000"));
    await act(async () => {
      await result.current.interrupt();
    });
    expect(result.current.discardConfirmOpen).toBe(true);
    expect(onNavigate).not.toHaveBeenCalled();
    act(() => result.current.confirmDiscard());
    expect(onNavigate).toHaveBeenCalledWith("/settlements");

    // どの段階でも保存 API は呼ばれていない
    expect(fetchMock.mock.calls.some(([req]) => requestUrl(req).includes("/steps/"))).toBe(false);
  });

  it("Step 2 は未確定の項目があると「次へ」で止まり、空欄の項目名を案内する", async () => {
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settlement/draft") && init?.method === "POST") {
        return Promise.resolve(Response.json(baseDraft({ currentStep: 2 })));
      }
      if (url.endsWith("/api/settlement/draft/steps/2") && init?.method === "PUT") {
        return Promise.resolve(Response.json(baseDraft({ currentStep: 3 })));
      }
      return Promise.resolve(Response.json({}, { status: 404 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSettlementWizard(async () => {}, vi.fn()));
    await waitFor(() => expect(result.current.phase).toBe("draft"));
    expect(result.current.activeStep).toBe(2);

    await act(async () => {
      await result.current.nextStep();
    });
    expect(result.current.activeStep).toBe(2);
    expect(result.current.bannerError).toBe(
      "未確定の項目があります：電気代。金額を入れてください（なければ 0 円）。",
    );
    expect(fetchMock.mock.calls.some(([req]) => requestUrl(req).includes("/steps/2"))).toBe(false);

    // 埋めれば進める
    act(() => result.current.fillStep2VariablePrevious("rc-2", 6000));
    await act(async () => {
      await result.current.nextStep();
    });
    expect(result.current.activeStep).toBe(3);
  });

  it("中断（interrupt）は変更があれば保存してから戻り、保存エラー時は保存せず中断できる", async () => {
    let step1Calls = 0;
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settlement/draft") && init?.method === "POST") {
        return Promise.resolve(Response.json(baseDraft({ currentStep: 1 })));
      }
      if (url.endsWith("/api/settlement/draft/steps/1") && init?.method === "PUT") {
        step1Calls += 1;
        if (step1Calls === 1) {
          return Promise.resolve(
            Response.json({ error: { type: "AboveTotalLimit", scope: "step2" } }, { status: 422 }),
          );
        }
        return Promise.resolve(Response.json(baseDraft({ currentStep: 2 })));
      }
      return Promise.resolve(Response.json({}, { status: 404 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onNavigate = vi.fn();

    const { result } = renderHook(() => useSettlementWizard(async () => {}, onNavigate));
    await waitFor(() => expect(result.current.phase).toBe("draft"));

    // 未編集なら保存呼び出しなしで /settlements へ戻る
    await act(async () => {
      await result.current.interrupt();
    });
    expect(onNavigate).toHaveBeenCalledWith("/settlements");
    onNavigate.mockClear();

    // 編集して保存に失敗したらエラーバナーと「保存せず中断」フラグを立てる
    act(() => result.current.setSalaryText("260000"));
    await act(async () => {
      await result.current.interrupt();
    });
    expect(onNavigate).not.toHaveBeenCalled();
    expect(result.current.bannerError).toContain("1兆円");
    expect(result.current.allowExitWithoutSave).toBe(true);

    // 再試行で成功すれば保存後に /settlements へ遷移する
    await act(async () => {
      await result.current.interrupt();
    });
    expect(onNavigate).toHaveBeenCalledWith("/settlements");
  });

  it("Undo の NextCycleNotEmpty・NotSetUp 遷移・Unauthorized/unreachable 回復を扱う", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        Promise.resolve(Response.json({ error: { type: "NotSetUp" } }, { status: 409 })),
      ),
    );
    const onNavigate = vi.fn();
    renderHook(() => useSettlementWizard(async () => {}, onNavigate));
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith("/setup", true));

    cleanup();
    vi.unstubAllGlobals();

    // 通信不能 → retryFromUnavailable で再読込できる
    let initCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = requestUrl(input);
        if (url.endsWith("/api/settlement/draft") && init?.method === "POST") {
          initCalls += 1;
          if (initCalls === 1) {
            return Promise.reject(new Error("offline"));
          }
          return Promise.resolve(
            Response.json(
              baseDraft({ currentStep: 5, preview: { kind: "ready", result: readyResult } }),
            ),
          );
        }
        if (url.endsWith("/api/settlement/draft/complete") && init?.method === "POST") {
          return Promise.resolve(Response.json(completedSample));
        }
        if (url.endsWith("/api/settlements/latest/undo") && init?.method === "POST") {
          return Promise.resolve(
            Response.json({ error: { type: "NextCycleNotEmpty" } }, { status: 409 }),
          );
        }
        return Promise.resolve(Response.json({ error: { type: "Unauthorized" } }, { status: 401 }));
      }),
    );

    const { result } = renderHook(() =>
      useSettlementWizard(
        async () => {},
        () => {},
      ),
    );
    await waitFor(() => expect(result.current.phase).toBe("unavailable"));
    expect(result.current.loadError).toContain("サーバーとやりとりできませんでした");

    act(() => result.current.retryFromUnavailable());
    await waitFor(() => expect(result.current.phase).toBe("draft"));

    await act(async () => {
      await result.current.nextStep();
    });
    expect(result.current.phase).toBe("completed");

    // 取消時の NextCycleNotEmpty バナー
    act(() => result.current.openUndoDialog());
    await act(async () => {
      await result.current.confirmUndo();
    });
    expect(result.current.undoConfirmOpen).toBe(false);
    expect(result.current.bannerError).toContain("次のサイクルにすでに支出または途中補充");

    // 振替チェック時の 401 で unavailableOverlay になり、リトライで解除できる
    await act(async () => {
      await result.current.toggleTransfer(101, true);
    });
    expect(result.current.unavailableOverlay).toContain("ログインの期限が切れました");

    act(() => result.current.retryFromUnavailable());
    expect(result.current.unavailableOverlay).toBeNull();
  });
});
