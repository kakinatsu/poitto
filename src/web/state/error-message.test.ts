import { describe, expect, it } from "vitest";
import type { ApiError } from "../../contract/error";
import {
  classifyCompletionErrors,
  classifyFailure,
  failureMessage,
  mergeAcknowledged,
} from "./error-message";

describe("classifyFailure（ui-design §5.2 の 5 パターン分類）", () => {
  it("InvalidRequest と OccurredOnOutOfRange を inline に分類し、許容範囲を含める", () => {
    expect(
      classifyFailure({
        kind: "failed",
        error: { type: "InvalidRequest", issues: [{ path: ["amount"], message: "invalid" }] },
      }),
    ).toEqual({
      pattern: "inline",
      message: "入力の形が正しくありません。金額や文字数を確かめてください。",
    });

    expect(
      classifyFailure({
        kind: "failed",
        error: {
          type: "OccurredOnOutOfRange",
          earliest: "2026-11-25",
          latest: "2026-12-10",
        },
      }),
    ).toEqual({
      pattern: "inline",
      message: "日付は 11月25日(水)〜12月10日(木) の間で選んでください。",
    });
    expect(
      classifyFailure({
        kind: "failed",
        error: { type: "NothingSpent" },
      }),
    ).toEqual({
      pattern: "inline",
      message: "支出額とポイントの合計は 1 円以上にしてください。",
    });
  });

  it.each([
    ["cycle_expenses", "今のサイクルの支出"],
    ["week_expenses", "今週の支出"],
    ["master", "定期支出"],
    ["step2", "精算の定期支出"],
  ] as const)("AboveTotalLimit（%s）を banner に分類し、対象範囲を示す", (scope, keyword) => {
    const action = classifyFailure({
      kind: "failed",
      error: { type: "AboveTotalLimit", scope },
    });
    expect(action.pattern).toBe("banner");
    if (action.pattern === "banner") {
      expect(action.message).toContain(keyword);
      expect(action.reloadRecommended).toBe(false);
    }
  });

  it.each<{ readonly error: ApiError; readonly reload: boolean; readonly keyword: string }>([
    {
      error: { type: "CategoryNameDuplicated", name: "食費" },
      reload: false,
      keyword: "食費",
    },
    {
      error: { type: "CardNameDuplicated", name: "楽天カード" },
      reload: false,
      keyword: "楽天カード",
    },
    {
      error: { type: "ShortcutDefaultCategoryArchived" },
      reload: false,
      keyword: "ショートカットの既定カテゴリ",
    },
    {
      error: { type: "DefaultCategoryNotSet" },
      reload: false,
      keyword: "既定カテゴリが設定されていません",
    },
    {
      error: { type: "BudgetBoxesChanged" },
      reload: true,
      keyword: "予算の枠",
    },
    {
      error: { type: "CategoryArchived" },
      reload: true,
      keyword: "カテゴリの一覧",
    },
    {
      error: { type: "ActiveCategoryMissing", categoryId: 1 },
      reload: true,
      keyword: "カテゴリの一覧",
    },
    {
      error: { type: "CategoriesChanged" },
      reload: true,
      keyword: "カテゴリの一覧",
    },
    {
      error: { type: "ActiveRecurringCostMissing", recurringCostId: 1 },
      reload: true,
      keyword: "定期支出の一覧",
    },
    {
      error: { type: "RecurringCostsChanged" },
      reload: true,
      keyword: "定期支出の一覧",
    },
    {
      error: { type: "ActiveCardMissing", cardId: 1 },
      reload: true,
      keyword: "カードの一覧",
    },
    {
      error: { type: "CardsChanged" },
      reload: true,
      keyword: "カードの一覧",
    },
    {
      error: { type: "CardSetChanged" },
      reload: true,
      keyword: "カードの組",
    },
    {
      error: { type: "NotFound", resource: "expense" },
      reload: true,
      keyword: "対象が見つかりません",
    },
    {
      error: { type: "NotLatest" },
      reload: true,
      keyword: "直近の精算",
    },
    {
      error: { type: "NextCycleNotEmpty" },
      reload: false,
      keyword: "次のサイクルにすでに支出",
    },
    {
      error: { type: "CompleteConflict" },
      reload: true,
      keyword: "別の更新と重なりました",
    },
    {
      error: { type: "UndoConflict" },
      reload: true,
      keyword: "別の更新と重なりました",
    },
  ])("バナー対象エラー $error.type を banner に分類する", ({ error, reload, keyword }) => {
    const action = classifyFailure({ kind: "failed", error });
    expect(action.pattern).toBe("banner");
    if (action.pattern === "banner") {
      expect(action.reloadRecommended).toBe(reload);
      expect(action.message).toContain(keyword);
    }
  });

  it("SettlementNotReady で修正理由と確認理由が混在するとき、修正理由一括リストを優先する", () => {
    const action = classifyFailure({
      kind: "failed",
      error: {
        type: "SettlementNotReady",
        errors: [
          { type: "SalaryMissing" },
          { type: "CostLineUnconfirmed", name: "電気代" },
          { type: "CostTotalOutOfRange" },
          { type: "VariableBudgetOutOfRange" },
          { type: "BalancesMissing" },
          { type: "BalancesStale" },
          { type: "BalancesCardsChanged" },
          { type: "CycleMismatch" },
          {
            type: "LowVariableNotAcknowledged",
            warnings: [{ recurringCostId: 1, name: "電気代", amount: 0, previous: 5000 }],
          },
          { type: "SamePayPeriodNotAcknowledged" },
          { type: "UnrecordedNotAcknowledged", unrecordedAmount: 2000 },
        ],
      },
    });

    expect(action.pattern).toBe("blocking_list");
    if (action.pattern === "blocking_list") {
      expect(action.items.map((item) => item.targetStep)).toEqual([1, 2, 2, null, 3, 3, 3, null]);
      expect(action.items[1]?.message).toContain("電気代");
    }
  });

  it("SettlementNotReady で確認理由のみ残るとき、すべて confirm にまとめる", () => {
    const action = classifyFailure({
      kind: "failed",
      error: {
        type: "SettlementNotReady",
        errors: [
          {
            type: "LowVariableNotAcknowledged",
            warnings: [{ recurringCostId: 2, name: "ガス代", amount: 100, previous: 4000 }],
          },
          { type: "SamePayPeriodNotAcknowledged" },
          { type: "UnrecordedNotAcknowledged", unrecordedAmount: -3500 },
        ],
      },
    });

    expect(action).toEqual({
      pattern: "confirm",
      lowVariableWarnings: [{ recurringCostId: 2, name: "ガス代", amount: 100, previous: 4000 }],
      samePayPeriod: true,
      unrecordedAmount: -3500,
    });
  });

  it("classifyCompletionErrors に空配列が渡された場合は unavailable を返す", () => {
    expect(classifyCompletionErrors([])).toEqual({
      pattern: "unavailable",
      message: "精算状態の確認に失敗しました。ページを再読み込みしてください。",
    });
  });

  it("画面遷移・回復対象（NotSetUp / AlreadySetUp / Unauthorized / InternalError / unreachable）を分類する", () => {
    expect(classifyFailure({ kind: "failed", error: { type: "NotSetUp" } })).toEqual({
      pattern: "transition",
      to: "/setup",
    });
    expect(classifyFailure({ kind: "failed", error: { type: "FirstCycleChanged" } })).toEqual({
      pattern: "banner",
      message: expect.stringContaining("次の精算目安日が変わりました"),
      reloadRecommended: false,
    });
    expect(classifyFailure({ kind: "failed", error: { type: "AlreadySetUp" } })).toEqual({
      pattern: "transition",
      to: "/",
    });
    expect(classifyFailure({ kind: "failed", error: { type: "Unauthorized" } }).pattern).toBe(
      "unavailable",
    );
    expect(classifyFailure({ kind: "failed", error: { type: "InternalError" } }).pattern).toBe(
      "unavailable",
    );
    expect(classifyFailure({ kind: "unreachable" }).pattern).toBe("unavailable");
  });
});

