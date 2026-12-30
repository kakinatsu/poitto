import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BudgetBoxesScreen } from "./budget-boxes-screen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("BudgetBoxesScreen（予算の枠画面の結合確認）", () => {
  it("BudgetBoxesChanged（409）から再読み込み回復して名前を更新保存でき、戻るで計画画面へ移る", async () => {
    let putCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((_input, init) => {
        if (init?.method === "PUT") {
          putCount += 1;
          if (putCount === 1) {
            return Promise.resolve(
              Response.json({ error: { type: "BudgetBoxesChanged" } }, { status: 409 }),
            );
          }
          return Promise.resolve(
            Response.json({
              budgetBoxes: [
                { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 600 },
                { id: 2, kind: "period", name: "生活費", cycleAmount: 38_000 },
              ],
            }),
          );
        }
        return Promise.resolve(
          Response.json({
            budgetBoxes: [
              { id: 1, kind: "weekday", name: "昼ごはん", dailyAmount: 600 },
              { id: 2, kind: "period", name: "それ以外", cycleAmount: 38_000 },
            ],
          }),
        );
      }),
    );

    const onNavigate = vi.fn();
    const onAppStateChanged = vi.fn<() => Promise<void>>(() => Promise.resolve());
    render(
      <BudgetBoxesScreen
        onAppStateChanged={onAppStateChanged}
        onNavigate={onNavigate}
        onNotSetUp={() => Promise.resolve()}
      />,
    );

    expect(await screen.findByDisplayValue("それ以外")).toBeDefined();
    expect(screen.queryByLabelText("1 日の目安額")).toBeNull();
    expect(screen.queryByLabelText("1 サイクルあたりの額")).toBeNull();

    const nameInputs = screen.getAllByRole("textbox", { name: "枠の名前" });
    const periodNameInput = nameInputs[1];
    if (periodNameInput === undefined) {
      throw new Error("period name input not found");
    }
    fireEvent.change(periodNameInput, { target: { value: "生活費" } });
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));

    expect(await screen.findByText(/予算の枠が古くなっています/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "再読み込み" }));

    await waitFor(() => expect(screen.queryByText(/予算の枠が古くなっています/)).toBeNull());

    const reloadedInputs = screen.getAllByRole("textbox", { name: "枠の名前" });
    const reloadedPeriodInput = reloadedInputs[1];
    if (reloadedPeriodInput === undefined) {
      throw new Error("period name input not found");
    }
    fireEvent.change(reloadedPeriodInput, { target: { value: "生活費" } });
    fireEvent.click(screen.getByRole("button", { name: "保存する" }));

    await waitFor(() => expect(onAppStateChanged).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status").textContent).toContain("予算の枠を保存しました");

    fireEvent.click(screen.getByRole("button", { name: "計画" }));
    expect(onNavigate).toHaveBeenCalledWith("/settings/plan");
  });
});
