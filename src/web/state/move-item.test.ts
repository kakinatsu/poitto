import { describe, expect, it } from "vitest";
import { moveItem } from "./move-item";

const items = [{ key: "a" }, { key: "b" }, { key: "c" }];
const keys = (list: readonly { readonly key: string }[]) => list.map((item) => item.key).join("");

describe("moveItem（一覧の並べ替え）", () => {
  it.each([
    ["b", -1, "bac"],
    ["b", 1, "acb"],
    ["a", 1, "bac"],
    ["c", -1, "acb"],
  ] as const)("%s を %i 動かすと %s", (key, direction, expected) => {
    expect(keys(moveItem(items, key, direction))).toBe(expected);
    expect(keys(items)).toBe("abc");
  });

  it.each([
    ["先頭を上へ", "a", -1],
    ["末尾を下へ", "c", 1],
    ["無い key", "x", 1],
  ] as const)("%s は、同じ配列をそのまま返す", (_name, key, direction) => {
    expect(moveItem(items, key, direction)).toBe(items);
  });
});
