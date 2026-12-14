import { describe, expect, it } from "vitest";
import {
  ACTIVE_CARDS_MAX,
  CARDS_MAX,
  Card,
  ListCardsResponse,
  UpdateCardsRequest,
  UpdateCardsResponse,
} from "./card";

const card = { id: 1, name: "Aカード", archived: false };

describe("UpdateCardsRequest（PUT /api/cards）", () => {
  it("既存と新規を受け付け、使用中は 10 件まで、全体の送信上限は 100 件", () => {
    expect(CARDS_MAX).toBe(100);
    expect(ACTIVE_CARDS_MAX).toBe(10);
    const body = { cards: [card, { id: null, name: " Bカード ", archived: false }] };
    expect(UpdateCardsRequest.parse(body)).toEqual({
      cards: [card, { id: null, name: "Bカード", archived: false }],
    });
    const make = (activeCount: number, archivedCount: number) => ({
      cards: [
        ...Array.from({ length: activeCount }, (_, i) => ({
          id: null,
          name: `c${i}`,
          archived: false,
        })),
        ...Array.from({ length: archivedCount }, (_, i) => ({
          id: i + 1,
          name: `a${i}`,
          archived: true,
        })),
      ],
    });
    expect(UpdateCardsRequest.safeParse(make(10, 90)).success).toBe(true);
    expect(UpdateCardsRequest.safeParse(make(11, 0)).success).toBe(false);
    expect(UpdateCardsRequest.safeParse(make(10, 91)).success).toBe(false);
  });
  it("不正な形や知らないキーを拒む", () => {
    expect(UpdateCardsRequest.safeParse({ cards: [{ ...card, id: 0 }] }).success).toBe(false);
    expect(UpdateCardsRequest.safeParse({ cards: [{ ...card, name: " " }] }).success).toBe(false);
    expect(UpdateCardsRequest.safeParse({ cards: [{ ...card, archived: "no" }] }).success).toBe(
      false,
    );
    expect(UpdateCardsRequest.safeParse({ cards: [{ ...card, extra: 1 }] }).success).toBe(false);
    expect(UpdateCardsRequest.safeParse({ cards: [], x: 1 }).success).toBe(false);
  });
});

describe("Card・ListCardsResponse・UpdateCardsResponse", () => {
  it("id は必須の整数", () => {
    expect(Card.parse(card)).toEqual(card);
    expect(ListCardsResponse.parse({ cards: [card] })).toEqual({ cards: [card] });
    expect(UpdateCardsResponse.parse({ cards: [card] })).toEqual({ cards: [card] });
    expect(Card.safeParse({ ...card, id: null }).success).toBe(false);
  });
});
