import { describe, expect, it } from "vitest";
import {
  DebitTopUp,
  EditTopUpRequest,
  ListTopUpsResponse,
  RecordTopUpRequest,
  TopUpParams,
} from "./top-up";

describe("RecordTopUpRequest（POST /api/top-ups、要件 §5.2）", () => {
  it("金額だけで受け付け、発生日とメモも受け付ける", () => {
    expect(RecordTopUpRequest.parse({ amount: 10_000 })).toEqual({ amount: 10_000 });
    expect(
      RecordTopUpRequest.parse({ amount: 10_000, occurredOn: "2026-12-06", memo: " 追加 " }),
    ).toEqual({ amount: 10_000, occurredOn: "2026-12-06", memo: "追加" });
  });
  it.each([0, 1.5, "10000", 100_000_001])("金額 %j を拒む", (amount) => {
    expect(RecordTopUpRequest.safeParse({ amount }).success).toBe(false);
  });
  it("知らないキーを拒む（途中補充に支払方法・カテゴリは無い）", () => {
    expect(RecordTopUpRequest.safeParse({ amount: 1, categoryId: 1 }).success).toBe(false);
    expect(RecordTopUpRequest.safeParse({ amount: 1, paymentKind: "debit" }).success).toBe(false);
  });
  it("発生日は実在する日付だけ", () => {
    expect(RecordTopUpRequest.safeParse({ amount: 1, occurredOn: "2026-02-29" }).success).toBe(
      false,
    );
  });
});

describe("EditTopUpRequest（PATCH /api/top-ups/:id）", () => {
  it("1 項目だけでも受け付け、空の要求を拒む", () => {
    expect(EditTopUpRequest.parse({ amount: 1 })).toEqual({ amount: 1 });
    expect(EditTopUpRequest.parse({ occurredOn: "2026-12-01" })).toEqual({
      occurredOn: "2026-12-01",
    });
    expect(EditTopUpRequest.parse({ memo: null })).toEqual({ memo: null });
    expect(EditTopUpRequest.safeParse({}).success).toBe(false);
    expect(EditTopUpRequest.safeParse({ amount: 0 }).success).toBe(false);
    expect(EditTopUpRequest.safeParse({ amount: 1, x: 1 }).success).toBe(false);
  });
});

describe("TopUpParams と応答", () => {
  it("パスの id を数値にする", () => {
    expect(TopUpParams.parse({ id: "3" })).toEqual({ id: 3 });
    expect(TopUpParams.safeParse({ id: "x" }).success).toBe(false);
  });
  it("一覧と 1 件の形", () => {
    const topUp = {
      createdAt: "2026-12-06T21:00:00.000Z",
      id: 3,
      occurredOn: "2026-12-06",
      amount: 10_000,
      memo: null,
    };
    expect(DebitTopUp.safeParse({ ...topUp, createdAt: undefined }).success).toBe(false);
    expect(DebitTopUp.safeParse({ ...topUp, createdAt: "2026-12-06" }).success).toBe(false);
    expect(DebitTopUp.parse(topUp)).toEqual(topUp);
    expect(ListTopUpsResponse.parse({ topUps: [topUp] })).toEqual({ topUps: [topUp] });
    expect(DebitTopUp.safeParse({ ...topUp, amount: 0 }).success).toBe(false);
  });
});
