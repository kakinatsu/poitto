import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { type BudgetBoxId, type CategoryId, Id } from "../ids";
import { NonEmptyText } from "../non-empty-text";
import { type Category, type CategoryInput, planCategoryUpdate } from "./category";

const id = (n: number): CategoryId => Id.of<"Category">(n).unwrap();
const boxId = (n: number): BudgetBoxId => Id.of<"BudgetBox">(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const now = Instant.of(1_000).unwrap();
const earlier = Instant.of(500).unwrap();
const boxes = [boxId(1), boxId(2)];

const category = (
  n: number,
  name: string,
  archivedAt: Instant | null = null,
  budgetBox = boxId(2),
): Category => ({
  id: id(n),
  name: text(name),
  budgetBoxId: budgetBox,
  archivedAt,
});

const input = (
  n: number | null,
  name: string,
  archived = false,
  budgetBox = boxId(2),
): CategoryInput => ({
  id: n === null ? null : id(n),
  name: text(name),
  budgetBoxId: budgetBox,
  archived,
});

const fields = (name: string, archivedAt: Instant | null = null, budgetBox = boxId(2)) => ({
  name,
  budgetBoxId: budgetBox,
  archivedAt,
});

const food = category(1, "食費");
const lunch = category(2, "昼ごはん", null, boxId(1));
const oldOne = category(3, "旧カテゴリ", earlier);

describe("planCategoryUpdate（domain-design §7.1）", () => {
  it("初めての登録：すべて新規として、配列の順に並び順を振る", () => {
    expect(
      planCategoryUpdate([], [input(null, "食費"), input(null, "日用品")], boxes, null, now),
    ).toEqual(
      Result.ok([
        { kind: "insert", sortOrder: 0, fields: fields("食費") },
        { kind: "insert", sortOrder: 1, fields: fields("日用品") },
      ]),
    );
  });

  it("並べ替えと項目の変更：送った値で上書きし、並び順を振り直す", () => {
    const changed: CategoryInput = {
      ...input(1, "食費"),
      budgetBoxId: boxId(1),
    };
    expect(
      planCategoryUpdate(
        [food, lunch],
        [input(2, "昼ごはん", false, boxId(1)), changed],
        boxes,
        null,
        now,
      ),
    ).toEqual(
      Result.ok([
        { kind: "update", id: 2, sortOrder: 0, fields: fields("昼ごはん", null, boxId(1)) },
        {
          kind: "update",
          id: 1,
          sortOrder: 1,
          fields: {
            name: "食費",
            budgetBoxId: boxId(1),
            archivedAt: null,
          },
        },
      ]),
    );
  });

  it("アーカイブすると今の時刻を入れ、アーカイブし続ける間は時刻を変えない。戻すと null にする", () => {
    const current = [food, lunch, oldOne];
    const sent = [
      input(1, "食費", true),
      input(2, "昼ごはん", false, boxId(1)),
      input(3, "旧カテゴリ", true),
    ];
    expect(planCategoryUpdate(current, sent, boxes, null, now)).toEqual(
      Result.ok([
        { kind: "update", id: 1, sortOrder: 0, fields: fields("食費", now) },
        { kind: "update", id: 2, sortOrder: 1, fields: fields("昼ごはん", null, boxId(1)) },
        { kind: "update", id: 3, sortOrder: 2, fields: fields("旧カテゴリ", earlier) },
      ]),
    );
    expect(
      planCategoryUpdate(
        current,
        [input(1, "食費"), input(2, "昼ごはん", false, boxId(1)), input(3, "旧カテゴリ")],
        boxes,
        null,
        now,
      ),
    ).toEqual(
      Result.ok([
        { kind: "update", id: 1, sortOrder: 0, fields: fields("食費") },
        { kind: "update", id: 2, sortOrder: 1, fields: fields("昼ごはん", null, boxId(1)) },
        { kind: "update", id: 3, sortOrder: 2, fields: fields("旧カテゴリ") },
      ]),
    );
  });

  it("送らなかったアーカイブ済みのカテゴリは書かない", () => {
    expect(planCategoryUpdate([food, oldOne], [input(1, "食費")], boxes, null, now)).toEqual(
      Result.ok([{ kind: "update", id: 1, sortOrder: 0, fields: fields("食費") }]),
    );
  });

  it("新規をアーカイブ済みで送ったら、今の時刻でアーカイブして作る", () => {
    expect(planCategoryUpdate([], [input(null, "食費", true)], boxes, null, now)).toEqual(
      Result.ok([{ kind: "insert", sortOrder: 0, fields: fields("食費", now) }]),
    );
  });
});

describe("planCategoryUpdate が拒む更新", () => {
  it("無い id", () => {
    expect(planCategoryUpdate([food], [input(1, "食費"), input(9, "x")], boxes, null, now)).toEqual(
      Result.err({ type: "CategoryNotFound", id: 9 }),
    );
  });

  it("同じ id を 2 回", () => {
    expect(
      planCategoryUpdate([food], [input(1, "食費"), input(1, "食費2")], boxes, null, now),
    ).toEqual(Result.err({ type: "CategoryIdDuplicated", id: 1 }));
  });

  it("使っているカテゴリの送り忘れ。アーカイブ済みの送り忘れは拒まない", () => {
    expect(planCategoryUpdate([food, lunch, oldOne], [input(1, "食費")], boxes, null, now)).toEqual(
      Result.err({ type: "ActiveCategoryMissing", id: 2 }),
    );
  });

  it("存在しない予算の枠の ID", () => {
    expect(
      planCategoryUpdate([food], [input(1, "食費", false, boxId(9))], boxes, null, now),
    ).toEqual(Result.err({ type: "BudgetBoxNotFound", id: 9 }));
  });

  it("名前の重複。送った中どうしでも、送らなかったアーカイブ済みとでも拒む", () => {
    expect(
      planCategoryUpdate([], [input(null, "食費"), input(null, "食費")], boxes, null, now),
    ).toEqual(Result.err({ type: "CategoryNameDuplicated", name: "食費" }));
    expect(
      planCategoryUpdate(
        [food, oldOne],
        [input(1, "食費"), input(null, "旧カテゴリ")],
        boxes,
        null,
        now,
      ),
    ).toEqual(Result.err({ type: "CategoryNameDuplicated", name: "旧カテゴリ" }));
  });

  it("名前の入れ替え（送ったものどうし）は重複にしない", () => {
    expect(
      planCategoryUpdate(
        [food, lunch],
        [input(1, "昼ごはん"), input(2, "食費")],
        boxes,
        null,
        now,
      ).isOk(),
    ).toBe(true);
  });

  it("ショートカットの既定カテゴリのアーカイブ（schema §8 Q5）。既定でないカテゴリや、アーカイブしない送信は通す", () => {
    expect(
      planCategoryUpdate(
        [food, lunch],
        [input(1, "食費", true), input(2, "昼ごはん")],
        boxes,
        id(1),
        now,
      ),
    ).toEqual(Result.err({ type: "ShortcutDefaultCategoryArchived" }));
    expect(
      planCategoryUpdate(
        [food, lunch],
        [input(1, "食費", true), input(2, "昼ごはん")],
        boxes,
        id(2),
        now,
      ).isOk(),
    ).toBe(true);
    expect(
      planCategoryUpdate(
        [food, lunch],
        [input(1, "食費"), input(2, "昼ごはん")],
        boxes,
        id(1),
        now,
      ).isOk(),
    ).toBe(true);
    expect(planCategoryUpdate([], [input(null, "食費", true)], boxes, id(1), now).isOk()).toBe(
      true,
    );
  });
});
