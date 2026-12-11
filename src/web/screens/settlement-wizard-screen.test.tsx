import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActiveCategory } from "../state/session/use-app-state";
import { SettlementWizardScreen } from "./settlement-wizard-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const requestUrl = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

const categories: readonly ActiveCategory[] = [
  {
    id: 1,
    name: "交通費",
    defaultPaymentKind: "external",
    cycleLimit: null,
    countsTowardDailyCap: false,
    archived: false,
  },
];

type MockDraft = {
  readonly cycleId: number;
  readonly currentStep: number;
  readonly isFirstSettlement: boolean;
  readonly samePayPeriod: boolean;
  readonly step1: {
    readonly salary: number | null;
    readonly defaultSalary: number;
    readonly extraIncome: number;
    readonly extraIncomeMemo: string | null;
  };
  readonly step2: {
    readonly lines: readonly unknown[];
    readonly previousActuals: readonly {
      readonly recurringCostId: number;
      readonly amount: number;
    }[];
    readonly occasionalHints: readonly number[];
    readonly renewalReminders: readonly number[];
  };
  readonly step3: {
    readonly debitOpeningBalance: number;
    readonly topUpTotal: number;
    readonly debitRecordedTotal: number;
    readonly debitTheoreticalBalance: number;
    readonly actualBalance: { readonly value: number; readonly stale: boolean } | null;
  };
  readonly step4: {
    readonly recordedTotal: number;
    readonly byCategory: readonly { readonly categoryId: number; readonly total: number }[];
    readonly confirmed: {
      readonly recordedTotal: number;
      readonly actual: number;
      readonly stale: boolean;
    } | null;
  };
  readonly nextVariableBudget: number;
  readonly sweepRule: { readonly kind: "savings_only" };
  readonly preview:
    | {
        readonly kind: "ready";
        readonly result: {
          readonly debitSpent: number;
          readonly unrecordedAmount: number;
          readonly mainSurplus: number;
          readonly variableSurplus: number;
          readonly totalSweep: number;
          readonly debitRefill: number;
          readonly allocation: {
            readonly kind: "surplus";
            readonly extraRepayment: number;
            readonly savings: number;
          };
          readonly transfers: readonly (
            | { readonly kind: "debit_refill"; readonly amount: number }
            | { readonly kind: "savings"; readonly amount: number }
          )[];
        };
      }
    | {
        readonly kind: "not_ready";
        readonly errors: readonly (
          | { readonly type: "SalaryMissing" }
          | { readonly type: "CostLineUnconfirmed"; readonly name: string }
          | { readonly type: "DebitBalanceMissing" }
          | { readonly type: "ExternalMissing" }
        )[];
      };
};

const makeDraft = (overrides?: {
  readonly currentStep?: number;
  readonly samePayPeriod?: boolean;
  readonly preview?: MockDraft["preview"];
}): MockDraft => ({
  cycleId: 1,
  currentStep: overrides?.currentStep ?? 1,
  isFirstSettlement: true,
  samePayPeriod: overrides?.samePayPeriod ?? true,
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
      {
        state: "unconfirmed",
        source: { kind: "pre_start" },
        name: "使い始める前の利用分",
      },
    ],
    previousActuals: [{ recurringCostId: 2, amount: 5000 }],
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
  sweepRule: { kind: "savings_only" },
  preview: overrides?.preview ?? {
    kind: "not_ready",
    errors: [
      { type: "SalaryMissing" },
      { type: "CostLineUnconfirmed", name: "電気代" },
      { type: "CostLineUnconfirmed", name: "使い始める前の利用分" },
      { type: "DebitBalanceMissing" },
      { type: "ExternalMissing" },
    ],
  },
});

