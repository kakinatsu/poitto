import { describe, expect, it } from "vitest";
import { CATEGORIES_MAX, ListCategoriesResponse, UpdateCategoriesRequest } from "./category";

const item = {
  id: 1,
  name: "食費",
  defaultPaymentKind: "debit",
  cycleLimit: 10_000,
  countsTowardDailyCap: true,
  archived: false,
};

describe("UpdateCategoriesRequest（PUT /api/categories）", () => {
  it("既存（id あり）と新規（id が null）を並べて受け付ける", () => {
    const body = {
      categories: [item, { ...item, id: null, name: "交通費", defaultPaymentKind: "external" }],
    };
    expect(UpdateCategoriesRequest.parse(body)).toEqual(body);
  });
  it("個別枠は null（枠なし）にできる", () => {
    expect(
      UpdateCategoriesRequest.safeParse({ categories: [{ ...item, cycleLimit: null }] }).success,
    ).toBe(true);
  });
  it("空の一覧を受け付ける", () => {
    expect(UpdateCategoriesRequest.safeParse({ categories: [] }).success).toBe(true);
  });
  it(`${CATEGORIES_MAX} 件まで受け付け、それを超えると拒む`, () => {
    expect(CATEGORIES_MAX).toBe(100);
    const many = (n: number) => ({
      categories: Array.from({ length: n }, (_, i) => ({ ...item, id: null, name: `c${i}` })),
    });
    expect(UpdateCategoriesRequest.safeParse(many(100)).success).toBe(true);
    expect(UpdateCategoriesRequest.safeParse(many(101)).success).toBe(false);
  });
  it.each([
    ["id", undefined],
    ["id", 0],
    ["name", " "],
    ["defaultPaymentKind", "cash"],
    ["cycleLimit", -1],
    ["cycleLimit", 100_000_001],
    ["countsTowardDailyCap", 1],
    ["archived", undefined],
  ])("%s が %j なら拒む", (key, value) => {
    expect(
      UpdateCategoriesRequest.safeParse({ categories: [{ ...item, [key]: value }] }).success,
    ).toBe(false);
  });
  it("知らないキーを拒む", () => {
    expect(
      UpdateCategoriesRequest.safeParse({ categories: [{ ...item, sortOrder: 1 }] }).success,
    ).toBe(false);
    expect(UpdateCategoriesRequest.safeParse({ categories: [], x: 1 }).success).toBe(false);
  });
});

describe("ListCategoriesResponse", () => {
  it("カテゴリの一覧を返す。id は必須", () => {
    expect(ListCategoriesResponse.parse({ categories: [item] })).toEqual({ categories: [item] });
    expect(ListCategoriesResponse.safeParse({ categories: [{ ...item, id: null }] }).success).toBe(
      false,
    );
  });
});
