import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupScreen } from "./setup-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SetupScreen（初回セットアップ画面の結合確認）", () => {
  it("4 問に答えて送信でき、通信エラー時は UnavailableView から再試行できる", async () => {
    let failOnce = true;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => {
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
                { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 0 },
                { id: 2, kind: "period", name: "それ以外", cycleAmount: 50_000 },
              ],
              cards: [],
              cycle: {
                id: 1,
                startedAt: "2026-12-10T00:00:00.000Z",
                openingNetBalance: 50_000,
                boxes: [
                  { kind: "weekday", budgetBoxId: 1, dailyAmount: 0, cycleAmount: 0 },
                  { kind: "period", budgetBoxId: 2, cycleAmount: 50_000 },
                ],
              },
            },
            { status: 201 },
          ),
        );
      }),
    );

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

    fireEvent.change(screen.getByRole("textbox", { name: "1 か月の変動費予算" }), {
      target: { value: "50000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));

    fireEvent.click(screen.getByRole("button", { name: "登録して次へ" }));

    expect(await screen.findByText(/サーバーで問題が起きました/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });
});