describe("SettlementWizardScreen（画面操作とエラー表示パターンの結合確認）", () => {
  it("開始確認から Step 1〜6 完了・振替チェック・直近の取り消しまで通しで操作できる", async () => {
    let stateDraft = makeDraft();
    let lowVariableAcknowledged = false;
    let completed = false;
    let transferCheckedAt: string | null = null;

    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settlement/draft") && init?.method === "POST") {
        return Promise.resolve(Response.json(stateDraft));
      }
      if (url.endsWith("/api/settlement/draft/steps/1") && init?.method === "PUT") {
        stateDraft = {
          ...stateDraft,
          currentStep: 2,
          step1: { ...stateDraft.step1, salary: 250_000 },
        };
        return Promise.resolve(Response.json(stateDraft));
      }
      if (url.endsWith("/api/settlement/draft/steps/2") && init?.method === "PUT") {
        stateDraft = {
          ...stateDraft,
          currentStep: 3,
          step2: {
            ...stateDraft.step2,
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
                state: "confirmed",
                source: {
                  kind: "recurring_cost",
                  recurringCostId: 2,
                  ruleKind: "variable",
                  costGroup: "living",
                },
                name: "電気代",
                amount: 0,
                edited: true,
              },
              {
                state: "confirmed",
                source: { kind: "pre_start" },
                name: "使い始める前の利用分",
                amount: 0,
                edited: true,
              },
            ],
          },
        };
        return Promise.resolve(Response.json(stateDraft));
      }
      if (url.endsWith("/api/settlement/draft/steps/3") && init?.method === "PUT") {
        stateDraft = {
          ...stateDraft,
          currentStep: 4,
          step3: {
            ...stateDraft.step3,
            actualBalance: { value: 18_000, stale: false },
          },
        };
        return Promise.resolve(Response.json(stateDraft));
      }
      if (url.endsWith("/api/settlement/draft/steps/4") && init?.method === "PUT") {
        stateDraft = {
          ...stateDraft,
          currentStep: 5,
          step4: {
            ...stateDraft.step4,
            confirmed: {
              recordedTotal: 8000,
              actual: 8000,
              stale: false,
            },
          },
          preview: {
            kind: "ready",
            result: {
              debitSpent: 32_000,
              unrecordedAmount: 2000,
              mainSurplus: 130_000,
              variableSurplus: 10_000,
              totalSweep: 140_000,
              debitRefill: 32_000,
              allocation: { kind: "surplus", extraRepayment: 0, savings: 140_000 },
              transfers: [
                { kind: "debit_refill", amount: 32_000 },
                { kind: "savings", amount: 140_000 },
              ],
            },
          },
        };
        return Promise.resolve(Response.json(stateDraft));
      }
      if (url.endsWith("/api/settlement/draft/complete") && init?.method === "POST") {
        if (!String(init.body).includes('"lowVariable":true') && !lowVariableAcknowledged) {
          lowVariableAcknowledged = true;
          return Promise.resolve(
            Response.json(
              {
                error: {
                  type: "SettlementNotReady",
                  errors: [
                    {
                      type: "LowVariableNotAcknowledged",
                      warnings: [{ recurringCostId: 2, name: "電気代", amount: 0, previous: 5000 }],
                    },
                  ],
                },
              },
              { status: 409 },
            ),
          );
        }
        completed = true;
        return Promise.resolve(
          Response.json({
            id: 20,
            cycleId: 1,
            completedAt: "2026-12-25T08:00:00.000Z",
            input: {
              salary: 250_000,
              extraIncome: 0,
              extraIncomeMemo: null,
              costLines: [],
              debitActualBalance: 18_000,
              external: { recordedTotal: 8000, actual: 8000 },
              nextVariableBudget: 50_000,
            },
            result: {
              debitSpent: 32_000,
              unrecordedAmount: 2000,
              mainSurplus: 130_000,
              variableSurplus: 10_000,
              totalSweep: 140_000,
              debitRefill: 32_000,
              allocation: { kind: "surplus", extraRepayment: 0, savings: 140_000 },
            },
            transfers: [
              { id: 1, kind: "debit_refill", amount: 32_000, checkedAt: transferCheckedAt },
              { id: 2, kind: "savings", amount: 140_000, checkedAt: null },
            ],
          }),
        );
      }
      if (url.endsWith("/api/settlements/20/transfers/1") && init?.method === "PATCH") {
        transferCheckedAt = "2026-12-25T09:00:00.000Z";
        return Promise.resolve(
          Response.json({
            id: 1,
            kind: "debit_refill",
            amount: 32_000,
            checkedAt: transferCheckedAt,
          }),
        );
      }
      if (url.endsWith("/api/settlements/latest/undo") && init?.method === "POST") {
        completed = false;
        return Promise.resolve(Response.json(stateDraft));
      }
      return Promise.resolve(Response.json({ error: { type: "InternalError" } }, { status: 500 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const onAppStateChanged = vi.fn(async () => {});

    render(
      <SettlementWizardScreen
        externalLabel="Suica"
        categories={categories}
        onAppStateChanged={onAppStateChanged}
        onNavigate={() => {}}
      />,
    );

    // 開始時確認ダイアログ（samePayPeriod）
    expect(
      await screen.findByRole("dialog", { name: "前回の精算から給料日を迎えていません" }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "理解して精算を続ける" }));

    // Step 1 → Step 2
    expect(screen.getByRole("heading", { name: "収入の確認" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    // Step 2：電気代を 0、pre_start を「なし（0円）」にして Step 3 へ
    expect(await screen.findByRole("heading", { name: "定期支出の確認" })).toBeDefined();
    fireEvent.change(screen.getByRole("textbox", { name: "電気代の金額" }), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "なし（0円）" }));
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    // Step 3 → Step 4
    expect(await screen.findByRole("heading", { name: "デビット実残高" })).toBeDefined();
    fireEvent.change(screen.getByRole("textbox", { name: "デビット口座の現在残高" }), {
      target: { value: "18000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    // Step 4 → Step 5
    expect(await screen.findByRole("heading", { name: "外部払い実績" })).toBeDefined();
    expect(screen.getByText("交通費")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "この金額（8,000円）で確定" }));

    // Step 5：低い変動費の確認ダイアログを経て確定
    expect(await screen.findByRole("heading", { name: "見込み確認・確定" })).toBeDefined();
    expect(screen.getByText("+140,000円")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "精算を確定する" }));

    expect(
      await screen.findByRole("dialog", { name: "毎月変動の金額が前回より少なくなっています" }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "確認して精算を確定する" }));

    // Step 6：振替チェックと取り消し
    expect(await screen.findByText("今月の精算を確定しました")).toBeDefined();
    expect(completed).toBe(true);
    expect(screen.getByText("0 / 2 件完了")).toBeDefined();

    fireEvent.click(screen.getByRole("checkbox", { name: /メイン口座 → デビット口座/ }));
    expect(await screen.findByText("1 / 2 件完了")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "直近の精算を取り消す" }));
    expect(screen.getByRole("dialog", { name: "直近の精算を取り消しますか？" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "取り消して下書きへ戻す" }));

    expect(await screen.findByRole("heading", { name: "見込み確認・確定" })).toBeDefined();
    expect(screen.getByText("直近の精算を取り消して下書きに戻しました。")).toBeDefined();
    expect(onAppStateChanged).toHaveBeenCalledTimes(2);
  });

  it("API の失敗（500 Unavailable・Step 1 インラインエラー・Step 5 一括ジャンプ）を適切に表示する", async () => {
    let loadCalls = 0;
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/settlement/draft") && init?.method === "POST") {
        loadCalls += 1;
        if (loadCalls === 1) {
          return Promise.resolve(
            Response.json({ error: { type: "InternalError" } }, { status: 500 }),
          );
        }
        return Promise.resolve(
          Response.json(
            makeDraft({
              currentStep: 5,
              samePayPeriod: false,
              preview: {
                kind: "not_ready",
                errors: [{ type: "SalaryMissing" }],
              },
            }),
          ),
        );
      }
      return Promise.resolve(Response.json({}, { status: 404 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <SettlementWizardScreen
        externalLabel="Suica"
        categories={categories}
        onAppStateChanged={async () => {}}
        onNavigate={() => {}}
      />,
    );

    expect((await screen.findByRole("alert")).textContent).toContain("サーバーで問題が起きました");

    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));

    expect(await screen.findByText("まだ精算を確定できません")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Step 1 へ" }));
    expect(screen.getByRole("heading", { name: "収入の確認" })).toBeDefined();

    // 不正入力でインラインエラー
    fireEvent.change(screen.getByRole("textbox", { name: "今月の給料" }), {
      target: { value: "abc" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect(screen.getByRole("alert").textContent).toContain("0 円以上 1 億円以下");
  });
});
