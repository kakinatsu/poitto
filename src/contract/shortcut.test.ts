import { describe, expect, it } from "vitest";
import { ShortcutExpenseRequest, ShortcutExpenseResponse } from "./shortcut";

describe("ShortcutExpenseRequest（POST /api/shortcut/expenses、要件 §5.2）", () => {
  it("必須は金額だけ", () => {
    expect(ShortcutExpenseRequest.parse({ amount: 160 })).toEqual({ amount: 160 });
  });
  it("カテゴリは名前で指定し、前後の空白を除く", () => {
    expect(
      ShortcutExpenseRequest.parse({
        amount: 160,
        category: " 交通費 ",
        memo: "電車",
        clientRequestId: "abc",
      }),
    ).toEqual({
      amount: 160,
      category: "交通費",
      memo: "電車",
      clientRequestId: "abc",
    });
  });
  it("空文字のカテゴリ・メモ・送信 ID は省略と同じ null にそろえる（schema 仮定 A4）", () => {
    expect(
      ShortcutExpenseRequest.parse({ amount: 1, category: "", memo: " ", clientRequestId: "" }),
    ).toEqual({ amount: 1, category: null, memo: null, clientRequestId: null });
  });
  it.each([0, -1, 1.5, "160", 100_000_001])("金額 %j を拒む", (amount) => {
    expect(ShortcutExpenseRequest.safeParse({ amount }).success).toBe(false);
  });
  it("発生日・paymentKind・pointsUsed・fromSavings は受け付けない（未知のキーとして拒む）", () => {
    expect(ShortcutExpenseRequest.safeParse({ amount: 1, occurredOn: "2026-12-06" }).success).toBe(
      false,
    );
    expect(ShortcutExpenseRequest.safeParse({ amount: 1, paymentKind: "debit" }).success).toBe(
      false,
    );
    expect(ShortcutExpenseRequest.safeParse({ amount: 1, pointsUsed: 0 }).success).toBe(false);
    expect(ShortcutExpenseRequest.safeParse({ amount: 1, fromSavings: true }).success).toBe(false);
  });
  it("カテゴリを ID で指定する要求は拒む", () => {
    expect(ShortcutExpenseRequest.safeParse({ amount: 1, categoryId: 1 }).success).toBe(false);
    expect(ShortcutExpenseRequest.safeParse({ amount: 1, category: 1 }).success).toBe(false);
  });
  it("長すぎるカテゴリ名・送信 ID を拒む", () => {
    expect(ShortcutExpenseRequest.safeParse({ amount: 1, category: "あ".repeat(51) }).success).toBe(
      false,
    );
    expect(
      ShortcutExpenseRequest.safeParse({ amount: 1, clientRequestId: "a".repeat(201) }).success,
    ).toBe(false);
  });
});

describe("ShortcutExpenseResponse", () => {
  it("登録した支出・カテゴリ名・二重送信だったかを返す", () => {
    const body = {
      expense: {
        id: 1,
        occurredOn: "2026-12-06",
        amount: 160,
        pointsUsed: 0,
        categoryId: 2,
        memo: null,
        fromSavings: false,
        createdAt: "2026-12-10T09:00:00.000Z",
        source: "shortcut",
      },
      categoryName: "交通費",
      duplicated: false,
    };
    expect(ShortcutExpenseResponse.parse(body)).toEqual(body);
    expect(ShortcutExpenseResponse.safeParse({ ...body, duplicated: undefined }).success).toBe(
      false,
    );
    expect(ShortcutExpenseResponse.safeParse({ ...body, categoryName: "" }).success).toBe(false);
    expect(ShortcutExpenseResponse.safeParse({ ...body, expense: {} }).success).toBe(false);
  });
});
