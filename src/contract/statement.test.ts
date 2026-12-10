import { describe, expect, it } from "vitest";
import { StatementQuery, StatementResponse } from "./statement";

describe("StatementQuery", () => {
  it.each(["1", String(Number.MAX_SAFE_INTEGER)])("サイクル ID %s を受け付ける", (cycleId) => {
    expect(StatementQuery.parse({ cycleId })).toEqual({ cycleId: Number(cycleId) });
  });

  it.each([
    {},
    { cycleId: "" },
    { cycleId: "0" },
    { cycleId: "01" },
    { cycleId: "9007199254740992" },
    { from: "2026-01-01", to: "2026-01-31" },
    { cycleId: "1", from: "2026-01-01" },
  ])("不正な指定を拒む", (query) => {
    expect(StatementQuery.safeParse(query).success).toBe(false);
  });
});

describe("StatementResponse", () => {
  it("Markdown 本文を返す", () => {
    expect(StatementResponse.parse({ markdown: "総合計 0 円" })).toEqual({
      markdown: "総合計 0 円",
    });
  });

  it.each([{}, { markdown: "" }, { markdown: "本文", paymentKind: "debit" }])(
    "不正な応答を拒む",
    (response) => {
      expect(StatementResponse.safeParse(response).success).toBe(false);
    },
  );
});
