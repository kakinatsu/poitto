import { describe, expect, it } from "vitest";
import { paidAmountToShow, readPayment, savedPriceText } from "./payment-input";

describe("readPayment（値段とポイントから支出額を求める）", () => {
  it.each([
    ["1200", "200", 1_000, 200],
    ["1,200", "", 1_200, 0],
    ["1200", "0", 1_200, 0],
    ["500", "500", 0, 500],
    ["100000000", "", 100_000_000, 0],
    ["200000000", "100000000", 100_000_000, 100_000_000],
  ])("金額 %s・ポイント %j → 支出額 %d・ポイント %d", (price, points, amount, pointsUsed) => {
    expect(readPayment(price, points)).toEqual({ ok: true, amount, pointsUsed });
  });

  it.each([
    ["", "", "price"],
    ["0", "", "price"],
    ["0", "500", "price"],
    ["100000001", "", "price"],
    ["1200", "abc", "points"],
    ["300000000", "100000001", "points"],
    ["500", "501", "points"],
  ])("金額 %j・ポイント %j は %s の欄のエラーにする", (price, points, field) => {
    expect(readPayment(price, points)).toMatchObject({ ok: false, field });
  });
});

describe("savedPriceText", () => {
  it.each([
    { amount: 1_000, pointsUsed: 200 },
    { amount: 890, pointsUsed: 0 },
    { amount: 0, pointsUsed: 500 },
    { amount: 100_000_000, pointsUsed: 100_000_000 },
  ])("保存済みの $amount 円・$pointsUsed ポイントは、開いて読み直しても変わらない", (saved) => {
    expect(readPayment(savedPriceText(saved), String(saved.pointsUsed))).toEqual({
      ok: true,
      ...saved,
    });
  });
});

describe("paidAmountToShow", () => {
  it.each([
    ["1200", "200", 1_000],
    ["500", "500", 0],
    ["1200", "", null],
    ["1200", "0", null],
    ["", "200", null],
    ["100", "200", null],
  ])("金額 %j・ポイント %j → %j", (price, points, shown) => {
    expect(paidAmountToShow(readPayment(price, points))).toBe(shown);
  });
});
