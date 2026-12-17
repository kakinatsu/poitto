import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { type CardId, Id } from "../ids";
import { NonEmptyText } from "../non-empty-text";
import { type Card, type CardInput, planCardUpdate } from "./card";

const id = (n: number): CardId => Id.of<"Card">(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const now = Instant.of(1_000).unwrap();
const earlier = Instant.of(500).unwrap();

const card = (n: number, name: string, archivedAt: Instant | null = null): Card => ({
  id: id(n),
  name: text(name),
  archivedAt,
});

const input = (n: number | null, name: string, archived = false): CardInput => ({
  id: n === null ? null : id(n),
  name: text(name),
  archived,
});

const fields = (name: string, archivedAt: Instant | null = null) => ({ name, archivedAt });

const cardA = card(1, "Aカード");
const cardB = card(2, "Bカード");
const oldCard = card(3, "旧カード", earlier);

describe("planCardUpdate（domain-design §7.1）", () => {
  it("初めての登録：すべて新規として、配列の順に並び順を振る", () => {
    expect(planCardUpdate([], [input(null, "Aカード"), input(null, "Bカード")], now)).toEqual(
      Result.ok([
        { kind: "insert", sortOrder: 0, fields: fields("Aカード") },
        { kind: "insert", sortOrder: 1, fields: fields("Bカード") },
      ]),
    );
  });

  it("並べ替え・名前変更・アーカイブ・復元を計画する", () => {
    const current = [cardA, cardB, oldCard];
    expect(
      planCardUpdate(
        current,
        [input(2, "B改"), input(1, "Aカード", true), input(3, "旧カード", true)],
        now,
      ),
    ).toEqual(
      Result.ok([
        { kind: "update", id: 2, sortOrder: 0, fields: fields("B改") },
        { kind: "update", id: 1, sortOrder: 1, fields: fields("Aカード", now) },
        { kind: "update", id: 3, sortOrder: 2, fields: fields("旧カード", earlier) },
      ]),
    );
    expect(
      planCardUpdate(
        current,
        [input(1, "Aカード"), input(2, "Bカード"), input(3, "旧カード")],
        now,
      ),
    ).toEqual(
      Result.ok([
        { kind: "update", id: 1, sortOrder: 0, fields: fields("Aカード") },
        { kind: "update", id: 2, sortOrder: 1, fields: fields("Bカード") },
        { kind: "update", id: 3, sortOrder: 2, fields: fields("旧カード") },
      ]),
    );
  });

  it("送らなかったアーカイブ済みのカードは書かず、新規のアーカイブ済みは今の時刻で作る", () => {
    expect(planCardUpdate([cardA, oldCard], [input(1, "Aカード")], now)).toEqual(
      Result.ok([{ kind: "update", id: 1, sortOrder: 0, fields: fields("Aカード") }]),
    );
    expect(planCardUpdate([], [input(null, "Aカード", true)], now)).toEqual(
      Result.ok([{ kind: "insert", sortOrder: 0, fields: fields("Aカード", now) }]),
    );
  });

  it("名前の入れ替え（送ったものどうし）は重複にしない", () => {
    expect(
      planCardUpdate([cardA, cardB], [input(1, "Bカード"), input(2, "Aカード")], now).isOk(),
    ).toBe(true);
  });
});

describe("planCardUpdate が拒む更新", () => {
  it("無い ID、同じ ID の重複、使っているカードの送り忘れを拒む", () => {
    expect(planCardUpdate([cardA], [input(1, "Aカード"), input(9, "x")], now)).toEqual(
      Result.err({ type: "CardNotFound", id: 9 }),
    );
    expect(planCardUpdate([cardA], [input(1, "Aカード"), input(1, "A2")], now)).toEqual(
      Result.err({ type: "CardIdDuplicated", id: 1 }),
    );
    expect(planCardUpdate([cardA, cardB, oldCard], [input(1, "Aカード")], now)).toEqual(
      Result.err({ type: "ActiveCardMissing", id: 2 }),
    );
  });

  it("名前の重複を拒む（送らなかったアーカイブ済みとの重複を含む）", () => {
    expect(planCardUpdate([], [input(null, "Aカード"), input(null, "Aカード")], now)).toEqual(
      Result.err({ type: "CardNameDuplicated", name: "Aカード" }),
    );
    expect(
      planCardUpdate([cardA, oldCard], [input(1, "Aカード"), input(null, "旧カード")], now),
    ).toEqual(Result.err({ type: "CardNameDuplicated", name: "旧カード" }));
  });
});
