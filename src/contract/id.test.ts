import { describe, expect, it } from "vitest";
import { entityId, entityIdParam } from "./id";

describe("entityId", () => {
  it("1 以上の安全な整数だけを受け付ける", () => {
    expect(entityId.safeParse(1).success).toBe(true);
    expect(entityId.safeParse(Number.MAX_SAFE_INTEGER).success).toBe(true);
    expect(entityId.safeParse(0).success).toBe(false);
    expect(entityId.safeParse(1.5).success).toBe(false);
    expect(entityId.safeParse("1").success).toBe(false);
    expect(entityId.safeParse(Number.MAX_SAFE_INTEGER + 1).success).toBe(false);
  });
});

describe("entityIdParam（パスの ID）", () => {
  it.each([
    ["1", 1],
    ["42", 42],
    ["9007199254740991", Number.MAX_SAFE_INTEGER],
  ])("%s を数値 %d にする", (s, n) => {
    expect(entityIdParam.parse(s)).toBe(n);
  });
  it.each(["0", "01", "-1", "1.0", "1e3", " 1", "1 ", "0x10", "", "a1", "1a", "9007199254740992"])(
    "%j を拒む",
    (s) => {
      expect(entityIdParam.safeParse(s).success).toBe(false);
    },
  );
});