describe("mergeAcknowledged と failureMessage", () => {
  it("mergeAcknowledged はすでに同意済みのフラグを保持したまま更新する", () => {
    const afterSamePeriod = mergeAcknowledged(
      { lowVariable: false, samePayPeriod: false, unrecorded: false },
      { samePayPeriod: true },
    );
    expect(afterSamePeriod).toEqual({
      lowVariable: false,
      samePayPeriod: true,
      unrecorded: false,
    });

    const afterBoth = mergeAcknowledged(afterSamePeriod, { lowVariable: true, unrecorded: true });
    expect(afterBoth).toEqual({ lowVariable: true, samePayPeriod: true, unrecorded: true });
  });

  it("failureMessage は成功時に null、失敗時に単一文字列を返す", () => {
    expect(failureMessage({ kind: "ok", value: 1 })).toBeNull();
    expect(failureMessage({ kind: "failed", error: { type: "NotSetUp" } })).toContain(
      "初回セットアップがまだです",
    );
    expect(failureMessage({ kind: "failed", error: { type: "AlreadySetUp" } })).toContain(
      "初回セットアップは済んでいます",
    );
    expect(
      failureMessage({
        kind: "failed",
        error: { type: "SettlementNotReady", errors: [{ type: "SalaryMissing" }] },
      }),
    ).toContain("Step 1");
    expect(
      failureMessage({
        kind: "failed",
        error: { type: "SettlementNotReady", errors: [{ type: "SamePayPeriodNotAcknowledged" }] },
      }),
    ).toContain("確認が必要");
  });
});
