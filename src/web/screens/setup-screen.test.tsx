import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupScreen } from "./setup-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SetupScreen（初回セットアップ画面の結合確認）", () => {
  it("5 問目の初期値は API の期間から作り、期間の読み込みと送信の失敗はどちらも UnavailableView から再試行できる", async () => {
    let failPeriodOnce = true;
    let failOnce = true;
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("/api/setup/first-cycle")) {
        if (failPeriodOnce) {
          failPeriodOnce = false;
          return Promise.resolve(
            Response.json({ error: { type: "InternalError" } }, { status: 500 }),
          );
        }
        return Promise.resolve(
          Response.json({ today: "2026-12-10", settlementTargetDate: "2026-12-28", days: 18 }),
        );
      }
      if (failOnce) {
        failOnce = false;
        return Promise.resolve(
          Response.json({ error: { type: "InternalError" } }, { status: 500 }),
        );
      }
      return Promise.resolve(
        Response.json(
          {
            settings: {
              payday: 25,
              reminderOffsetDays: 3,
              defaultSalary: 250_000,
              pushEnabled: false,
              shortcutDefaultCategoryId: null,
              sweepRule: { kind: "savings_only" },
            },
            budgetBoxes: [
              { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 600 },
              { id: 2, kind: "period", name: "それ以外", cycleAmount: 38_000 },
            ],
            cards: [{ id: 1, name: "楽天カード", archived: false }],
            cycle: {
              id: 1,
              startedAt: "2026-12-10T00:00:00.000Z",
              openingNetBalance: 10_000,
              boxes: [
                { kind: "weekday", budgetBoxId: 1, dailyAmount: 600, cycleAmount: 7_200 },
                { kind: "period", budgetBoxId: 2, cycleAmount: 22_800 },
              ],
            },
          },
          { status: 201 },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const onDone = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const onAlreadySetUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
    render(<SetupScreen onDone={onDone} onAlreadySetUp={onAlreadySetUp} />);

    fireEvent.change(screen.getByRole("textbox", { name: "毎月の給料日" }), {
      target: { value: "25" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.change(screen.getByRole("textbox", { name: "給料の手取り目安" }), {
      target: { value: "250000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.change(screen.getByRole("textbox", { name: "昼ごはんの 1 日の目安額" }), {
      target: { value: "600" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.change(screen.getByRole("textbox", { name: "昼ごはん以外の 1 サイクル予算" }), {
      target: { value: "38000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    expect(await screen.findByText(/サーバーで問題が起きました/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));

    const firstCycleOther = await screen.findByRole("textbox", {
      name: "初回サイクルの昼ごはん以外の額",
    });
    // 18 日分：floor(38,000 × 18 ÷ 30) ＝ 22,800
    expect(firstCycleOther.getAttribute("value")).toBe("22800");
    expect(screen.getByText(/月の途中から始めるので、日割りしています/)).toBeDefined();
    const periodUrls = fetchMock.mock.calls
      .map(([input]) => (input instanceof Request ? input.url : String(input)))
      .filter((url) => url.includes("/api/setup/first-cycle"));
    expect(periodUrls).toHaveLength(2);
    expect(periodUrls.every((url) => url.endsWith("/api/setup/first-cycle?payday=25"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.change(screen.getByRole("textbox", { name: "メイン口座" }), {
      target: { value: "30000" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "デビット口座" }), {
      target: { value: "20000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "カードを追加" }));
    fireEvent.change(screen.getByRole("textbox", { name: "カード名" }), {
      target: { value: "楽天カード" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "未払い合計" }), {
      target: { value: "40000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "登録して次へ" }));

    expect(await screen.findByText(/サーバーで問題が起きました/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });
});
