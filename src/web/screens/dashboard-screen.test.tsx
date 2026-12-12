import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardScreen } from "./dashboard-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const dashboard = {
  today: "2026-12-10",
  cycleStartedOn: "2026-11-25",
  settlementTargetDate: "2026-12-25",
  spendableRemaining: 20_000,
  debitTheoreticalBalance: 20_000,
  external: { label: "Suica", total: 0 },
  categoryRemaining: [],
  dailyCap: null,
  pace: { kind: "on_track" as const, daysLeft: 15, perDay: 1333 },
};

const food = {
  id: 1,
  name: "食費",
  defaultPaymentKind: "debit" as const,
  cycleLimit: null,
  countsTowardDailyCap: true,
  archived: false,
};

describe("DashboardScreen（ホームとクイック記録シートの接続）", () => {
  it("記録ボタンからシートを開き、不正入力はシートを閉じず、成功後だけ閉じてトーストと再取得を行う", async () => {
    const fetchExpense = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json(
          {
            id: 1,
            occurredOn: dashboard.today,
            amount: 1200,
            categoryId: 1,
            paymentKind: "debit",
            memo: null,
            createdAt: "2026-12-10T09:00:00.000Z",
            source: "web",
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

  it("詳細を展開して支払方法・発生日・メモを変えて送信できる", async () => {
    const fetchExpense = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        Response.json(
          {
            id: 2,
            occurredOn: "2026-12-08",
            amount: 850,
            categoryId: 1,
            paymentKind: "external",
            memo: "電車代",
            createdAt: "2026-12-10T09:00:00.000Z",
            source: "web",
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
    fireEvent.click(screen.getByRole("button", { name: /デビット ・ 今日 ・ メモなし/ }));
    fireEvent.click(screen.getByRole("button", { name: "Suica" }));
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
        paymentKind: "external",
        occurredOn: "2026-12-08",
        memo: "電車代",
      }),
    );
  });

  it("カテゴリ 0 件時の誘導と、ボトムバー・精算時期バナーの遷移先が正しい", () => {
    const onNavigate = vi.fn();
    render(
      <DashboardScreen
        dashboard={{ ...dashboard, pace: { kind: "settlement_due", perDay: 1000 } }}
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
