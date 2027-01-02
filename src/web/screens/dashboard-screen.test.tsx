import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardScreen } from "./dashboard-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const lunchBox = {
  kind: "weekday" as const,
  budgetBoxId: 1,
  name: "昼ごはん",
  dailyAmount: 600,
  cycleAmount: 12_000,
  today: { kind: "weekday" as const, remaining: 600 },
  carriedOver: 0,
  overflowToday: null,
};

const periodBox = {
  kind: "period" as const,
  budgetBoxId: 2,
  name: "それ以外",
  cycleAmount: 50_000,
  weekAllowance: 12_000,
  weekAllowanceChange: 0,
  weekRemaining: 12_000,
  cycleRemaining: 20_000,
  overflowReceived: 0,
  dailyGuide: 1_000,
};

const dashboard = {
  cycleId: 1,
  today: "2026-12-10",
  cycleStartedOn: "2026-11-25",
  settlementTargetDate: "2026-12-25",
  boxes: [lunchBox, periodBox],
  fromSavingsTotal: 0,
  settlementDue: false,
};

const food = {
  id: 1,
  name: "食費",
  budgetBoxId: 2,
  archived: false,
};

describe("DashboardScreen（ホームとクイック記録シートの接続）", () => {
  it("ホームに予算の枠カードを描画し、記録シートの不正入力拒否・成功後のトースト（枠の残り）と再取得を行う", async () => {
    const fetchExpense = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json(
          {
            expense: {
              id: 1,
              occurredOn: dashboard.today,
              amount: 1200,
              pointsUsed: 0,
              categoryId: 1,
              memo: null,
              fromSavings: false,
              createdAt: "2026-12-10T09:00:00.000Z",
              source: "web",
            },
            box: { ...periodBox, weekRemaining: 10_800, cycleRemaining: 18_800 },
            fromSavingsTotal: 0,
          },
          { status: 201 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchExpense);
    const refresh = vi.fn(async () => {});

    render(
      <DashboardScreen
        dashboard={dashboard}
        categories={[food]}
        onRecorded={refresh}
        onNavigate={() => {}}
      />,
    );

    expect(screen.getByRole("heading", { name: "昼ごはん" })).toBeDefined();
    expect(screen.getByText("600円")).toBeDefined();
    expect(screen.getByRole("heading", { name: "それ以外" })).toBeDefined();
    expect(screen.getByText("今週の枠 12,000円")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "記録" }));
    expect(screen.getByRole("dialog", { name: "記録する" })).toBeDefined();

    fireEvent.change(screen.getByRole("textbox", { name: "金額" }), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "記録する" }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(fetchExpense).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "記録する" })).toBeDefined();

    fireEvent.change(screen.getByRole("textbox", { name: "金額" }), {
      target: { value: "1200" },
    });
    fireEvent.click(screen.getByRole("button", { name: "記録する" }));
    expect((await screen.findByRole("status")).textContent).toBe(
      "記録 1,200円（食費）\n今週の残り 10,800円",
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fetchExpense).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("発生日・メモ・ポイントを変えて送信でき、API 失敗時はシートを閉じずにエラーを出す", async () => {
    let failOnce = true;
    const fetchExpense = vi.fn<typeof fetch>(() => {
      if (failOnce) {
        failOnce = false;
        return Promise.resolve(
          Response.json(
            { error: { type: "AboveTotalLimit", scope: "cycle_expenses" } },
            { status: 422 },
          ),
        );
      }
      return Promise.resolve(
        Response.json(
          {
            expense: {
              id: 2,
              occurredOn: "2026-12-08",
              amount: 850,
              pointsUsed: 200,
              categoryId: 1,
              memo: "電車代",
              fromSavings: false,
              createdAt: "2026-12-10T09:00:00.000Z",
              source: "web",
            },
            box: { ...periodBox, weekRemaining: 11_150, cycleRemaining: 19_150 },
            fromSavingsTotal: 0,
          },
          { status: 201 },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchExpense);

    render(
      <DashboardScreen
        dashboard={dashboard}
        categories={[food]}
        onRecorded={async () => {}}
        onNavigate={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "記録" }));
    fireEvent.change(screen.getByRole("textbox", { name: "金額" }), {
      target: { value: "1050" },
    });
    fireEvent.change(screen.getByLabelText("発生日"), { target: { value: "2026-12-08" } });
    fireEvent.change(screen.getByRole("textbox", { name: "メモ（任意）" }), {
      target: { value: "電車代" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "使ったポイント（任意）" }), {
      target: { value: "200" },
    });
    expect(screen.getByText("支払額 850円")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "記録する" }));

    expect((await screen.findByRole("alert")).textContent).toContain("上限（1兆円）");
    expect(screen.getByRole("dialog", { name: "記録する" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "記録する" }));
    expect((await screen.findByRole("status")).textContent).toBe(
      "記録 850円（食費・ポイント 200）\n今週の残り 11,150円",
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fetchExpense.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        amount: 850,
        pointsUsed: 200,
        categoryId: 1,
        occurredOn: "2026-12-08",
        memo: "電車代",
      }),
    );
  });

  it("貯金から出すをオンにして記録すると、トーストに「貯金から（今月）」の合計を出す", async () => {
    const fetchExpense = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json(
          {
            expense: {
              id: 3,
              occurredOn: dashboard.today,
              amount: 10_000,
              pointsUsed: 0,
              categoryId: 1,
              memo: null,
              fromSavings: true,
              createdAt: "2026-12-10T09:00:00.000Z",
              source: "web",
            },
            box: periodBox,
            fromSavingsTotal: 10_000,
          },
          { status: 201 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchExpense);

    render(
      <DashboardScreen
        dashboard={dashboard}
        categories={[food]}
        onRecorded={async () => {}}
        onNavigate={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "記録" }));
    fireEvent.change(screen.getByRole("textbox", { name: "金額" }), {
      target: { value: "10000" },
    });
    fireEvent.click(screen.getByRole("switch", { name: "貯金から出す" }));
    expect(screen.getByText("精算で貯金口座から戻します")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "記録する" }));

    expect((await screen.findByRole("status")).textContent).toBe(
      "記録 10,000円（食費）\n貯金から（今月） 10,000円",
    );
    expect(fetchExpense.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        amount: 10_000,
        categoryId: 1,
        occurredOn: dashboard.today,
        memo: "",
        fromSavings: true,
      }),
    );
  });

  it("カテゴリ 0 件時の誘導と、ボトムバー・精算時期バナーの遷移先が正しい", () => {
    const onNavigate = vi.fn();
    render(
      <DashboardScreen
        dashboard={{ ...dashboard, settlementDue: true }}
        categories={[]}
        onRecorded={async () => {}}
        onNavigate={onNavigate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "精算へ →" }));
    expect(onNavigate).toHaveBeenCalledWith("/settlement/wizard");

    fireEvent.click(screen.getByRole("button", { name: "明細" }));
    expect(onNavigate).toHaveBeenCalledWith("/records");

    fireEvent.click(screen.getByRole("button", { name: /^精算（確認が必要）/ }));
    expect(onNavigate).toHaveBeenCalledWith("/settlements");

    fireEvent.click(screen.getByRole("button", { name: "設定" }));
    expect(onNavigate).toHaveBeenCalledWith("/settings");

    fireEvent.click(screen.getByRole("button", { name: "記録" }));
    fireEvent.click(screen.getByRole("button", { name: "先にカテゴリを登録する" }));
    expect(onNavigate).toHaveBeenCalledWith("/settings/categories");
  });
});
