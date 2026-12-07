import { describe, expect, it } from "vitest";
import { MEMO_MAX_LENGTH, NAME_MAX_LENGTH, name, optionalName, optionalText } from "./text";

describe("name（空でない名前）", () => {
  it("前後の空白を除く", () => {
    expect(name.parse("  食費  ")).toBe("食費");
    expect(name.parse("\t食費\n")).toBe("食費");
  });
  it("空白だけの名前を拒む", () => {
    expect(name.safeParse("").success).toBe(false);
    expect(name.safeParse("   ").success).toBe(false);
  });
  it("空白を除いて 50 文字まで", () => {
    expect(NAME_MAX_LENGTH).toBe(50);
    expect(name.safeParse(` ${"あ".repeat(50)} `).success).toBe(true);
    expect(name.safeParse("あ".repeat(51)).success).toBe(false);
  });
  it("null と数を拒む", () => {
    expect(name.safeParse(null).success).toBe(false);
    expect(name.safeParse(1).success).toBe(false);
  });
});

describe("optionalText（メモなど）", () => {
  it("前後の空白を除く", () => {
    expect(optionalText.parse("  昼ごはん  ")).toBe("昼ごはん");
  });
  it("空文字・空白だけ・null を null にそろえる", () => {
    expect(optionalText.parse("")).toBeNull();
    expect(optionalText.parse("   ")).toBeNull();
    expect(optionalText.parse(null)).toBeNull();
  });
  it("空白を除いて 200 文字まで", () => {
    expect(MEMO_MAX_LENGTH).toBe(200);
    expect(optionalText.safeParse(` ${"a".repeat(200)} `).success).toBe(true);
    expect(optionalText.safeParse("a".repeat(201)).success).toBe(false);
  });
  it("数を拒む", () => {
    expect(optionalText.safeParse(1).success).toBe(false);
  });
});

describe("optionalName（省略できる名前）", () => {
  it("前後の空白を除き、空なら null にする", () => {
    expect(optionalName.parse("  食費 ")).toBe("食費");
    expect(optionalName.parse("")).toBeNull();
    expect(optionalName.parse("  ")).toBeNull();
    expect(optionalName.parse(null)).toBeNull();
  });
  it("空白を除いて 50 文字まで", () => {
    expect(optionalName.safeParse(` ${"あ".repeat(50)} `).success).toBe(true);
    expect(optionalName.safeParse("あ".repeat(51)).success).toBe(false);
  });
});
