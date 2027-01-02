import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type DashboardBoxView, DashboardView } from "./dashboard-view";

afterEach(cleanup);

const weekdayBox: DashboardBoxView = {
  kind: "weekday",
  budgetBoxId: 1,
  name: "昼ごはん",
  dailyAmount: 600,
  cycleAmount: 12_600,
  today: { kind: "weekday", remaining: 150 },
  carriedOver: 750,
};

const periodBox: DashboardBoxView = {
  kind: "period",
  budgetBoxId: 2,
  name: "それ以外",
  cycleAmount: 38_000,
  weekAllowance: 9_500,
  weekAllowanceChange: 0,
  weekRemaining: 6_200,
  cycleRemaining: 24_700,
  overflowReceived: 0,
  dailyGuide: 1_000,
};

const boxes: readonly DashboardBoxView[] = [weekdayBox, periodBox];

const baseProps = {
  cycleStartedOn: "2026-11-25",
  settlementTargetDate: "2026-12-28",
  boxes,
  fromSavingsTotal: 0,
  settlementDue: false,
  onNavigateTab: vi.fn(),
  onOpenQuickRecord: vi.fn(),
  onOpenSettlement: vi.fn(),
  quickRecordSheet: null,
};

describe("DashboardView（ui-design §6.2 予算の枠ごとのホーム）", () => {
  it("平日型・期間型の枠カードと精算目安を描画し、枠どうしの合計は出さない", () => {
    render(<DashboardView {...baseProps} />);

    expect(screen.getByRole("heading", { name: "ホーム" })).toBeDefined();
    expect(screen.getByText("11/25〜")).toBeDefined();
    expect(screen.getByRole("heading", { name: "昼ごはん" })).toBeDefined();
    expect(screen.getByText("今日の残り")).toBeDefined();
    expect(screen.getByText("150円")).toBeDefined();
    expect(screen.getByText("貯めた分")).toBeDefined();
    expect(screen.getByText("750円")).toBeDefined();
    // 平日型の枠には、先の日の分まで含む「サイクルの残り」を出さない
    expect(screen.getAllByText("サイクルの残り")).toHaveLength(1);
    expect(screen.queryByText(/の超過/u)).toBeNull();

    expect(screen.getByRole("heading", { name: "それ以外" })).toBeDefined();
    expect(screen.getByText("今週の残り")).toBeDefined();
    expect(screen.getByText("6,200円")).toBeDefined();
    expect(screen.getByText("今週の枠 9,500円")).toBeDefined();
    expect(screen.getByText("24,700円")).toBeDefined();
    expect(screen.getByText("1日の目安")).toBeDefined();
    expect(screen.getByText("1,000円")).toBeDefined();

    expect(
      screen
        .getByRole("progressbar", { name: "それ以外のサイクルの消化割合" })
        .getAttribute("value"),
    ).toBe("35");
    expect(screen.getByText("精算目安：12/28")).toBeDefined();
    expect(screen.queryByText("貯金から出した額（今月）")).toBeNull();
    expect(screen.queryByText("全体であといくら")).toBeNull();
    expect(screen.queryByText("実質あと使える額")).toBeNull();
  });

  it.each([
    [1_000, "先週までの余りから +1,000円"],
    [-1_000, "先週までの超過から -1,000円"],
  ])("今週の枠の増減 %i を、枠の下に出す", (weekAllowanceChange, text) => {
    render(<DashboardView {...baseProps} boxes={[{ ...periodBox, weekAllowanceChange }]} />);
    expect(screen.getByText("今週の枠 9,500円").nextElementSibling?.textContent).toBe(text);
  });

  it.each([0, null])("今週の枠の増減が %s なら出さない", (weekAllowanceChange) => {
    render(<DashboardView {...baseProps} boxes={[{ ...periodBox, weekAllowanceChange }]} />);
    expect(screen.queryByText(/先週までの/u)).toBeNull();
  });

  it("貯金から出した額が 1 円以上のときだけ合計行を出す", () => {
    render(<DashboardView {...baseProps} fromSavingsTotal={10_000} />);
    expect(screen.getByText("貯金から出した額（今月）").nextElementSibling?.textContent).toBe(
      "10,000円",
    );
  });

  it("平日の対象外（休日）と、settlementDue 時の警告バナー・精算へボタンを表示する", () => {
    const onOpenSettlement = vi.fn();
    render(
      <DashboardView
        {...baseProps}
        boxes={[
          {
            ...weekdayBox,
            today: { kind: "not_weekday" },
          },
          { ...periodBox, dailyGuide: null },
        ]}
        settlementDue={true}
        onOpenSettlement={onOpenSettlement}
      />,
    );

    expect(screen.getByText("今日は対象外")).toBeDefined();
    expect(screen.getByText("750円")).toBeDefined();
    expect(screen.queryByText("1日の目安")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("精算時期です（目安 12/28）");
    expect(screen.getByRole("button", { name: /^精算（確認が必要）/ })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "精算へ →" }));
    expect(onOpenSettlement).toHaveBeenCalledOnce();
  });

  it("昼ごはんの超過は、引き先のカードにだけラベルと金額で出す", () => {
    render(
      <DashboardView
        {...baseProps}
        boxes={[
          {
            ...weekdayBox,
            today: { kind: "weekday", remaining: 0 },
            carriedOver: 0,
          },
          { ...periodBox, overflowReceived: 350 },
        ]}
      />,
    );
    expect(screen.getAllByText(/の超過$/u)).toHaveLength(1);
    expect(screen.getByText("昼ごはんの超過").nextElementSibling?.textContent).toBe("-350円");
    expect(screen.queryByText("超過")).toBeNull();
  });

  it("負数・枠超過・0 円枠・50 文字枠名・大桁金額で適切な超過バッジと表示を出す", () => {
    const longWeekday = "昼".repeat(50);
    const longPeriod = "他".repeat(50);
    render(
      <DashboardView
        {...baseProps}
        boxes={[
          {
            kind: "weekday",
            budgetBoxId: 1,
            name: longWeekday,
            dailyAmount: 0,
            cycleAmount: 0,
            today: { kind: "weekday", remaining: 0 },
            carriedOver: 100_000_000,
          },
          {
            kind: "period",
            budgetBoxId: 2,
            name: longPeriod,
            cycleAmount: 0,
            weekAllowance: -5_000,
            weekAllowanceChange: 0,
            weekRemaining: -12_000,
            cycleRemaining: 0,
            overflowReceived: 0,
            dailyGuide: 1_000,
          },
        ]}
      />,
    );

    expect(screen.getByText(longWeekday)).toBeDefined();
    expect(screen.getByText(longPeriod)).toBeDefined();
    expect(screen.getByText("100,000,000円")).toBeDefined();
    expect(screen.getByText("-12,000円")).toBeDefined();
    expect(screen.getByText("今週の枠 -5,000円")).toBeDefined();
    expect(screen.getAllByText("超過")).toHaveLength(1);
    expect(
      screen
        .getByRole("progressbar", { name: `${longPeriod}のサイクルの消化割合` })
        .getAttribute("value"),
    ).toBe("0");
  });
});
