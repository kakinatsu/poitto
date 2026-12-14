import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardScreen } from "./dashboard-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const box = {
  kind: "period" as const,
  budgetBoxId: 2,
  name: "それ以外",
  cycleAmount: 50_000,
  weekAllowance: 12_000,
  weekRemaining: 12_000,
  cycleRemaining: 20_000,
};

const dashboard = {
  cycleId: 1,
  today: "2026-12-10",
  cycleStartedOn: "2026-11-25",
  settlementTargetDate: "2026-12-25",
  boxes: [box],
  settlementDue: false,
};

const food = {
  id: 1,
  name: "食費",
  budgetBoxId: 2,
  archived: false,
};

describe("DashboardScreen（ホームとクイック記録シートの接続）", () => {
  it("記録ボタンからシートを開き、不正入力はシートを閉じず、成功後だけ閉じてトーストと再取得を行う", async () => {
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
              createdAt: "2026-12-10T09:00:00.000Z",
              source: "web",
            },
            box,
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
    expect((await screen.findByRole("status")).textContent).toContain(
      "1,200円（食費）を記録しました",
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fetchExpense).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("詳細を展開して発生日・メモを変えて送信できる", async () => {
    const fetchExpense = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json(
          {
            expense: {
              id: 2,
              occurredOn: "2026-12-08",
              amount: 850,
              pointsUsed: 0,
              categoryId: 1,
              memo: "電車代",
              createdAt: "2026-12-10T09:00:00.000Z",
              source: "web",
            },
            box,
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
      target: { value: "850" },
    });
    fireEvent.click(screen.getByRole("button", { name: /今日 ・ メモなし/ }));
    fireEvent.change(screen.getByLabelText("発生日"), { target: { value: "2026-12-08" } });
    fireEvent.change(screen.getByRole("textbox", { name: "メモ（任意）" }), {
      target: { value: "電車代" },
    });
    fireEvent.click(screen.getByRole("button", { name: "記録する" }));

    await waitFor(() => expect(fetchExpense).toHaveBeenCalledOnce());
    expect(fetchExpense.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        amount: 850,
        categoryId: 1,
        occurredOn: "2026-12-08",
        memo: "電車代",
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
