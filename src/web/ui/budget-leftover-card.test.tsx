import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BudgetLeftoverCard, type BudgetLeftoverView } from "./budget-leftover-card";

afterEach(cleanup);

const view = (
  lunch: number,
  others: number,
  unrecorded: number,
  total: number,
): BudgetLeftoverView => ({
  boxes: [
    { budgetBoxId: 1, name: "昼ごはん", leftover: lunch },
    { budgetBoxId: 2, name: "それ以外", leftover: others },
  ],
  unrecorded,
  total,
});
const amountOf = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe("BudgetLeftoverCard（予算の余り）", () => {
  it("合計と、枠ごとの余り・記録漏れを符号付きで出す", () => {
    render(<BudgetLeftoverCard leftover={view(2_200, 3_500, -1_200, 4_500)} />);
    expect(amountOf("予算の余り")).toBe("+4,500円");
    expect(amountOf("昼ごはん")).toBe("+2,200円");
    expect(amountOf("それ以外")).toBe("+3,500円");
    expect(amountOf("記録漏れ")).toBe("-1,200円");
  });

  it("合計がマイナスなら見出しを予算の超過にし、余った枠もそのまま出す", () => {
    render(<BudgetLeftoverCard leftover={view(2_200, -3_000, -1_500, -2_300)} />);
    expect(screen.queryByText("予算の余り")).toBeNull();
    expect(amountOf("予算の超過")).toBe("-2,300円");
    expect(amountOf("昼ごはん")).toBe("+2,200円");
  });

  it("0 円なら予算の余りとして出し、記録漏れの行は省く", () => {
    render(<BudgetLeftoverCard leftover={view(0, 0, 0, 0)} />);
    expect(amountOf("予算の余り")).toBe("0円");
    expect(amountOf("昼ごはん")).toBe("0円");
    expect(screen.queryByText("記録漏れ")).toBeNull();
  });
});
